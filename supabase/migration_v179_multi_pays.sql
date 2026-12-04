-- ============================================================
--  MIGRATION v179 — Préparer le multi-pays (phases A/B/C du plan).
--
--  Demande utilisateur : rendre la solution exposable dans plusieurs
--  pays. Portée confirmée : devise, règles fiscales locales (donnée
--  configurable, pas de refonte des calculs), champ pays — la
--  traduction de l'interface (phase D) est un chantier à part, reporté.
--
--  Tout par défaut à la valeur actuelle (Bénin, F, 0,1%) : aucun
--  client existant n'est affecté tant que rien n'est changé dans sa
--  fiche.
--
--  À exécuter dans Supabase > SQL Editor > Run (après v178).
-- ============================================================

begin;

alter table public.organisations
  add column if not exists pays text not null default 'Bénin',
  add column if not exists devise_symbole text not null default 'F',
  add column if not exists taux_impot_resultat numeric not null default 0.001 check (taux_impot_resultat >= 0);

commit;
