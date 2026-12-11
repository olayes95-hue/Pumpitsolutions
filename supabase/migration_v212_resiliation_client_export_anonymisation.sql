-- ============================================================
--  MIGRATION v212 — Dette technique, Lot 6 : résiliation client (export + anonymisation).
--
--  delete_organisation() (migration_v97) existe déjà pour une suppression dure —
--  intacte, non modifiée. Ce lot ajoute l'export complet (lecture seule) et une
--  anonymisation qui GARDE les lignes agrégées (historique financier/opérationnel)
--  et n'efface que ce qui identifie une personne réelle :
--    - profiles.full_name (seul champ identifiant sur cette table — ni téléphone
--      ni email n'y vivent ; les champs RH restent non-identifiants une fois le
--      nom effacé, donc conservés)
--    - clients.nom / clients.telephone
--    - connexions_log.email_tentative, uniquement pour les tentatives attribuables
--      à un profil de cette organisation (user_id connu) — les tentatives à email
--      inconnu/erroné ne sont pas attribuables de façon fiable, donc jamais touchées
--
--  auth.users.email ne peut être modifié qu'via l'API Admin Supabase (service_role),
--  jamais en SQL direct (voir migration_v131) : cette fonction renvoie la liste des
--  comptes à renommer, à traiter côté client via la nouvelle edge function
--  admin-anonymize-email. Les photos (11 tables à colonne photo_path/fiche_photo_path)
--  ne peuvent pas être supprimées en SQL (Storage) : leurs chemins sont renvoyés pour
--  suppression côté client, même limite documentée que delete_organisation().
-- ============================================================

begin;

-- Lecture seule : aucune écriture. Même scan dynamique (pg_attribute) que
-- delete_organisation() pour couvrir les 49 tables organisation_id sans les
-- énumérer à la main (et rester correct si une future migration en ajoute).
create or replace function public.export_organisation_donnees(p_org bigint)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_nom text; v_result jsonb := '{}'::jsonb; t record; v_rows jsonb; v_users jsonb;
begin
  if auth.uid() is not null and not public.is_platform_admin() then
    raise exception 'Réservé à l''administrateur de la plateforme.';
  end if;
  select nom into v_nom from organisations where id = p_org;
  if not found then raise exception 'Client inconnu.'; end if;

  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'organisation_id' and not a.attisdropped
    where n.nspname = 'public' and c.relkind = 'r'
    order by c.relname
  loop
    execute format('select coalesce(jsonb_agg(to_jsonb(r)), ''[]''::jsonb) from public.%I r where organisation_id = $1', t.relname)
      into v_rows using p_org;
    if jsonb_array_length(v_rows) > 0 then
      v_result := v_result || jsonb_build_object(t.relname, v_rows);
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email)), '[]'::jsonb) into v_users
    from auth.users u join public.profiles p on p.id = u.id
    where p.organisation_id = p_org;
  v_result := v_result || jsonb_build_object('auth_users', v_users, 'organisation_nom', v_nom);

  return v_result;
end;
$function$;

-- Anonymisation : modifie en place, ne supprime aucune ligne (les ~35 FK vers
-- profiles.id listées dans le schéma resteraient valides, mais mieux : elles n'ont
-- jamais besoin d'être cassées, puisqu'on ne supprime rien).
create or replace function public.anonymiser_organisation(p_org bigint, p_confirmation text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_nom text; v_profils int; v_clients int; v_connexions int;
  v_photos jsonb := '[]'::jsonb; v_auth_a_renommer jsonb; t record; v_chemins jsonb;
begin
  if auth.uid() is not null and not public.is_platform_admin() then
    raise exception 'Réservé à l''administrateur de la plateforme.';
  end if;
  select nom into v_nom from organisations where id = p_org;
  if not found then raise exception 'Client inconnu.'; end if;
  if p_confirmation is distinct from v_nom then
    raise exception 'Confirmation incorrecte : saisissez exactement le nom du client.';
  end if;
  if exists (select 1 from profiles where organisation_id = p_org and is_platform_admin) then
    raise exception 'Un administrateur de la plateforme travaille dans ce client : ouvrez d''abord un autre client.';
  end if;

  -- Chemins de photos (11 tables), à supprimer côté client (Storage, pas accessible en SQL).
  for t in
    select unnest(array[
      'attachments', 'assistance_messages', 'charges', 'client_remboursements',
      'compte_bancaire_mouvements', 'deposits', 'dettes_personnel_remboursements',
      'expenses', 'gaz_promo_receptions', 'order_receptions'
    ]) as relname
  loop
    execute format('select coalesce(jsonb_agg(photo_path), ''[]''::jsonb) from public.%I where organisation_id = $1 and photo_path is not null', t.relname)
      into v_chemins using p_org;
    v_photos := v_photos || v_chemins;
  end loop;
  execute 'select coalesce(jsonb_agg(fiche_photo_path), ''[]''::jsonb) from public.inspections where organisation_id = $1 and fiche_photo_path is not null'
    into v_chemins using p_org;
  v_photos := v_photos || v_chemins;

  select coalesce(jsonb_agg(jsonb_build_object('profile_id', u.id, 'email', u.email)), '[]'::jsonb) into v_auth_a_renommer
    from auth.users u join public.profiles p on p.id = u.id
    where p.organisation_id = p_org;

  update profiles set full_name = 'Compte anonymisé' where organisation_id = p_org;
  get diagnostics v_profils = row_count;

  update clients set nom = 'Client anonymisé', telephone = null where organisation_id = p_org;
  get diagnostics v_clients = row_count;

  update connexions_log set email_tentative = null
    where user_id in (select id from profiles where organisation_id = p_org);
  get diagnostics v_connexions = row_count;

  return jsonb_build_object(
    'organisation_nom', v_nom,
    'profils_anonymises', v_profils,
    'clients_anonymises', v_clients,
    'connexions_scrubbees', v_connexions,
    'photos_a_supprimer', v_photos,
    'comptes_auth_a_renommer', v_auth_a_renommer
  );
end;
$function$;

-- schema_migrations (migration_v211, Lot 4) peut ne pas encore être appliquée selon
-- l'ordre dans lequel l'utilisateur fusionne les PR de ce chantier — enregistrement
-- silencieusement ignoré si la table n'existe pas encore, plutôt que de faire
-- échouer toute cette migration pour un simple registre.
do $$
begin
  if to_regclass('public.schema_migrations') is not null then
    insert into public.schema_migrations (version, description) values
      ('v212', 'Résiliation client : export complet (lecture seule) + anonymisation en place (profiles.full_name, clients.nom/telephone, connexions_log.email_tentative) — dette technique Lot 6.')
      on conflict (version) do nothing;
  end if;
end $$;

commit;
