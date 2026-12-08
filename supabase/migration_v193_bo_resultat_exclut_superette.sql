-- ============================================================
--  MIGRATION v193 — bo_resultat_organisations : exclure SUPERETTE du résultat (même
--  correctif que Finance.jsx et l'export mensuel).
--
--  La commission supérette est un pourcentage des ventes (taux_superette), pas une vraie
--  marge nette (vente − achat). Compter AUSSI le coût réel des achats déclarés
--  (expenses.categorie='SUPERETTE') dans tot_auto double-déduisait le coût d'achat —
--  vérifié avec l'utilisateur sur un vrai cas (Vedoko, octobre : commission 53 814 F,
--  achats déclarés 502 735 F, résultat −448 921 F sur la seule activité supérette). Même
--  traitement que le carburant, jamais compté dans ce total non plus.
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
        -- Correctif : SUPERETTE exclue (commission % des ventes, pas une marge nette — voir
        -- commentaire de migration ci-dessus). Les autres catégories comptent toujours.
        coalesce((select sum(e.montant) from expenses e where e.station_id = s.id and to_char(e.report_date, 'YYYY-MM') = p_mois and e.categorie != 'SUPERETTE'), 0) as tot_auto,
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
