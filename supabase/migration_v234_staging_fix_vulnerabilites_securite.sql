-- Même correction que migration_v234 (appliquée en production), pour le projet Supabase
-- pumpit-staging (ref evjzbereanzjjcvskktw) — signalé séparément par l'utilisateur
-- ("encore une vulnérabilité sur supabase STAGING"). Jamais appliquée là-bas puisque staging
-- est resté figé à migration_v128 (voir STAGING.md) et accuse donc le même retard de sécurité.
--
-- Écarts propres à staging (vérifiés avant d'écrire ce fichier) :
-- - public.schema_migrations existe ici (table de suivi des migrations, propre à ce projet) et
--   avait elle aussi la RLS désactivée + les droits complets anon/authenticated — n'existe plus
--   du tout dans public en production, donc sans équivalent à répliquer là-bas.
-- - Une 9e fonction sans search_path : jsonb_carburant_extra_commission (n'existe plus en
--   production, remplacée depuis par un autre mécanisme — gardée ici en l'état, juste
--   sécurisée, pas de refonte du schéma en retard).

alter table public.manque_verser_mensuel_cache add column if not exists organisation_id bigint references public.organisations(id);
update public.manque_verser_mensuel_cache c set organisation_id = s.organisation_id
  from public.stations s where s.id = c.station_id and c.organisation_id is null;
alter table public.manque_verser_mensuel_cache alter column organisation_id set not null;
alter table public.manque_verser_mensuel_cache alter column organisation_id set default current_org_id();

drop trigger if exists trg_set_organisation on public.manque_verser_mensuel_cache;
create trigger trg_set_organisation before insert on public.manque_verser_mensuel_cache
  for each row execute function public.set_organisation_id();

alter table public.manque_verser_mensuel_cache enable row level security;

drop policy if exists "p_mvmc_sel" on public.manque_verser_mensuel_cache;
drop policy if exists "p_mvmc_ins" on public.manque_verser_mensuel_cache;
drop policy if exists "p_mvmc_upd" on public.manque_verser_mensuel_cache;
drop policy if exists "p_mvmc_del" on public.manque_verser_mensuel_cache;
drop policy if exists "tenant_isolation" on public.manque_verser_mensuel_cache;

create policy "p_mvmc_sel" on public.manque_verser_mensuel_cache for select
  using (is_admin() or station_id = my_station() or (array[station_id] && my_accessible_stations() and has_permission('view_finance')));
create policy "p_mvmc_ins" on public.manque_verser_mensuel_cache for insert
  with check (is_admin());
create policy "p_mvmc_upd" on public.manque_verser_mensuel_cache for update
  using (is_admin()) with check (is_admin());
create policy "p_mvmc_del" on public.manque_verser_mensuel_cache for delete
  using (is_admin());
create policy "tenant_isolation" on public.manque_verser_mensuel_cache as restrictive
  using (organisation_id = current_org_id()) with check (organisation_id = current_org_id());

-- schema_migrations : table de suivi interne, jamais lue par l'appli (aucune référence côté
-- frontend) — RLS activée sans aucune politique, donc plus accessible du tout via l'API
-- publique (anon/authenticated), seulement par le SQL Editor/migrations directes.
alter table public.schema_migrations enable row level security;

create or replace function public.prevent_conge_self_validation()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if auth.uid() = old.employe_id and not (public.is_admin() or (select public.my_permissions()) && array['manage_team']) then
    if new.statut is distinct from old.statut and new.statut <> 'annulee' then
      raise exception 'Seul le gérant ou le directeur peut valider ou refuser une demande de congé.';
    end if;
    if new.decidee_par is distinct from old.decidee_par or new.decidee_at is distinct from old.decidee_at
       or new.note_decision is distinct from old.note_decision then
      raise exception 'Champs réservés au gérant/directeur.';
    end if;
    if old.statut <> 'en_attente' and (new.statut is distinct from old.statut or new.date_debut is distinct from old.date_debut or new.date_fin is distinct from old.date_fin) then
      raise exception 'Une demande déjà traitée ne peut plus être modifiée par l''employé.';
    end if;
  end if;
  return new;
end; $function$;

create or replace function public.prevent_demande_tampering()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if auth.uid() = old.employe_id and not (public.is_admin() or (select public.my_permissions()) && array['manage_team']) then
    if new.motif is distinct from old.motif
       or new.date_limite is distinct from old.date_limite
       or new.employe_id is distinct from old.employe_id
       or new.station_id is distinct from old.station_id
       or new.created_by is distinct from old.created_by
       or new.decision is distinct from old.decision
       or new.decided_at is distinct from old.decided_at
       or new.decided_by is distinct from old.decided_by
       or new.statut <> 'repondue' then
      raise exception 'Vous ne pouvez modifier que votre réponse.';
    end if;
  end if;
  return new;
end; $function$;

create or replace function public.prevent_rh_self_edit()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if auth.uid() = old.id and not (public.is_admin() or (select public.my_permissions()) && array['manage_team']) then
    if new.contrat_type is distinct from old.contrat_type
       or new.contrat_fin is distinct from old.contrat_fin
       or new.cnss_declare is distinct from old.cnss_declare
       or new.assurance_maladie_fin is distinct from old.assurance_maladie_fin
       or new.visite_medicale_le is distinct from old.visite_medicale_le
       or new.visite_medicale_mois is distinct from old.visite_medicale_mois
       or new.salaire_mensuel is distinct from old.salaire_mensuel then
      raise exception 'Champs RH réservés à la direction (manage_team).';
    end if;
  end if;
  return new;
end; $function$;

create or replace function public.jsonb_carburant_extra_litres(j jsonb)
returns numeric
language sql
immutable
set search_path to 'public'
as $function$
  select coalesce(sum(coalesce((kv.value->>'litres')::numeric, 0)), 0) from jsonb_each(coalesce(j, '{}'::jsonb)) kv
$function$;

create or replace function public.jsonb_carburant_extra_litres_bon(j jsonb)
returns numeric
language sql
immutable
set search_path to 'public'
as $function$
  select coalesce(sum(case when coalesce((kv.value->>'pu')::numeric, 0) > 0 then coalesce((kv.value->>'bon')::numeric, 0) / (kv.value->>'pu')::numeric else 0 end), 0)
  from jsonb_each(coalesce(j, '{}'::jsonb)) kv
$function$;

create or replace function public.jsonb_carburant_extra_bon(j jsonb)
returns numeric
language sql
immutable
set search_path to 'public'
as $function$
  select coalesce(sum(coalesce((kv.value->>'bon')::numeric, 0)), 0) from jsonb_each(coalesce(j, '{}'::jsonb)) kv
$function$;

create or replace function public.jsonb_carburant_extra_espece(j jsonb)
returns numeric
language sql
immutable
set search_path to 'public'
as $function$
  select coalesce(sum(coalesce((kv.value->>'espece')::numeric, 0)), 0) from jsonb_each(coalesce(j, '{}'::jsonb)) kv
$function$;

create or replace function public.jsonb_carburant_extra_ca(j jsonb)
returns numeric
language sql
immutable
set search_path to 'public'
as $function$
  select coalesce(sum(
    case when coalesce((kv.value->>'pu')::numeric, 0) > 0
      then coalesce((kv.value->>'litres')::numeric, 0) * (kv.value->>'pu')::numeric
      else coalesce((kv.value->>'bon')::numeric, 0) + coalesce((kv.value->>'espece')::numeric, 0)
    end), 0)
  from jsonb_each(coalesce(j, '{}'::jsonb)) kv
$function$;

create or replace function public.jsonb_carburant_extra_commission(j jsonb, p_organisation_id bigint, p_marge_defaut numeric)
returns numeric
language sql
stable
set search_path to 'public'
as $function$
  select coalesce(sum(
    coalesce((kv.value->>'litres')::numeric, 0) *
    coalesce(
      (select p.marge_unitaire from public.products p
       where p.organisation_id = p_organisation_id and p.categorie = 'carburant' and p.nom = kv.key),
      p_marge_defaut
    )
  ), 0)
  from jsonb_each(coalesce(j, '{}'::jsonb)) kv
$function$;
