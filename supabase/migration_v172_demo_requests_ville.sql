-- ============================================================
--  MIGRATION v172 — demo_requests : champ Ville.
--
--  Demande utilisateur : sélecteur de pays (fait côté formulaire) +
--  champ ville libre, distinct du nom de la station.
--
--  À exécuter dans Supabase > SQL Editor > Run (après v171).
-- ============================================================

begin;

alter table public.demo_requests add column if not exists ville text;

commit;
