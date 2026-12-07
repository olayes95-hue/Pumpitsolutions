-- ============================================================
--  MIGRATION v186 — Point financier : commission gaz/lubrifiant à 0 F en mode "Stock seul".
--
--  Signalé par l'utilisateur, qui a eu raison de pousser l'investigation : v_sorties_deduites
--  (quantité déduite de deux relevés de stock consécutifs + entrées, migration_v122) a de
--  vraies données non nulles pour Beaurivage/Vedoko (vérifié : 82 bouteilles "6 kg" déduites
--  en novembre 2026, station 1) — mon diagnostic précédent (« rien à calculer ») était faux.
--  v_commission_reelle_mensuelle n'utilisait que gaz_vendu_*/lubrifiant_vendu (déclaration
--  DIRECTE de la quantité vendue), jamais la quantité déduite du stock — donc 0 F pour toute
--  station en mode "Stock seul" (stations.suivi_lub_gaz = 'stock'), alors que la vraie
--  quantité vendue est connaissable.
--
--  Correctif, PAR MOIS (pas par station) : la commission gaz/lubrifiant utilise la
--  déclaration directe (gaz_vendu_*/lubrifiant_vendu) quand elle existe pour ce mois-là, et
--  ne retombe sur v_sorties_deduites QUE pour un mois où la déclaration directe est
--  exactement nulle. Décidé ainsi plutôt que de se fier à stations.suivi_lub_gaz (le réglage
--  ACTUEL de la station) : testé d'abord avec une condition sur ce réglage, et constaté sur
--  les vraies données que les deux stations réelles ont changé de réglage dans le temps
--  (commission directe bien présente de juillet à octobre 2026, plus du tout en novembre) —
--  une condition sur le réglage actuel aurait donc appliqué le mode "stock" rétroactivement
--  à des mois où la déclaration directe existait déjà, et doublé la commission de ces
--  mois-là. La condition sur la donnée elle-même (déclaration nulle ce mois précis) est
--  robuste à ce changement de réglage dans le temps, sans avoir besoin d'un historique du
--  réglage qui n'existe pas. Une sortie déduite négative (stock qui augmente plus que les
--  entrées enregistrées — ex. une correction d'inventaire non journalisée comme "entrée")
--  est ramenée à 0 : ce n'est jamais une vente négative.
--
--  Comparaison avant/après exigée par le projet pour toute vue de calcul déjà utilisée en
--  production — testée dans une transaction ROLLBACK contre les vraies données avant
--  d'appliquer pour de bon (voir le compte rendu de session pour le détail des deux essais,
--  le premier ayant révélé le risque de double compte corrigé ici).
-- ============================================================

begin;

create or replace view public.v_commission_reelle_mensuelle as
with lub_jour as (
  select r.id,
    sum(coalesce(nullif(kv.value, '')::numeric, 0) * (coalesce(pr.prix_vente, 0) - coalesce(pr.prix_achat, 0))) as commission_lubrifiant
  from daily_reports r, lateral jsonb_each_text(coalesce(r.lubrifiant_vendu, '{}'::jsonb)) kv(key, value)
  left join products pr on pr.categorie = 'lubrifiant' and pr.nom = kv.key
  group by r.id
), promo_jour as (
  select r.id,
    sum(coalesce(nullif(kv.value, '')::numeric, 0) * (coalesce(pr.prix_vente, 0) - coalesce(pr.prix_achat, 0))) as commission_gaz_promo
  from daily_reports r, lateral jsonb_each_text(coalesce(r.gaz_promo_vendu, '{}'::jsonb)) kv(key, value)
  left join products pr on pr.categorie = 'gaz_promo' and pr.nom = kv.key
  group by r.id
), -- Déduit du stock, par mois — n'est utilisé qu'en repli, voir commission_directe_mensuelle
   -- plus bas, jamais ajouté quand une déclaration directe existe déjà pour ce mois.
sorties_mensuelles as (
  select
    sd.station_id,
    to_char(sd.report_date, 'YYYY-MM') as mois,
    sum(case when sd.categorie = 'gaz' then greatest(sd.sortie_deduite, 0) * (coalesce(pr.prix_vente, 0) - coalesce(pr.prix_achat, 0)) else 0 end) as commission_gaz_deduite,
    sum(case when sd.categorie = 'lubrifiant' then greatest(sd.sortie_deduite, 0) * (coalesce(pr.prix_vente, 0) - coalesce(pr.prix_achat, 0)) else 0 end) as commission_lubrifiant_deduite
  from v_sorties_deduites sd
  left join products pr on pr.categorie = sd.categorie and pr.nom = sd.produit
  where sd.categorie in ('gaz', 'lubrifiant')
  group by sd.station_id, to_char(sd.report_date, 'YYYY-MM')
), commission_directe_mensuelle as (
  select r.station_id,
    to_char(r.report_date, 'YYYY-MM') as mois,
    sum(coalesce(r.gaz_vendu_3, 0) * (coalesce(p3.prix_vente, 0) - coalesce(p3.prix_achat, 0))
      + coalesce(r.gaz_vendu_6, 0) * (coalesce(p6.prix_vente, 0) - coalesce(p6.prix_achat, 0))
      + coalesce(r.gaz_vendu_12, 0) * (coalesce(p12.prix_vente, 0) - coalesce(p12.prix_achat, 0))
      + coalesce(r.gaz_vendu_38, 0) * (coalesce(p38.prix_vente, 0) - coalesce(p38.prix_achat, 0))) as commission_gaz_directe,
    sum(coalesce(lj.commission_lubrifiant, 0)) as commission_lubrifiant_directe,
    sum(coalesce(pj.commission_gaz_promo, 0)) as commission_gaz_promo
  from daily_reports r
  left join products p3 on p3.categorie = 'gaz' and p3.nom = '3 kg'
  left join products p6 on p6.categorie = 'gaz' and p6.nom = '6 kg'
  left join products p12 on p12.categorie = 'gaz' and p12.nom = '12 kg'
  left join products p38 on p38.categorie = 'gaz' and p38.nom = '38 kg'
  left join lub_jour lj on lj.id = r.id
  left join promo_jour pj on pj.id = r.id
  group by r.station_id, to_char(r.report_date, 'YYYY-MM')
)
select cdm.station_id,
  cdm.mois,
  case when cdm.commission_gaz_directe > 0 then cdm.commission_gaz_directe else coalesce(sm.commission_gaz_deduite, 0) end as commission_gaz,
  case when cdm.commission_lubrifiant_directe > 0 then cdm.commission_lubrifiant_directe else coalesce(sm.commission_lubrifiant_deduite, 0) end as commission_lubrifiant,
  cdm.commission_gaz_promo
from commission_directe_mensuelle cdm
left join sorties_mensuelles sm on sm.station_id = cdm.station_id and sm.mois = cdm.mois;

commit;
