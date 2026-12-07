-- ============================================================
--  Lot 1 (docs/PLAN_DETTE_TECHNIQUE.md) — tests de non-régression des calculs financiers.
--
--  Jeu de données figé, rejoué dans une transaction TERMINÉE PAR ROLLBACK (méthode de
--  référence du projet, voir docs/PLAN_DE_TESTS.md) : rien n'est jamais conservé en base.
--  Chaque bloc `do $$ ... assert ...; end $$;` échoue bruyamment (exception) si le résultat
--  réel diverge du résultat attendu — c'est le filet de sécurité qui doit se déclencher avant
--  qu'une régression de calcul financier n'atteigne la production.
--
--  Date du jour (`current_date`) utilisée plutôt qu'une date figée : `enregistrer_saisie_jour`
--  refuse toute date hors de la fenêtre de correction du gérant (`jours_correction_gerant`,
--  2 jours par défaut) — une date écrite en dur se serait périmée dès la session suivante.
--
--  À exécuter sur STAGING uniquement :
--  psql "postgresql://postgres.<ref-staging>@...:6543/postgres" -f supabase/tests/calculs_financiers.sql
--  Prérequis : le profil de test 77777777-7777-7777-7777-777777777777 (gérant, station 1) et
--  le produit "Super 95" (organisation_id=1, catégorie carburant) doivent exister sur staging
--  — déjà créés lors des tests manuels de la migration_v183 ; sinon, les (re)créer d'abord
--  avec le script de fixtures habituel de ce projet (profiles/auth.users + triggers désactivés).
-- ============================================================

\set ON_ERROR_STOP on

begin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub','77777777-7777-7777-7777-777777777777','role','authenticated')::text, true);

-- --- Scénario 1 : commission carburant + écart de caisse, Essence/Gasoil seuls -----------
select enregistrer_saisie_jour(
  1::bigint, current_date, 'apres-midi',
  jsonb_build_object(
    'ess_litres', 1000, 'ess_pu', 750, 'ess_bon', 100000, 'ess_espece', 650000,
    'gas_litres', 500, 'gas_pu', 700, 'gas_bon', 50000, 'gas_espece', 300000
  ),
  true
);

do $$
declare v record;
begin
  select * into v from v_ventes_mensuelles where station_id = 1 and mois = to_char(current_date, 'YYYY-MM');
  assert v.litres_carburant = 1500, format('litres_carburant attendu 1500, obtenu %s', v.litres_carburant);
  assert v.ca_carburant = 1100000, format('ca_carburant attendu 1 100 000, obtenu %s', v.ca_carburant);
  -- 1500 L x marge_unitaire (settings.marge_unitaire de l'organisation 1, jeu de données de référence)
  assert v.commission_carburant = 1500 * (select marge_unitaire from settings where organisation_id = 1),
    format('commission_carburant attendu %s, obtenu %s', 1500 * (select marge_unitaire from settings where organisation_id = 1), v.commission_carburant);
  assert v.recettes_especes = 950000, format('recettes_especes attendu 950 000, obtenu %s', v.recettes_especes);
  assert v.ventes_bon = 150000, format('ventes_bon attendu 150 000, obtenu %s', v.ventes_bon);
end $$;

do $$
declare carb record;
begin
  select * into carb from v_recette_groupe_jour where station_id = 1 and report_date = current_date and pole_groupe = 'carburant';
  assert carb.espece = 950000, format('v_recette_groupe_jour (carburant) attendu 950 000, obtenu %s', carb.espece);
end $$;

-- --- Scénario 2 : même jour, avec un type de carburant au-delà d'Essence/Gasoil ----------
-- Non-régression de migration_v183 : litres/CA/commission/recettes_especes du type
-- supplémentaire (Super 95, prix catalogue 900 F/L) doivent s'additionner à ceux d'Essence/
-- Gasoil, SANS changer leur propre calcul (Essence/Gasoil restent sur leurs colonnes dédiées).
select enregistrer_saisie_jour(
  1::bigint, current_date, 'apres-midi',
  jsonb_build_object(
    'ess_litres', 1000, 'ess_pu', 750, 'ess_bon', 100000, 'ess_espece', 650000,
    'gas_litres', 500, 'gas_pu', 700, 'gas_bon', 50000, 'gas_espece', 300000,
    'carburant_extra', jsonb_build_object('Super 95', jsonb_build_object('litres', 100, 'bon', 0, 'espece', 90000, 'pu', 900))
  ),
  true
);

do $$
declare v record;
begin
  select * into v from v_ventes_mensuelles where station_id = 1 and mois = to_char(current_date, 'YYYY-MM');
  assert v.litres_carburant = 1600, format('litres_carburant (avec Super 95) attendu 1600, obtenu %s', v.litres_carburant);
  assert v.ca_carburant = 1190000, format('ca_carburant (avec Super 95) attendu 1 190 000, obtenu %s', v.ca_carburant);
  assert v.commission_carburant = 1600 * (select marge_unitaire from settings where organisation_id = 1),
    format('commission_carburant (avec Super 95) attendu %s, obtenu %s', 1600 * (select marge_unitaire from settings where organisation_id = 1), v.commission_carburant);
  assert v.recettes_especes = 1040000, format('recettes_especes (avec Super 95, +90 000 espèces) attendu 1 040 000, obtenu %s', v.recettes_especes);
end $$;

do $$
declare carb record;
begin
  select * into carb from v_recette_groupe_jour where station_id = 1 and report_date = current_date and pole_groupe = 'carburant';
  assert carb.espece = 1040000, format('v_recette_groupe_jour (carburant, avec Super 95) attendu 1 040 000, obtenu %s', carb.espece);
end $$;

rollback;
select 'calculs_financiers.sql : tous les blocs assert ont passé (aucune exception levée)' as resultat;
