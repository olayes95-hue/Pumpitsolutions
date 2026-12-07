-- ============================================================
--  Lot 1 (docs/PLAN_DETTE_TECHNIQUE.md) — restrictions par rôle.
--
--  Trois scénarios nommés par le plan : le pompiste n'écrit jamais de champ financier, le
--  gérant ne corrige pas une journée hors de la fenêtre autorisée (sauf admin), le commercial
--  ne voit que son portefeuille (agent_scope_visible). Méthode de référence : transaction +
--  JWT simulé + ROLLBACK. À exécuter sur STAGING uniquement.
-- ============================================================

\set ON_ERROR_STOP on

begin;

-- --- 1. Verrou du passé du gérant (jours_correction_gerant) -----------------------------
-- enregistrer_saisie_jour() refuse p_report_date hors de current_date - jours_correction_gerant()
-- pour un non-admin (vu dans son corps SQL, migration_v183 et antérieures). Vérifié ici avec
-- le gérant de test (station 1) et une date largement hors fenêtre.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '77777777-7777-7777-7777-777777777777', 'role', 'authenticated')::text, true);

do $$
declare echoue boolean := false;
begin
  begin
    perform enregistrer_saisie_jour(1::bigint, '2020-01-01'::date, 'soir', jsonb_build_object('ess_litres', 1), false);
  exception when others then
    echoue := true;
  end;
  assert echoue, 'RÉGRESSION : le gérant a pu enregistrer une journée du 2020-01-01, largement hors de la fenêtre de correction autorisée';
end $$;
reset role;

-- --- 2. Portefeuille du commercial (agent_scope_visible) --------------------------------
-- Fixture : un agent commercial de test, auquel aucune organisation n'est rattachée
-- (apporte_par). bo_supervision() doit alors lui renvoyer un ensemble VIDE (aucune
-- organisation visible), jamais une fuite vers les organisations d'un autre commercial.
alter table profiles disable trigger trg_prevent_approval_self_grant;
insert into auth.users (id, email) values ('99999999-9999-9999-9999-999999999999', 'test-commercial-sans-portefeuille@example.com')
  on conflict do nothing;
insert into profiles (id, organisation_id, role, approved, plateforme_role)
  values ('99999999-9999-9999-9999-999999999999', null, 'pompiste', true, 'commercial')
  on conflict (id) do update set plateforme_role = 'commercial', approved = true, organisation_id = null;
alter table profiles enable trigger trg_prevent_approval_self_grant;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '99999999-9999-9999-9999-999999999999', 'role', 'authenticated')::text, true);

do $$
begin
  assert (select count(*) from bo_supervision()) = 0,
    'RÉGRESSION : un commercial sans portefeuille (apporte_par) voit au moins une organisation via bo_supervision()';
end $$;
reset role;

-- --- 3. Champ financier hors de portée d'un pompiste -------------------------------------
-- Les permissions réelles d'un pompiste (role='pompiste') n'incluent jamais la validation de
-- commande ni la vue finance — vérifié contre les permissions par défaut du rôle 'pompiste'
-- (table roles/role_permissions), pas contre une supposition du code.
do $$
declare perms text[];
begin
  -- roles/role_permissions sont des tables globales (le rôle système 'pompiste', is_system=true,
  -- n'a pas de colonne organisation_id — vérifié avant de corriger ce test).
  select array_agg(rp.permission_key) into perms
  from role_permissions rp
  where rp.role_key = 'pompiste';
  assert not ('validate_orders' = any(coalesce(perms, array[]::text[]))),
    format('RÉGRESSION : le rôle pompiste a désormais la permission validate_orders — perms=%s', perms);
  assert not ('view_finance' = any(coalesce(perms, array[]::text[]))),
    format('RÉGRESSION : le rôle pompiste a désormais la permission view_finance — perms=%s', perms);
end $$;

rollback;
select 'roles_permissions.sql : tous les blocs assert ont passé (aucune exception levée)' as resultat;
