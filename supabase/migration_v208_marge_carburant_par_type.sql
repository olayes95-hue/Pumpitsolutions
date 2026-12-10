-- ============================================================
--  MIGRATION v208 — Dette technique, Lot 3, sous-point 1 : marge dédiée par type de
--  carburant.
--
--  Réservée aux FUTURS types additionnels (via carburant_extra, jamais utilisé
--  aujourd'hui) — PAS à essence/gasoil. Vérifié dangereux de séparer leur marge : le
--  plafonnement actuel (greatest(litres_total - litres_bon, 0)) regroupe essence+gasoil
--  AVANT de plafonner, et ce regroupement absorbe une incohérence de saisie réelle (sur
--  la station 1, 45% des journées ont un montant "à bon" qui, divisé par le prix,
--  implique des litres bien supérieurs aux litres déclarés — jusqu'à 9x certains jours,
--  confirmé sans rapport avec un changement de prix historique). Séparer la marge
--  essence/gasoil obligerait à séparer ce plafonnement, ce qui changerait le résultat
--  sur l'historique réel. carburant_extra n'a pas ce problème (zéro ligne non vide
--  depuis sa création) — seule sa contribution change de source de marge ici.
--
--  Zéro changement de comportement pour toute ligne réelle actuelle : preuve
--  mathématique, pas seulement observée — jsonb_carburant_extra_commission('{}', ...)
--  vaut toujours 0, et carburant_extra est toujours '{}' aujourd'hui.
-- ============================================================

begin;

alter table public.products add column if not exists marge_unitaire numeric;

create or replace function public.jsonb_carburant_extra_commission(j jsonb, p_organisation_id bigint, p_marge_defaut numeric)
returns numeric
language sql stable
as $$
  select coalesce(sum(
    coalesce((kv.value->>'litres')::numeric, 0) *
    coalesce(
      (select p.marge_unitaire from public.products p
       where p.organisation_id = p_organisation_id and p.categorie = 'carburant' and p.nom = kv.key),
      p_marge_defaut
    )
  ), 0)
  from jsonb_each(coalesce(j, '{}'::jsonb)) kv
$$;

create or replace view public.v_ventes_mensuelles as
with dr as (
  select d.station_id,
    to_char(d.report_date::timestamp with time zone, 'YYYY-MM'::text) as mois,
    sum(coalesce(d.ess_litres, 0::numeric) + coalesce(d.gas_litres, 0::numeric) + jsonb_carburant_extra_litres(d.carburant_extra)) as litres_carburant,
    sum(
      case when coalesce(d.ess_pu, 0::numeric) > 0::numeric then coalesce(d.ess_bon, 0::numeric) / d.ess_pu else 0::numeric end +
      case when coalesce(d.gas_pu, 0::numeric) > 0::numeric then coalesce(d.gas_bon, 0::numeric) / d.gas_pu else 0::numeric end
      + jsonb_carburant_extra_litres_bon(d.carburant_extra)
    ) as litres_bon,
    sum(
      case when coalesce(d.ess_pu, 0::numeric) > 0::numeric then coalesce(d.ess_litres, 0::numeric) * d.ess_pu else coalesce(d.ess_bon, 0::numeric) + coalesce(d.ess_espece, 0::numeric) end +
      case when coalesce(d.gas_pu, 0::numeric) > 0::numeric then coalesce(d.gas_litres, 0::numeric) * d.gas_pu else coalesce(d.gas_bon, 0::numeric) + coalesce(d.gas_espece, 0::numeric) end
      + jsonb_carburant_extra_ca(d.carburant_extra)
    ) as ca_carburant,
    -- commission_carburant : essence+gasoil VERBATIM identique à avant (regroupés, un
    -- seul plafonnement) ; la contribution de carburant_extra est désormais une marge
    -- par produit, additionnée à part plutôt que lissée dans le même plafonnement.
    sum(
      (
        case when coalesce(d.ess_pu, 0::numeric) > 0::numeric then coalesce(d.ess_bon, 0::numeric) / d.ess_pu else 0::numeric end +
        case when coalesce(d.gas_pu, 0::numeric) > 0::numeric then coalesce(d.gas_bon, 0::numeric) / d.gas_pu else 0::numeric end
      ) *
      case
        when st.loyer_sous_contrat then (select s.marge_unitaire from settings s where s.organisation_id = current_org_id()) - coalesce(st.loyer_taux_bons, 0::numeric)
        else coalesce(st.marge_bon, (select s.marge_unitaire from settings s where s.organisation_id = current_org_id()))
      end
      + greatest(
          coalesce(d.ess_litres, 0::numeric) + coalesce(d.gas_litres, 0::numeric) - (
            case when coalesce(d.ess_pu, 0::numeric) > 0::numeric then coalesce(d.ess_bon, 0::numeric) / d.ess_pu else 0::numeric end +
            case when coalesce(d.gas_pu, 0::numeric) > 0::numeric then coalesce(d.gas_bon, 0::numeric) / d.gas_pu else 0::numeric end
          ), 0::numeric
        ) * (select s.marge_unitaire from settings s where s.organisation_id = current_org_id())
      + jsonb_carburant_extra_commission(d.carburant_extra, d.organisation_id, (select s.marge_unitaire from settings s where s.organisation_id = current_org_id()))
    ) as commission_carburant,
    sum(coalesce(d.gaz_espece, 0::numeric)) as ventes_gaz,
    sum(coalesce(d.gaz_promo_espece, 0::numeric)) as ventes_gaz_promo,
    sum(coalesce(d.superette_espece, 0::numeric)) as ventes_superette,
    sum(coalesce(d.lubrifiant_espece, 0::numeric)) as ventes_lubrifiant,
    sum(coalesce(d.ess_espece, 0::numeric) + coalesce(d.gas_espece, 0::numeric) + coalesce(d.gaz_espece, 0::numeric) + coalesce(d.gaz_promo_espece, 0::numeric) + coalesce(d.superette_espece, 0::numeric) + coalesce(d.lubrifiant_espece, 0::numeric) + jsonb_carburant_extra_espece(d.carburant_extra)) as recettes_especes,
    sum(coalesce(d.mobile_money, 0::numeric)) as recettes_mobile_money,
    sum(coalesce(d.ess_bon, 0::numeric) + coalesce(d.gas_bon, 0::numeric) + jsonb_carburant_extra_bon(d.carburant_extra)) as ventes_bon,
    count(*) as jours
  from daily_reports d
  left join stations st on st.id = d.station_id
  group by d.station_id, (to_char(d.report_date::timestamp with time zone, 'YYYY-MM'::text))
), dep as (
  select deposits.station_id,
    to_char(coalesce(deposits.periode_fin, deposits.deposit_date, deposits.report_date)::timestamp with time zone, 'YYYY-MM'::text) as mois,
    sum(deposits.montant) as total_verse
  from deposits
  group by deposits.station_id, (to_char(coalesce(deposits.periode_fin, deposits.deposit_date, deposits.report_date)::timestamp with time zone, 'YYYY-MM'::text))
), exp as (
  select expenses.station_id,
    to_char(expenses.report_date::timestamp with time zone, 'YYYY-MM'::text) as mois,
    sum(expenses.montant) as total_depense
  from expenses
  where coalesce(expenses.non_cash, false) = false
  group by expenses.station_id, (to_char(expenses.report_date::timestamp with time zone, 'YYYY-MM'::text))
), del as (
  select deliveries.station_id,
    to_char(deliveries.report_date::timestamp with time zone, 'YYYY-MM'::text) as mois,
    sum(deliveries.montant) as total_livraisons
  from deliveries
  group by deliveries.station_id, (to_char(deliveries.report_date::timestamp with time zone, 'YYYY-MM'::text))
)
select dr.station_id, dr.mois, dr.litres_carburant, dr.ca_carburant, dr.commission_carburant,
  dr.ventes_gaz, dr.ventes_gaz_promo, dr.ventes_superette, dr.ventes_lubrifiant,
  dr.recettes_especes, dr.recettes_mobile_money, dr.ventes_bon,
  coalesce(dep.total_verse, 0::numeric) as total_verse,
  coalesce(exp.total_depense, 0::numeric) as total_depense,
  coalesce(del.total_livraisons, 0::numeric) as total_livraisons,
  dr.jours, dr.litres_bon
from dr
left join dep on dep.station_id = dr.station_id and dep.mois = dr.mois
left join exp on exp.station_id = dr.station_id and exp.mois = dr.mois
left join del on del.station_id = dr.station_id and del.mois = dr.mois;

commit;
