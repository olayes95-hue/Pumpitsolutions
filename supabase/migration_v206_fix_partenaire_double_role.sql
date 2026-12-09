-- ============================================================
--  MIGRATION v206 — correctif de sécurité : un partenaire_* ne doit jamais garder un
--  rattachement tenant (organisation_id/station_id).
--
--  agent_definir() ne nettoie jamais organisation_id/station_id — comportement voulu
--  pour permettre un "double rôle" (ex. un commercial PumpIT qui est aussi gérant d'un
--  client). Pour un partenaire_*, c'est dangereux : my_organisation_id() rend alors son
--  ancienne organisation visible via la branche "id = my_organisation_id()" de
--  p_org_sel, qui ne passe JAMAIS par agent_pays_visible — un contournement complet du
--  cloisonnement par pays. Trouvé en vérifiant le compte partenaire_admin réel créé via
--  "Rattacher un compte existant" (il était déjà gérant d'un client au Bénin, rattaché
--  ensuite au Niger : il voyait les deux).
--
--  admin-create-agent (chemin "nouveau compte") n'est pas concernée : elle nettoie déjà
--  organisation_id/station_id dans tous les cas.
-- ============================================================

begin;

-- Rattrapage pour tout compte partenaire déjà affecté.
update profiles set organisation_id = null, station_id = null
where plateforme_role like 'partenaire\_%' and (organisation_id is not null or station_id is not null);

create or replace function public.agent_definir(p_email text, p_role text, p_pays_codes text[] default null)
returns void
language plpgsql security definer set search_path to 'public'
as $function$
declare v_id uuid; v_ancien text; v_equipe_partenaire boolean; v_mes_pays text[];
begin
  v_equipe_partenaire := not public.agent_can('agents') and public.agent_can('equipe_partenaire');
  if not (public.agent_can('agents') or v_equipe_partenaire) then raise exception 'Permission « équipe » requise.'; end if;
  if p_role is not null and not exists (select 1 from plateforme_roles where key = p_role) then
    raise exception 'Rôle inconnu : %', p_role;
  end if;

  if v_equipe_partenaire and p_role is not null and p_role not in ('partenaire_commercial', 'partenaire_support') then
    raise exception 'Vous ne pouvez créer que des comptes commercial/support partenaires.';
  end if;

  select u.id into v_id from auth.users u where lower(u.email) = lower(trim(p_email));
  if v_id is null then
    raise exception 'Aucun compte avec cet e-mail. La personne doit d''abord créer son compte sur l''écran de connexion.';
  end if;
  if v_id = auth.uid() then raise exception 'Vous ne pouvez pas modifier votre propre rôle.'; end if;
  select plateforme_role into v_ancien from profiles where id = v_id;

  if v_equipe_partenaire then
    if v_ancien is not null and v_ancien not in ('partenaire_commercial', 'partenaire_support') then
      raise exception 'Vous ne pouvez agir que sur vos propres agents partenaires.';
    end if;
    if p_role is not null then
      select array_agg(pays_code) into v_mes_pays from agent_pays where agent_id = auth.uid();
      if p_pays_codes is null or array_length(p_pays_codes, 1) is null or not (p_pays_codes <@ coalesce(v_mes_pays, array[]::text[])) then
        raise exception 'Vous ne pouvez rattacher un agent qu''à vos propres pays.';
      end if;
    end if;
  end if;

  if v_ancien = 'super_admin' and p_role is distinct from 'super_admin'
     and (select count(*) from profiles where plateforme_role = 'super_admin') <= 1 then
    raise exception 'Il doit rester au moins un super administrateur.';
  end if;
  alter table public.profiles disable trigger user;
  update profiles set plateforme_role = p_role, is_platform_admin = (p_role is not distinct from 'super_admin'),
         approved = case when p_role is not null then true else approved end,
         -- Un partenaire_* ne garde jamais de rattachement tenant (voir commentaire en
         -- tête de fichier) — inchangé pour tout autre rôle (double rôle toujours permis).
         organisation_id = case when p_role like 'partenaire\_%' then null else organisation_id end,
         station_id = case when p_role like 'partenaire\_%' then null else station_id end
  where id = v_id;
  alter table public.profiles enable trigger user;
  if p_role like 'partenaire\_%' then delete from profile_stations where profile_id = v_id; end if;

  if p_pays_codes is not null then
    delete from agent_pays where agent_id = v_id;
    insert into agent_pays (agent_id, pays_code) select v_id, unnest(p_pays_codes) on conflict do nothing;
  end if;
end; $function$;

commit;
