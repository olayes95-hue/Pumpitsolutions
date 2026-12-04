-- ============================================================
--  MIGRATION v176 — Journal d'activité du back-office PumpIT.
--
--  Demande utilisateur : voir qui fait quoi dans le back-office
--  (équipe PumpIT, clients, demandes de démo, réglages &
--  notifications) — distinct du "Journal d'audit" déjà existant côté
--  app client (audit_log, limité aux données d'une station/organisation).
--
--  Même principe (trigger générique + table de log), mais SANS le
--  rattachement organisation_id/station_id (ce journal est
--  transversal, pas borné à un client) et avec un filtre WHEN sur
--  `profiles` pour ne capter que les changements liés à un agent
--  plateforme (sinon CHAQUE modification de profil tenant, partout,
--  polluerait ce journal).
--
--  Lecture réservée à agent_can('agents') — même permission que
--  "Équipe PumpIT", qui gère déjà ces rôles/comptes.
--
--  À exécuter dans Supabase > SQL Editor > Run (après v175).
-- ============================================================

begin;

create table public.activite_backoffice (
  id bigint generated always as identity primary key,
  table_name text not null,
  row_id text,
  action text not null,
  changed_by uuid,
  changed_by_email text,
  old_data jsonb,
  new_data jsonb,
  changed_at timestamptz not null default now()
);
create index idx_activite_bo_time on public.activite_backoffice (changed_at desc);
create index idx_activite_bo_table on public.activite_backoffice (table_name, changed_at desc);
alter table public.activite_backoffice enable row level security;
create policy p_activite_bo_sel on public.activite_backoffice for select using (agent_can('agents'));

create or replace function public.log_activite_backoffice()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_email text; v_row jsonb; v_row_id text;
begin
  v_row := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_row_id := coalesce(v_row->>'id', v_row->>'key');
  select email into v_email from auth.users where id = auth.uid();
  insert into public.activite_backoffice(table_name, row_id, action, changed_by, changed_by_email, old_data, new_data)
  values (tg_table_name, v_row_id, tg_op, auth.uid(), v_email,
    case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) else null end);
  return case when tg_op = 'DELETE' then old else new end;
end; $$;

-- Équipe PumpIT.
create trigger trg_log_bo_plateforme_roles after insert or update or delete on public.plateforme_roles
  for each row execute function public.log_activite_backoffice();

-- profiles est partagé avec les données tenant : ne logguer QUE les changements liés à un agent
-- plateforme (ajout/retrait/rôle), jamais les milliers de modifications de profils clients.
create trigger trg_log_bo_profiles_agent after update on public.profiles
  for each row
  when ((old.plateforme_role is distinct from new.plateforme_role)
    or (old.approved is distinct from new.approved and (old.plateforme_role is not null or new.plateforme_role is not null)))
  execute function public.log_activite_backoffice();

-- Clients.
create trigger trg_log_bo_organisations after insert or update on public.organisations
  for each row execute function public.log_activite_backoffice();
create trigger trg_log_bo_stations after insert or update on public.stations
  for each row execute function public.log_activite_backoffice();

-- Demandes de démo (changement de statut/note).
create trigger trg_log_bo_demo_requests after update on public.demo_requests
  for each row execute function public.log_activite_backoffice();

-- Réglages & notifications.
create trigger trg_log_bo_notification_rules after insert or update or delete on public.notification_rules
  for each row execute function public.log_activite_backoffice();
create trigger trg_log_bo_plateforme_reglages after update on public.plateforme_reglages
  for each row execute function public.log_activite_backoffice();

commit;
