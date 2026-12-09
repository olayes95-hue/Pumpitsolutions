-- ============================================================
--  MIGRATION v191 — Suppression de la table orpheline lubrifiant_types (Lot 2, question
--  restée ouverte depuis l'audit initial).
--
--  Aucune référence dans src/ ni supabase/functions/, aucune clé étrangère d'une autre table
--  vers elle (re-vérifié avant cette migration). Le catalogue des lubrifiants vit aujourd'hui
--  dans `products` (categorie='lubrifiant'), cette table-ci (15 lignes, jamais lue par le
--  code actuel) est un reliquat d'un ancien modèle de données.
-- ============================================================

begin;

drop table if exists public.lubrifiant_types;

commit;
