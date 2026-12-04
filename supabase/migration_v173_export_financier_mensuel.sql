-- ============================================================
--  MIGRATION v173 — Export financier mensuel automatique (directeurs).
--
--  Demande utilisateur : le 1er de chaque mois, chaque directeur reçoit
--  par e-mail le compte de résultat du mois précédent pour sa ou ses
--  stations (un seul e-mail groupé s'il en a plusieurs — profile_stations,
--  même logique que station.jsx côté app).
--
--  1. Table de suivi des envois — évite un double envoi si la fonction
--     planifiée (cron) tourne plus d'une fois le même jour.
--  2. Fonction SECURITY DEFINER qui relie profiles + auth.users + stations
--     pour la fonction edge (service_role uniquement — expose des emails,
--     jamais accessible à authenticated/anon).
--
--  À exécuter dans Supabase > SQL Editor > Run (après v172).
-- ============================================================

begin;

create table public.export_financier_envois (
  id bigint generated always as identity primary key,
  type text not null,              -- 'mensuel' | 'annuel' (bilan, à venir)
  periode text not null,           -- 'YYYY-MM' pour mensuel
  profile_id uuid not null references auth.users(id),
  statut text not null default 'envoye',   -- envoye | echec
  erreur text,
  envoye_at timestamptz not null default now(),
  unique (type, periode, profile_id)
);
alter table public.export_financier_envois enable row level security;
create policy p_export_fin_sel on public.export_financier_envois for select
  using (agent_can('notifications') or agent_can('agents'));

create or replace function public.directeurs_stations_pour_export()
returns table(profile_id uuid, email text, full_name text, station_id bigint, organisation_id bigint)
language sql security definer set search_path = public as $$
  select p.id, u.email, p.full_name, s.id, s.organisation_id
  from public.profiles p
  join auth.users u on u.id = p.id
  join public.profile_stations ps on ps.profile_id = p.id
  join public.stations s on s.id = ps.station_id
  where p.role = 'directeur' and p.approved = true and u.email is not null;
$$;
revoke all on function public.directeurs_stations_pour_export() from public, anon, authenticated;
grant execute on function public.directeurs_stations_pour_export() to service_role;

commit;
