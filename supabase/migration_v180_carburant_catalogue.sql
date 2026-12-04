-- ============================================================
--  MIGRATION v180 — Carburant : fondation du catalogue multi-types (Phase 0).
--
--  Plan convenu avec l'utilisateur : préparer la possibilité de vendre
--  plusieurs types de carburant (ex. Super 95) en plus d'Essence/Gasoil,
--  chacun associé à une pompe — sans rien casser de ce qui existe.
--
--  Phase 0 (ce fichier) : zéro changement visible pour les clients
--  existants. Crée juste le catalogue (table `products`, catégorie
--  'carburant', déjà utilisée pour gaz/lubrifiant/supérette — aucune
--  nouvelle table) avec Essence/Gasoil recopiés depuis `settings`, pour
--  que l'admin puisse DÈS MAINTENANT ajouter un type supplémentaire
--  (Produits et prix > Carburant > "+ Autre type de carburant").
--  Essence/Gasoil restent pilotés par settings.essence_*/gasoil_* comme
--  avant — ce catalogue ne les remplace pas encore (phases 2/3 à venir).
--
--  À exécuter dans Supabase > SQL Editor > Run (après v179).
-- ============================================================

begin;

insert into public.products (organisation_id, categorie, nom, unite, prix_vente, prix_achat, actif, ordre, statut)
select s.organisation_id, 'carburant', 'Essence', 'litre', s.essence_pv, s.essence_pa, true, 10, 'valide'
from public.settings s
where not exists (
  select 1 from public.products p where p.organisation_id = s.organisation_id and p.categorie = 'carburant' and p.nom = 'Essence'
);

insert into public.products (organisation_id, categorie, nom, unite, prix_vente, prix_achat, actif, ordre, statut)
select s.organisation_id, 'carburant', 'Gasoil', 'litre', s.gasoil_pv, s.gasoil_pa, true, 20, 'valide'
from public.settings s
where not exists (
  select 1 from public.products p where p.organisation_id = s.organisation_id and p.categorie = 'carburant' and p.nom = 'Gasoil'
);

commit;
