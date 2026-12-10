-- ============================================================
--  MIGRATION v211 — Dette technique, Lot 4 : registre des migrations appliquées.
--
--  Jusqu'ici, 224 fichiers supabase/migration_v*.sql existent sans aucune table pour
--  dire ce qui est réellement appliqué où (confirmé dans docs/AUDIT_DETTE_TECHNIQUE.md).
--  Décision prise avec l'utilisateur : la table démarre VIDE — reconstituer
--  l'historique complet des 224 migrations aurait été long et risqué (deviner un faux
--  état pour les plus anciennes). À partir de v211, chaque migration s'enregistre
--  elle-même (dernière instruction du fichier) — voir docs/PLAN_DETTE_TECHNIQUE.md.
--
--  Table d'administration technique, jamais lue par l'application ni exposée au
--  client — pas de RLS, comme schema.sql/les fichiers de migration eux-mêmes.
-- ============================================================

begin;

create table public.schema_migrations (
  version text primary key,
  applique_le timestamptz not null default now(),
  description text
);

insert into public.schema_migrations (version, description) values
  ('v211', 'Registre des migrations (cette table), démarré vide — dette technique Lot 4.')
  on conflict (version) do nothing;

commit;
