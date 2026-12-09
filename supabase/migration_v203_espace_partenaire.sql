-- ============================================================
--  MIGRATION v203 — Lot 5 du chantier multi-pays : espace partenaire.
--
--  La navigation back-office existante (agentCan() filtre déjà NAV) donne à un
--  partenaire_admin l'accès à Supervision/Clients/Assistance/Guide sans rien construire
--  — ce lot comble ce qui manque réellement : deux trous de sécurité découverts dans des
--  RPC déjà appelées par l'écran Clients existant (invisibles jusqu'ici, aucun compte
--  partenaire n'existant pour les exercer), les paramètres de pays dans les limites, et
--  la gestion d'équipe partenaire.
-- ============================================================

begin;

-- 1. plateforme_admin reçoit les 2 nouvelles permissions (lui seul — cohérent avec le
--    tableau "Peut" du plan : commercial/support partenaires n'ont ni l'un ni l'autre).
update plateforme_roles
set permissions = permissions || array['parametres_pays','equipe_partenaire']
where key = 'partenaire_admin' and not ('parametres_pays' = any(permissions));

-- 2. create_organisation : ajoute apporte_par (manquait déjà avant ce lot, indépendant
--    du pays) et résout pays_code — un paramètre explicite si fourni (vérifié contre
--    agent_pays_visible), sinon le pays unique de l'appelant partenaire, sinon le
--    comportement actuel (premier pays actif = BJ aujourd'hui, zéro changement visible
--    pour les rôles existants qui n'envoient jamais ce paramètre).
-- create or replace ne suffit pas : la signature change (nouveau paramètre), donc
-- Postgres créerait une 2e fonction surchargée au lieu de remplacer l'ancienne.
drop function if exists public.create_organisation(text, text, boolean);

create or replace function public.create_organisation(p_nom text, p_formule text default 'pro'::text, p_essai boolean default false, p_pays_code text default null)
returns organisations
language plpgsql security definer set search_path to 'public'
as $function$
declare v_org public.organisations; v_jours int; v_modele bigint; v_pays_code text; v_role text;
begin
  if not public.agent_can('clients') then raise exception 'Permission « clients » requise.'; end if;
  if coalesce(trim(p_nom), '') = '' then raise exception 'Le nom du client est obligatoire.'; end if;
  if not exists (select 1 from formules where key = p_formule and actif) then raise exception 'Offre inconnue ou désactivée : %', p_formule; end if;

  if p_pays_code is not null then
    if not public.agent_pays_visible(p_pays_code) then raise exception 'Pays hors de votre portée : %', p_pays_code; end if;
    v_pays_code := p_pays_code;
  else
    select plateforme_role into v_role from profiles where id = auth.uid();
    if v_role like 'partenaire\_%' then
      select ap.pays_code into v_pays_code from agent_pays ap where ap.agent_id = auth.uid() limit 2;
      if (select count(*) from agent_pays where agent_id = auth.uid()) <> 1 then
        raise exception 'Précisez le pays : vous êtes rattaché à plusieurs pays (ou à aucun).';
      end if;
    else
      -- Pas de pays explicite, appelant non-partenaire : tant qu'un seul pays est actif,
      -- pas d'ambiguïté (BJ aujourd'hui) — comportement actuel inchangé. S'il y en a
      -- plusieurs, mieux vaut échouer que deviner lequel.
      if (select count(*) from pays where statut = 'actif') <> 1 then
        raise exception 'Précisez le pays du client : plusieurs pays actifs existent.';
      end if;
      select code into v_pays_code from pays where statut = 'actif';
    end if;
  end if;

  select essai_jours into v_jours from plateforme_reglages where id = 1;
  insert into organisations(nom, formule, essai_jusqu_au, apporte_par, pays_code)
  values (trim(p_nom), p_formule, case when p_essai and coalesce(v_jours, 0) > 0 then current_date + v_jours end, auth.uid(), v_pays_code)
  returning * into v_org;
  v_modele := coalesce(public.current_org_id(), (select min(organisation_id) from settings));
  insert into settings
  select (jsonb_populate_record(null::settings, to_jsonb(s) || jsonb_build_object('organisation_id', v_org.id))).*
  from settings s where s.organisation_id = v_modele;
  if not found then
    insert into settings(id, organisation_id) values (1, v_org.id);
  end if;
  return v_org;
end; $function$;

-- 3. assign_organisation / station_definir_offre : security definer, ne vérifiaient la
--    portée d'aucune organisation/station cible — ajoute agent_pays_visible, en plus du
--    agent_can('clients') déjà présent (inchangé pour les rôles existants, puisque
--    agent_pays_visible leur renvoie toujours vrai).
create or replace function public.assign_organisation(p_profile uuid, p_org bigint)
returns void
language plpgsql security definer set search_path to 'public'
as $function$
declare v_pays_code text;
begin
  if not public.agent_can('clients') then raise exception 'Permission « clients » requise.'; end if;
  select pays_code into v_pays_code from organisations where id = p_org;
  if v_pays_code is null and not exists (select 1 from organisations where id = p_org) then raise exception 'Organisation inconnue.'; end if;
  if not public.agent_pays_visible(v_pays_code) then raise exception 'Organisation hors de votre portée.'; end if;
  if exists (select 1 from profiles where id = p_profile and plateforme_role is not null) then
    raise exception 'Ce compte est un agent PumpIT.';
  end if;
  update profiles set organisation_id = p_org, station_id = null where id = p_profile;
  delete from profile_stations where profile_id = p_profile;
end; $function$;

create or replace function public.station_definir_offre(p_station bigint, p_formule text)
returns void
language plpgsql security definer set search_path to 'public'
as $function$
declare v_pays_code text;
begin
  if not public.agent_can('clients') then raise exception 'Permission « clients » requise.'; end if;
  if not exists (select 1 from formules where key = p_formule) then raise exception 'Offre inconnue : %', p_formule; end if;
  select o.pays_code into v_pays_code from stations s join organisations o on o.id = s.organisation_id where s.id = p_station;
  if not found then raise exception 'Station inconnue.'; end if;
  if not public.agent_pays_visible(v_pays_code) then raise exception 'Station hors de votre portée.'; end if;
  update stations set formule = p_formule where id = p_station;
end; $function$;

-- 4. Paramètres du pays dans les limites : 2 RPC dédiées (pas d'accès RLS brut sur les
--    tables, qui ont des colonnes qu'un partenaire ne doit jamais toucher — plancher,
--    taux_tva, essai_jours, partenaire_id, organisme_controle, prefixe_facture).

create or replace function public.partenaire_modifier_prix(
  p_pays_code text, p_formule text, p_prix_mensuel numeric,
  p_promo_mensuel numeric default null, p_promo_annuel numeric default null,
  p_promo_debut date default null, p_promo_fin date default null, p_promo_label text default null
) returns formules_prix_pays
language plpgsql security definer set search_path to 'public'
as $function$
declare v formules_prix_pays; v_plancher numeric;
begin
  if not (public.agent_can('parametres_pays') and public.agent_pays_visible(p_pays_code)) then
    raise exception 'Permission « paramètres du pays » requise pour %.', p_pays_code;
  end if;
  select plancher_mensuel into v_plancher from formules_prix_pays where formule = p_formule and pays_code = p_pays_code;
  if not found then raise exception 'Offre/pays inconnu.'; end if;
  if p_prix_mensuel < v_plancher then raise exception 'Le prix (%) ne peut pas être sous le plancher (%).', p_prix_mensuel, v_plancher; end if;
  update formules_prix_pays set
    prix_mensuel = p_prix_mensuel, promo_mensuel = p_promo_mensuel, promo_annuel = p_promo_annuel,
    promo_debut = p_promo_debut, promo_fin = p_promo_fin, promo_label = p_promo_label
  where formule = p_formule and pays_code = p_pays_code
  returning * into v;
  return v;
end; $function$;

create or replace function public.partenaire_modifier_pays(
  p_pays_code text, p_frais_mise_en_service numeric, p_support jsonb, p_paiement jsonb
) returns pays
language plpgsql security definer set search_path to 'public'
as $function$
declare v pays;
begin
  if not (public.agent_can('parametres_pays') and public.agent_pays_visible(p_pays_code)) then
    raise exception 'Permission « paramètres du pays » requise pour %.', p_pays_code;
  end if;
  update pays set frais_mise_en_service = p_frais_mise_en_service, support = p_support, paiement = p_paiement
  where code = p_pays_code
  returning * into v;
  if not found then raise exception 'Pays inconnu : %', p_pays_code; end if;
  return v;
end; $function$;

-- vitrine_contenu : contenu public du site, aucune colonne sensible — policy RLS simple,
-- comme les autres tables cloisonnées par pays au Lot 4.
alter policy p_vitrine_write on public.vitrine_contenu
  using (is_platform_admin() or (agent_can('parametres_pays') and agent_pays_visible(pays_code)))
  with check (is_platform_admin() or (agent_can('parametres_pays') and agent_pays_visible(pays_code)));

-- 5. Équipe partenaire : fonction dédiée (décision prise au Lot 4 : pas d'extension de
--    bo_agents/bo_commerciaux/bo_performance_commerciale) + branche partenaire dans
--    agent_definir (une seule fonction de création de compte, pas un second chemin —
--    cf. règle 10 du plan : faille d'escalade déjà trouvée une fois sur ce chemin).

create or replace function public.bo_agents_partenaire()
returns table(id uuid, full_name text, email text, plateforme_role text, pays_codes text[])
language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if not public.agent_can('equipe_partenaire') then raise exception 'Permission « équipe partenaire » requise.'; end if;
  return query
  select p.id, p.full_name, u.email::text, p.plateforme_role,
    (select array_agg(ap.pays_code order by ap.pays_code) from agent_pays ap where ap.agent_id = p.id)
  from profiles p join auth.users u on u.id = p.id
  where p.plateforme_role like 'partenaire\_%'
    and p.id <> auth.uid()
    and exists (
      select 1 from agent_pays mine join agent_pays leur on leur.pays_code = mine.pays_code
      where mine.agent_id = auth.uid() and leur.agent_id = p.id
    )
  order by p.full_name;
end; $function$;

drop function if exists public.agent_definir(text, text);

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

  -- p_role peut être null (retrait de rôle) — pas seulement les 2 rôles autorisés, donc
  -- vérifié séparément de la restriction sur la CIBLE ci-dessous (sinon "not in (...)"
  -- avec null ne lève jamais, et un partenaire pourrait désactiver n'importe quel agent
  -- PumpIT en passant p_role=null).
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
    -- Ne peut agir que sur un compte déjà partenaire (ou sans rôle encore) — jamais sur
    -- un agent PumpIT existant (super_admin/admin/commercial/support/comptable), ni sur
    -- un autre partenaire_admin.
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
         approved = case when p_role is not null then true else approved end
  where id = v_id;
  alter table public.profiles enable trigger user;

  if p_pays_codes is not null then
    delete from agent_pays where agent_id = v_id;
    insert into agent_pays (agent_id, pays_code) select v_id, unnest(p_pays_codes) on conflict do nothing;
  end if;
end; $function$;

commit;
