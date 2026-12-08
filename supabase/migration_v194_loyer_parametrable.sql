-- ============================================================
--  MIGRATION v194 — Loyer paramétrable (partie fixe + variable au volume/aux bons) pour
--  les stations sous ce type de contrat.
--
--  Certaines stations ont un loyer = partie fixe + (taux_volume × litres carburant
--  vendus) + (taux_bons × litres vendus payés en bons), ce mois-là. Calculé
--  automatiquement (le volume et les bons sont déjà suivis par l'app), et entièrement
--  paramétrable par station — aucune valeur figée dans le code, pour que l'utilisateur
--  puisse changer les taux sans nouveau correctif.
--
--  v_ventes_mensuelles expose déjà litres_carburant mais calculait les litres vendus à
--  bon seulement EN INTERNE (dans commission_carburant) — cette migration expose cette
--  même sous-expression comme colonne litres_bon, sans changer le reste de la vue
--  (reprise à l'identique de migration_v183_carburant_saisie_extra.sql:209-274).
-- ============================================================

begin;

alter table public.stations add column if not exists loyer_sous_contrat boolean not null default false;
alter table public.stations add column if not exists loyer_partie_fixe numeric not null default 0;
alter table public.stations add column if not exists loyer_taux_volume numeric not null default 0;
alter table public.stations add column if not exists loyer_taux_bons numeric not null default 0;
alter table public.stations add column if not exists loyer_mode_paiement text
  check (loyer_mode_paiement in ('prelevement', 'virement', 'bons'));

create or replace view public.v_ventes_mensuelles as
with dr as (
  select d.station_id,
    to_char(d.report_date::timestamptz, 'YYYY-MM') as mois,
    sum(coalesce(d.ess_litres, 0) + coalesce(d.gas_litres, 0) + public.jsonb_carburant_extra_litres(d.carburant_extra)) as litres_carburant,
    -- Litres vendus à bon (nouveau, exposé pour v_loyer_mensuel) : même dérivation que
    -- celle déjà utilisée ci-dessous pour commission_carburant (montant bon / prix unitaire).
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
        * coalesce(st.marge_bon, (select s.marge_unitaire from settings s where s.organisation_id = current_org_id()))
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

create or replace view public.v_loyer_mensuel as
select v.station_id, v.mois,
  s.loyer_partie_fixe as loyer_fixe,
  s.loyer_taux_volume * coalesce(v.litres_carburant, 0) as loyer_variable_volume,
  s.loyer_taux_bons * coalesce(v.litres_bon, 0) as loyer_variable_bons,
  s.loyer_partie_fixe + s.loyer_taux_volume * coalesce(v.litres_carburant, 0)
    + s.loyer_taux_bons * coalesce(v.litres_bon, 0) as loyer_total
from public.v_ventes_mensuelles v
join public.stations s on s.id = v.station_id
where s.loyer_sous_contrat;

commit;
