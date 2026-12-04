-- ============================================================
--  MIGRATION v175 — Visibilité sur un rattachement tenant existant.
--
--  Signalement utilisateur : un agent créé via "Créer un nouvel agent"
--  s'est retrouvé rattaché au client dont il était déjà gérant, sans
--  que l'admin le voie (agent_definir ne touche jamais à
--  l'organisation/au rôle tenant d'un compte déjà existant — voulu
--  pour un vrai double rôle, mais silencieux). Cette fonction permet
--  à admin-create-agent de vérifier AVANT d'agir si l'e-mail saisi a
--  déjà un rattachement, pour le signaler clairement côté admin.
--
--  SECURITY DEFINER, service_role uniquement (relie auth.users).
--
--  À exécuter dans Supabase > SQL Editor > Run (après v174).
-- ============================================================

begin;

create or replace function public.profil_tenant_par_email(p_email text)
returns table(organisation_id bigint, organisation_nom text, role text)
language sql security definer set search_path = public as $$
  select p.organisation_id, o.nom, p.role
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.organisations o on o.id = p.organisation_id
  where lower(u.email) = lower(trim(p_email));
$$;
revoke all on function public.profil_tenant_par_email(text) from public, anon, authenticated;
grant execute on function public.profil_tenant_par_email(text) to service_role;

commit;
