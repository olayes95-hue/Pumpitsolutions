-- ============================================================
--  MIGRATION v198 — Permissions personnalisées par utilisateur, en plus des permissions
--  par rôle (déjà réservées au super admin plateforme, onglet "Rôles").
--
--  Demandé par l'utilisateur : un administrateur de station doit pouvoir ajuster, pour un
--  utilisateur précis de sa propre organisation, les écrans qu'il voit — sans changer ça
--  pour tous les autres utilisateurs du même rôle.
--
--  has_permission()/my_permissions() sont le seul point de résolution des permissions,
--  utilisé par la quasi-totalité des policies RLS de l'app — les modifier ici propage la
--  surcharge partout sans toucher aux policies individuelles. Logique : surcharge explicite
--  si elle existe pour cet utilisateur, sinon le rôle comme aujourd'hui (zéro changement de
--  comportement pour tout utilisateur sans surcharge).
--
--  role='admin' court-circuite déjà tout via is_admin() — reste inchangé, aucune surcharge
--  n'a d'effet sur lui (comme l'onglet Rôles l'affiche déjà : "L'admin a toujours accès à tout").
-- ============================================================

begin;

create table public.profile_permissions_override (
  user_id uuid not null references public.profiles(id) on delete cascade,
  permission_key text not null references public.permissions(key) on delete cascade,
  granted boolean not null,
  organisation_id bigint not null default public.current_org_id(),
  created_by uuid references public.profiles(id),
  created_at timestamptz default now(),
  primary key (user_id, permission_key)
);

alter table public.profile_permissions_override enable row level security;

create policy p_ppo_sel on public.profile_permissions_override for select
  using (is_admin() or user_id = auth.uid());

-- Sécurité critique : un admin ne peut écrire QUE pour un utilisateur de SA PROPRE
-- organisation — vérifié sur l'utilisateur CIBLE, pas seulement sur la ligne elle-même.
-- Sans ce exists(), un admin de l'organisation A pourrait tagger organisation_id=1 (la
-- sienne) tout en ciblant un user_id de l'organisation B — et ce user récupérerait quand
-- même la surcharge, puisque has_permission()/my_permissions() lisent par user_id, jamais
-- filtré par organisation_id.
create policy p_ppo_write on public.profile_permissions_override for all
  using (is_admin())
  with check (is_admin() and exists (
    select 1 from public.profiles p where p.id = user_id and p.organisation_id = current_org_id()));

create policy tenant_isolation on public.profile_permissions_override as restrictive for all
  using (organisation_id = current_org_id())
  with check (organisation_id = current_org_id());

create trigger trg_set_organisation before insert on public.profile_permissions_override
  for each row execute function public.set_organisation_id();

create or replace function public.has_permission(p_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select is_admin() or coalesce(
    (select granted from profile_permissions_override where user_id = auth.uid() and permission_key = p_key),
    exists (
      select 1 from profiles p join role_permissions rp on rp.role_key = p.role
      where p.id = auth.uid() and rp.permission_key = p_key
    )
  );
$$;

create or replace function public.my_permissions()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct perm), '{}') from (
    select rp.permission_key as perm from profiles p join role_permissions rp on rp.role_key = p.role
      where p.id = auth.uid()
        and rp.permission_key not in (
          select permission_key from profile_permissions_override where user_id = auth.uid() and granted = false
        )
    union
    select permission_key from profile_permissions_override where user_id = auth.uid() and granted = true
  ) x;
$$;

commit;
