-- ============================================================
--  MIGRATION v221 — bo_resultat_stations() accepte un mois précis OU une année
--  entière (agrégée), pour le sélecteur période de "Résultat par station".
--
--  p_mois (optionnel, 'YYYY-MM') : un mois précis, comportement identique à
--  avant si fourni. p_mois omis : toute l'année p_annee (somme des 12 mois),
--  même principe que le sélecteur mois/année de Finance.jsx (mois vide = vue
--  annuelle). Les comparaisons exactes "= p_mois" deviennent des comparaisons
--  d'intervalle "entre v_debut et v_fin" (les deux bornes égales en mode mois
--  précis) — les chaînes 'YYYY-MM' se comparent correctement en ordre
--  lexicographique, pas besoin de convertir en date.
-- ============================================================

begin;

-- La nouvelle signature (2 paramètres) n'est pas un simple "or replace" de l'ancienne (1
-- paramètre) — Postgres les traiterait comme deux fonctions surchargées distinctes, ambiguës
-- au premier appel à un seul argument. Il faut explicitement supprimer l'ancienne.
drop function if exists public.bo_resultat_stations(text);

create or replace function public.bo_resultat_stations(p_mois text default null, p_annee text default to_char((current_date)::timestamp with time zone, 'YYYY'::text))
returns table(station_id bigint, station_nom text, organisation_id bigint, organisation_nom text, pays text, produits numeric, charges numeric, resultat numeric)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_debut text; v_fin text;
begin
  if not agent_can('supervision') then raise exception 'Permission « supervision » requise.'; end if;
  if p_mois is not null then v_debut := p_mois; v_fin := p_mois;
  else v_debut := p_annee || '-01'; v_fin := p_annee || '-12'; end if;

  return query
    with par_station as (
      select
        s.id as station_id, s.nom as station_nom, s.organisation_id,
        coalesce((select sum(v.commission_carburant) from v_ventes_mensuelles v where v.station_id = s.id and v.mois between v_debut and v_fin), 0) as comm_carb,
        coalesce((select sum(cr.commission_gaz + cr.commission_lubrifiant + cr.commission_gaz_promo) from v_commission_reelle_mensuelle cr where cr.station_id = s.id and cr.mois between v_debut and v_fin), 0) as comm_gaz_lub,
        case when st.superette_commission_reelle
          then coalesce((select sum(cs.commission_superette) from v_commission_superette_mensuelle cs where cs.station_id = s.id and cs.mois between v_debut and v_fin), 0)
          else coalesce((select sum(v.ventes_superette) from v_ventes_mensuelles v where v.station_id = s.id and v.mois between v_debut and v_fin), 0) * coalesce(st.taux_superette, 0) / 100
        end as comm_superette,
        coalesce((select sum(c.montant) from charges c where c.station_id = s.id and c.mois between v_debut and v_fin and c.categorie = 'AUTRES_PRODUITS'), 0) as autres_produits,
        coalesce((select sum(c.montant) from charges c where c.station_id = s.id and c.mois between v_debut and v_fin and c.categorie not in ('AUTRES_PRODUITS', 'IMPOT_RESULTAT')), 0) as tot_manuel,
        coalesce((select sum(e.montant) from expenses e where e.station_id = s.id and to_char(e.report_date, 'YYYY-MM') between v_debut and v_fin and e.categorie != 'SUPERETTE'), 0) as tot_auto,
        coalesce((select sum(pe.perte_montant) from v_pertes_mensuelles pe where pe.station_id = s.id and pe.mois between v_debut and v_fin), 0) as perte_montant,
        coalesce((select sum(cr2.montant) from client_remboursements cr2 where cr2.station_id = s.id and to_char(cr2.report_date, 'YYYY-MM') between v_debut and v_fin), 0) as remb_clients
      from stations s
      join settings st on st.organisation_id = s.organisation_id
    )
    select ps.station_id, ps.station_nom, o.id, o.nom, o.pays,
      (ps.comm_carb + ps.comm_gaz_lub + ps.comm_superette + ps.autres_produits),
      (ps.tot_auto + ps.tot_manuel + ps.perte_montant - ps.remb_clients),
      (ps.comm_carb + ps.comm_gaz_lub + ps.comm_superette + ps.autres_produits) - (ps.tot_auto + ps.tot_manuel + ps.perte_montant - ps.remb_clients)
    from par_station ps
    join organisations o on o.id = ps.organisation_id
    where public.agent_scope_visible(o.apporte_par) and public.agent_pays_visible(o.pays_code)
    order by o.nom, ps.station_nom;
end;
$function$;

commit;
