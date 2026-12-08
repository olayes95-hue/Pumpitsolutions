-- ============================================================
--  MIGRATION v195 — Marge sur vente à bon automatique pour les stations sous contrat
--  de loyer : marge espèces − taux loyer-bons, au lieu d'une saisie manuelle séparée.
--
--  Décidé avec l'utilisateur : si la maison mère prend un montant fixe par litre vendu à
--  bon (loyer_taux_bons), la marge réelle que la station garde sur ces litres n'est plus
--  une donnée indépendante — c'est mécaniquement marge_unitaire − loyer_taux_bons. Pour
--  une station sous contrat, ce calcul remplace marge_bon (saisie manuelle, risque
--  d'oubli si le taux change) ; pour une station PAS sous contrat, rien ne change
--  (marge_bon reste la saisie manuelle existante).
--
--  Seule la ligne qui calcule la marge appliquée aux litres vendus à bon change dans
--  commission_carburant — tout le reste de v_ventes_mensuelles est identique à
--  migration_v194_loyer_parametrable.sql.
-- ============================================================

begin;

create or replace view public.v_ventes_mensuelles as
with dr as (
  select d.station_id,
    to_char(d.report_date::timestamptz, 'YYYY-MM') as mois,
    sum(coalesce(d.ess_litres, 0) + coalesce(d.gas_litres, 0) + public.jsonb_carburant_extra_litres(d.carburant_extra)) as litres_carburant,
    sum(
      (case when coalesce(d.ess_pu, 0) > 0 then coalesce(d.ess_bon, 0) / d.ess_pu else 0 end) +
      (case when coalesce(d.gas_pu, 0) > 0 then coalesce(d.gas_bon, 0) / d.gas_pu else 0 end) +
      public.jsonb_carburant_extra_litres_bon(d.carburant_extra)
    ) as litres_bon,
    sum(
      case when coalesce(d.ess_pu, 0) > 0 then coalesce(d.ess_litres, 0) * d.ess_pu else coalesce(d.ess_bon, 0) + coalesce(d.ess_espece, 0) end +
      case when coalesce(d.gas_pu, 0) > 0 then coalesce(d.gas_litres, 0) * d.gas_pu else coalesce(d.gas_bon, 0) + coalesce(d.gas_espece, 0) end +
      public.jsonb_carburant_extra_ca(d.carburant_extra)
    ) as ca_carburant,
    sum(
      (
        (case when coalesce(d.ess_pu, 0) > 0 then coalesce(d.ess_bon, 0) / d.ess_pu else 0 end +
         case when coalesce(d.gas_pu, 0) > 0 then coalesce(d.gas_bon, 0) / d.gas_pu else 0 end +
         public.jsonb_carburant_extra_litres_bon(d.carburant_extra))
        -- Correctif : pour une station sous contrat de loyer, la marge sur vente à bon
        -- est automatique (marge espèces − taux loyer-bons), plus une saisie manuelle
        -- indépendante — voir commentaire de migration ci-dessus.
        * (case when st.loyer_sous_contrat
             then (select s.marge_unitaire from settings s where s.organisation_id = current_org_id()) - coalesce(st.loyer_taux_bons, 0)
             else coalesce(st.marge_bon, (select s.marge_unitaire from settings s where s.organisation_id = current_org_id()))
           end)
      ) + greatest(
        coalesce(d.ess_litres, 0) + coalesce(d.gas_litres, 0) + public.jsonb_carburant_extra_litres(d.carburant_extra) - (
          case when coalesce(d.ess_pu, 0) > 0 then coalesce(d.ess_bon, 0) / d.ess_pu else 0 end +
          case when coalesce(d.gas_pu, 0) > 0 then coalesce(d.gas_bon, 0) / d.gas_pu else 0 end +
          public.jsonb_carburant_extra_litres_bon(d.carburant_extra)
        ), 0
      ) * (select s.marge_unitaire from settings s where s.organisation_id = current_org_id())
    ) as commission_carburant,
    sum(coalesce(d.gaz_espece, 0)) as ventes_gaz,
    sum(coalesce(d.gaz_promo_espece, 0)) as ventes_gaz_promo,
    sum(coalesce(d.superette_espece, 0)) as ventes_superette,
    sum(coalesce(d.lubrifiant_espece, 0)) as ventes_lubrifiant,
    sum(coalesce(d.ess_espece, 0) + coalesce(d.gas_espece, 0) + coalesce(d.gaz_espece, 0) + coalesce(d.gaz_promo_espece, 0) + coalesce(d.superette_espece, 0) + coalesce(d.lubrifiant_espece, 0) + public.jsonb_carburant_extra_espece(d.carburant_extra)) as recettes_especes,
    sum(coalesce(d.mobile_money, 0)) as recettes_mobile_money,
    sum(coalesce(d.ess_bon, 0) + coalesce(d.gas_bon, 0) + public.jsonb_carburant_extra_bon(d.carburant_extra)) as ventes_bon,
    count(*) as jours
  from daily_reports d
  left join stations st on st.id = d.station_id
  group by d.station_id, to_char(d.report_date::timestamptz, 'YYYY-MM')
), dep as (
  select deposits.station_id,
    to_char(coalesce(deposits.periode_fin, deposits.deposit_date, deposits.report_date)::timestamptz, 'YYYY-MM') as mois,
    sum(deposits.montant) as total_verse
  from deposits
  group by deposits.station_id, to_char(coalesce(deposits.periode_fin, deposits.deposit_date, deposits.report_date)::timestamptz, 'YYYY-MM')
), exp as (
  select expenses.station_id,
    to_char(expenses.report_date::timestamptz, 'YYYY-MM') as mois,
    sum(expenses.montant) as total_depense
  from expenses
  where coalesce(expenses.non_cash, false) = false
  group by expenses.station_id, to_char(expenses.report_date::timestamptz, 'YYYY-MM')
), del as (
  select deliveries.station_id,
    to_char(deliveries.report_date::timestamptz, 'YYYY-MM') as mois,
    sum(deliveries.montant) as total_livraisons
  from deliveries
  group by deliveries.station_id, to_char(deliveries.report_date::timestamptz, 'YYYY-MM')
)
select dr.station_id, dr.mois, dr.litres_carburant, dr.ca_carburant, dr.commission_carburant,
  dr.ventes_gaz, dr.ventes_gaz_promo, dr.ventes_superette, dr.ventes_lubrifiant,
  dr.recettes_especes, dr.recettes_mobile_money, dr.ventes_bon,
  coalesce(dep.total_verse, 0) as total_verse,
  coalesce(exp.total_depense, 0) as total_depense,
  coalesce(del.total_livraisons, 0) as total_livraisons,
  dr.jours,
  dr.litres_bon
from dr
left join dep on dep.station_id = dr.station_id and dep.mois = dr.mois
left join exp on exp.station_id = dr.station_id and exp.mois = dr.mois
left join del on del.station_id = dr.station_id and del.mois = dr.mois;

commit;
