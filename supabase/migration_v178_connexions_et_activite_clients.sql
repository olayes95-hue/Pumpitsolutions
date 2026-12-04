-- ============================================================
--  MIGRATION v178 — Connexions + activité clients, vue plateforme.
--
--  Demande utilisateur : voir, depuis le back-office, qui se connecte
--  et qui fait quoi sur l'app, pour TOUS les clients (pas juste
--  l'équipe PumpIT comme le journal d'activité déjà construit) —
--  connexions réussies ET échouées.
--
--  auth.audit_log_entries (le journal d'auth intégré de Supabase)
--  n'est pas peuplé sur ce projet (vérifié : RLS activé, aucune
--  policy, 0 ligne malgré des connexions récentes) — table de log
--  dédiée à la place, alimentée depuis le front (lib/auth.jsx +
--  Login.jsx).
--
--  Pour "qui fait quoi" : réutilise `audit_log`, déjà en place côté
--  app client, mais borné par organisation (tenant_isolation
--  RESTRICTIVE) — jamais touché ici, pour ne pas affaiblir la vraie
--  étanchéité entre clients. À la place, une fonction dédiée
--  (SECURITY DEFINER, même pattern que profil_tenant_par_email)
--  vérifie elle-même agent_can('agents') et lit across tous les
--  clients.
--
--  À exécuter dans Supabase > SQL Editor > Run (après v177).
-- ============================================================

begin;

create table public.connexions_log (
  id bigint generated always as identity primary key,
  user_id uuid,
  email_tentative text,
  succes boolean not null,
  raison_echec text,
  created_at timestamptz not null default now()
);
create index idx_connexions_log_time on public.connexions_log (created_at desc);
alter table public.connexions_log enable row level security;
-- Un échec de connexion n'a pas de session (anon) ; une réussite est journalisée juste après
-- l'obtention de la session (authenticated) — les deux doivent pouvoir écrire.
create policy p_connexions_log_ins on public.connexions_log for insert to anon, authenticated with check (true);
create policy p_connexions_log_sel on public.connexions_log for select using (agent_can('agents'));

create or replace function public.connexions_plateforme(p_limit int default 300)
returns table(id bigint, user_id uuid, email_tentative text, succes boolean, raison_echec text, created_at timestamptz, organisation_nom text, full_name text)
language plpgsql security definer set search_path = public as $$
begin
  if not agent_can('agents') then raise exception 'Permission « équipe » requise.'; end if;
  return query
    select c.id, c.user_id, c.email_tentative, c.succes, c.raison_echec, c.created_at, o.nom, p.full_name
    from public.connexions_log c
    left join public.profiles p on p.id = c.user_id
    left join public.organisations o on o.id = p.organisation_id
    order by c.created_at desc limit p_limit;
end; $$;
revoke all on function public.connexions_plateforme(int) from public, anon;
grant execute on function public.connexions_plateforme(int) to authenticated;

create or replace function public.activite_clients_plateforme(p_limit int default 300)
returns table(id bigint, table_name text, row_id text, action text, station_id bigint, changed_by uuid, changed_by_email text, old_data jsonb, new_data jsonb, changed_at timestamptz, organisation_id bigint, organisation_nom text)
language plpgsql security definer set search_path = public as $$
begin
  if not agent_can('agents') then raise exception 'Permission « équipe » requise.'; end if;
  return query
    select a.id, a.table_name, a.row_id, a.action, a.station_id, a.changed_by, a.changed_by_email, a.old_data, a.new_data, a.changed_at, a.organisation_id, o.nom
    from public.audit_log a left join public.organisations o on o.id = a.organisation_id
    order by a.changed_at desc limit p_limit;
end; $$;
revoke all on function public.activite_clients_plateforme(int) from public, anon;
grant execute on function public.activite_clients_plateforme(int) to authenticated;

commit;
