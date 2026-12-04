-- ============================================================
--  MIGRATION v171 — Suivi des demandes de démo (site vitrine).
--
--  Signalement utilisateur : le formulaire de démo du site vitrine
--  (pumpit-vitrine/api/demo.js) n'envoyait qu'un email (Brevo) — rien
--  n'était enregistré côté admin PumpIT Pro, donc aucun suivi possible
--  (nouveau/contacté/converti/refusé). On ajoute une table dédiée,
--  alimentée directement par le site vitrine (clé anonyme publique,
--  comme pumpit-app lui-même) en plus de l'email qu'on garde.
--
--  Pas de organisation_id : ce sont des prospects, pas encore des
--  clients — table hors du schéma multi-tenant habituel, strictement
--  côté plateforme.
--
--  À exécuter dans Supabase > SQL Editor > Run (après v170).
-- ============================================================

begin;

create table public.demo_requests (
  id bigint generated always as identity primary key,
  nom text not null,
  email text,
  telephone text not null,
  station text not null,
  nb_stations text,
  pays text,   -- déclaratif (le formulaire public peut recevoir des demandes de n'importe quel pays)
  statut text not null default 'nouveau',   -- nouveau | contacte | converti | refuse
  note text,
  traite_par uuid references auth.users(id),
  traite_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.demo_requests enable row level security;

-- Le site vitrine n'est pas authentifié (prospect anonyme) : seule l'écriture (insert) est
-- ouverte, jamais la lecture — même principe que n'importe quel formulaire public.
create policy p_demo_requests_ins on public.demo_requests for insert
  to anon
  with check (true);

create policy p_demo_requests_sel on public.demo_requests for select
  using (agent_can('demos'));

create policy p_demo_requests_upd on public.demo_requests for update
  using (agent_can('demos'))
  with check (agent_can('demos'));

-- Nouvelle permission plateforme dédiée (pas "clients" : un prospect n'est pas encore un
-- client) — accordée à commercial et super_admin, comme demandé.
update public.plateforme_roles set permissions = array_append(permissions, 'demos')
  where key in ('commercial', 'super_admin') and not ('demos' = any(permissions));

commit;
