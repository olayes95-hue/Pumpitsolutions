-- ============================================================
--  MIGRATION v187 — bo_resultat_organisations : même correctif que Finance.jsx.
--
--  bo_resultat_organisations (migration_v181) rejoue fidèlement la formule de Finance.jsx —
--  y compris, sans le savoir à l'époque, son bug : tot_auto ne comptait que les dépenses
--  SBEE/CARBURANT, ignorant SONEB/SUPERETTE/AUTRE (loyer, etc.). Même correctif ici, pour
--  que « résultat des clients » (admin > Statistiques) reste cohérent avec le Point
--  financier de chaque client (Finance.jsx, corrigé séparément) et l'export mensuel envoyé
--  aux directeurs (export-financier-mensuel, corrigé séparément).
--
--  Seule la ligne tot_auto change — tout le reste de la fonction est identique.
-- ============================================================

begin;

create or replace function public.bo_resultat_organisations(p_mois text default to_char(current_date, 'YYYY-MM'))
returns table(organisation_id bigint, organisation_nom text, pays text, produits numeric, charges numeric, resultat numeric)
language plpgsql security definer set search_path = 'public' as $function$
begin
  if not agent_can('supervision') then raise exception 'Permission « supervision » requise.'; end if;
  return query
    with par_station as (
      select
        s.id as station_id, s.organisation_id,
        coalesce((select sum(v.commission_carburant) from v_ventes_mensuelles v where v.station_id = s.id and v.mois = p_mois), 0) as comm_carb,
        coalesce((select sum(cr.commission_gaz + cr.commission_lubrifiant + cr.commission_gaz_promo) from v_commission_reelle_mensuelle cr where cr.station_id = s.id and cr.mois = p_mois), 0) as comm_gaz_lub,
        case when st.superette_commission_reelle
          then coalesce((select sum(cs.commission_superette) from v_commission_superette_mensuelle cs where cs.station_id = s.id and cs.mois = p_mois), 0)
          else coalesce((select sum(v.ventes_superette) from v_ventes_mensuelles v where v.station_id = s.id and v.mois = p_mois), 0) * coalesce(st.taux_superette, 0) / 100
        end as comm_superette,
        coalesce((select sum(c.montant) from charges c where c.station_id = s.id and c.mois = p_mois and c.categorie = 'AUTRES_PRODUITS'), 0) as autres_produits,
        coalesce((select sum(c.montant) from charges c where c.station_id = s.id and c.mois = p_mois and c.categorie not in ('AUTRES_PRODUITS', 'IMPOT_RESULTAT')), 0) as tot_manuel,
        -- Correctif : toutes les catégories de dépenses comptent (plus de filtre SBEE/CARBURANT).
        coalesce((select sum(e.montant) from expenses e where e.station_id = s.id and to_char(e.report_date, 'YYYY-MM') = p_mois), 0) as tot_auto,
        coalesce((select sum(pe.perte_montant) from v_pertes_mensuelles pe where pe.station_id = s.id and pe.mois = p_mois), 0) as perte_montant,
        coalesce((select sum(cr2.montant) from client_remboursements cr2 where cr2.station_id = s.id and to_char(cr2.report_date, 'YYYY-MM') = p_mois), 0) as remb_clients
      from stations s
      join settings st on st.organisation_id = s.organisation_id
    )
    select o.id, o.nom, o.pays,
      sum(ps.comm_carb + ps.comm_gaz_lub + ps.comm_superette + ps.autres_produits),
      sum(ps.tot_auto + ps.tot_manuel + ps.perte_montant - ps.remb_clients),
      sum(ps.comm_carb + ps.comm_gaz_lub + ps.comm_superette + ps.autres_produits) - sum(ps.tot_auto + ps.tot_manuel + ps.perte_montant - ps.remb_clients)
    from par_station ps
    join organisations o on o.id = ps.organisation_id
    where public.agent_scope_visible(o.apporte_par)
    group by o.id, o.nom, o.pays
    order by 6;
end; $function$;

commit;
