-- ============================================================
--  MIGRATION v223 — Évolution mensuelle du RÉSULTAT (Finance, Vue d'ensemble),
--  demandée par le directeur de station : le vrai indicateur de santé de la
--  station (bénéfice/perte du mois), par opposition au fonds de roulement qui
--  suit plutôt le cycle des commandes (migration_v222).
--
--  Contrairement au fonds de roulement, le résultat est un FLUX déjà mensuel
--  dans toutes ses sources (v_ventes_mensuelles.mois, v_commission_reelle_
--  mensuelle.mois, charges.mois, v_pertes_mensuelles.mois, v_loyer_mensuel.mois
--  — ou report_date pour expenses/client_remboursements, ramené au mois) :
--  pas besoin de reconstituer un état "à une date donnée" comme pour le bilan,
--  juste sommer chaque source filtrée sur le mois exact. Formule copiée
--  verbatim de Finance.jsx (produits/totCharges/resultat, lignes ~260-365),
--  loyer sous contrat et exclusion SUPERETTE compris.
-- ============================================================

begin;

create or replace function public.resultat_mensuel(p_station_id bigint, p_mois_historique integer default 12)
returns table(mois text, produits numeric, charges numeric, resultat numeric)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_loyer_sous_contrat boolean;
  v_superette_reelle boolean;
  v_taux_superette numeric;
  v_org bigint;
begin
  if not (public.is_admin() or p_station_id = public.my_station()
      or (array[p_station_id] && public.my_accessible_stations() and public.has_permission('view_finance')))
  then
    raise exception 'Accès non autorisé à cette station.';
  end if;

  select organisation_id, coalesce(loyer_sous_contrat, false) into v_org, v_loyer_sous_contrat from stations where id = p_station_id;
  select coalesce(superette_commission_reelle, false), coalesce(taux_superette, 0) into v_superette_reelle, v_taux_superette
    from settings where organisation_id = v_org;

  return query
  with mois_serie as (
    select to_char(d, 'YYYY-MM') as m
    from generate_series(
      date_trunc('month', current_date) - (greatest(p_mois_historique, 1) - 1) * interval '1 month',
      date_trunc('month', current_date), interval '1 month'
    ) d
  ),
  calc as (
    select m.m as mois,
      coalesce((select sum(v.commission_carburant) from v_ventes_mensuelles v where v.station_id = p_station_id and v.mois = m.m), 0) as comm_carb,
      coalesce((select sum(cr.commission_gaz + cr.commission_lubrifiant + cr.commission_gaz_promo) from v_commission_reelle_mensuelle cr where cr.station_id = p_station_id and cr.mois = m.m), 0) as comm_gaz_lub,
      (case when v_superette_reelle
        then coalesce((select sum(cs.commission_superette) from v_commission_superette_mensuelle cs where cs.station_id = p_station_id and cs.mois = m.m), 0)
        else coalesce((select sum(v.ventes_superette) from v_ventes_mensuelles v where v.station_id = p_station_id and v.mois = m.m), 0) * v_taux_superette / 100
      end) as comm_superette,
      coalesce((select sum(c.montant) from charges c where c.station_id = p_station_id and c.categorie = 'AUTRES_PRODUITS' and c.mois = m.m), 0) as autres_produits,
      coalesce((select sum(c.montant) from charges c where c.station_id = p_station_id and c.categorie = 'LOYER' and c.mois = m.m), 0) as loyer_fixe_manuel,
      coalesce((select sum(l.loyer_total) from v_loyer_mensuel l where l.station_id = p_station_id and l.mois = m.m), 0) as loyer_auto,
      coalesce((select sum(c.montant) from charges c where c.station_id = p_station_id and c.categorie not in ('AUTRES_PRODUITS', 'IMPOT_RESULTAT') and not (c.categorie = 'LOYER' and v_loyer_sous_contrat) and c.mois = m.m), 0) as tot_manuel,
      coalesce((select sum(e.montant) from expenses e where e.station_id = p_station_id and e.categorie != 'SUPERETTE' and not (e.categorie = 'LOYER' and v_loyer_sous_contrat) and to_char(e.report_date, 'YYYY-MM') = m.m), 0) as tot_auto,
      coalesce((select sum(pe.perte_montant) from v_pertes_mensuelles pe where pe.station_id = p_station_id and pe.mois = m.m), 0) as perte_montant,
      coalesce((select sum(cr2.montant) from client_remboursements cr2 where cr2.station_id = p_station_id and to_char(cr2.report_date, 'YYYY-MM') = m.m), 0) as remb_clients
    from mois_serie m
  )
  select c.mois,
    (c.comm_carb + c.comm_gaz_lub + c.comm_superette + c.autres_produits) as produits,
    (c.tot_auto + c.tot_manuel + c.perte_montant - c.remb_clients
      + (case when v_loyer_sous_contrat then (case when c.loyer_fixe_manuel > 0 then c.loyer_fixe_manuel else c.loyer_auto end) else 0 end)) as charges,
    (c.comm_carb + c.comm_gaz_lub + c.comm_superette + c.autres_produits)
      - (c.tot_auto + c.tot_manuel + c.perte_montant - c.remb_clients
        + (case when v_loyer_sous_contrat then (case when c.loyer_fixe_manuel > 0 then c.loyer_fixe_manuel else c.loyer_auto end) else 0 end)) as resultat
  from calc c
  order by c.mois;
end;
$function$;

commit;
