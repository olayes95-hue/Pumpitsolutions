-- ============================================================
--  Lot 1 (docs/PLAN_DETTE_TECHNIQUE.md) — isolation entre organisations.
--
--  Un client A ne doit jamais lire ni écrire les données d'un client B, quelle que soit la
--  table. Méthode de référence du projet (docs/PLAN_DE_TESTS.md) : transaction isolée,
--  `set local role authenticated` + JWT simulé par `set_config`, ROLLBACK systématique.
--
--  Jeu de fixtures : deux organisations distinctes sur STAGING, chacune avec un gérant.
--  Organisation 1 (déjà existante sur staging) + organisation de test 999999 créée et
--  détruite DANS la même transaction (jamais persistée). À exécuter sur STAGING uniquement.
-- ============================================================

\set ON_ERROR_STOP on

begin;

-- Fixture : une 2e organisation + un gérant qui lui est propre, visible seulement dans
-- cette transaction (rollback en fin de script).
alter table profiles disable trigger trg_prevent_approval_self_grant;
alter table profiles disable trigger trg_prevent_org_change;
alter table profiles disable trigger trg_prevent_role_change;

insert into organisations (id, nom, pays) overriding system value values (999999, 'Organisation test B (isolation)', 'Bénin')
  on conflict (id) do nothing;
insert into stations (id, organisation_id, nom) overriding system value values (999999, 999999, 'Station test B')
  on conflict (id) do nothing;
insert into auth.users (id, email) values ('88888888-8888-8888-8888-888888888888', 'test-gerant-orgB@example.com')
  on conflict do nothing;
insert into profiles (id, organisation_id, station_id, role, approved, plateforme_role)
  values ('88888888-8888-8888-8888-888888888888', 999999, 999999, 'gerant', true, null)
  on conflict (id) do update set organisation_id = 999999, station_id = 999999, role = 'gerant', approved = true, plateforme_role = null;

-- Une dépense réelle appartenant à l'organisation B.
insert into expenses (report_date, station_id, categorie, montant, motif, justificatif, created_by)
  values (current_date, 999999, 'AUTRE', 12345, 'fixture isolation', true, '88888888-8888-8888-8888-888888888888');

-- Une facture et une demande d'assistance de l'organisation B (migration_v185, Lot 2 :
-- policy RESTRICTIVE tenant_isolation ajoutée sur ces deux tables + assistance_messages).
insert into factures (numero, organisation_id, periode_debut, periode_fin, formule, designation, quantite, prix_unitaire, montant_ht, montant_ttc, statut)
  values ('TEST-ISOL-B', 999999, current_date, current_date, 'essentiel', 'fixture isolation', 1, 1, 1, 1, 'emise')
  on conflict (numero) do nothing;
insert into assistance_demandes (organisation_id, created_by, sujet, statut)
  values (999999, '88888888-8888-8888-8888-888888888888', 'fixture isolation', 'ouverte');

alter table profiles enable trigger trg_prevent_approval_self_grant;
alter table profiles enable trigger trg_prevent_org_change;
alter table profiles enable trigger trg_prevent_role_change;

-- --- Le gérant de l'organisation 1 (test établi, voir migration_v183) ne doit RIEN voir ----
-- --- ni pouvoir écrire sur l'organisation B --------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '77777777-7777-7777-7777-777777777777', 'role', 'authenticated')::text, true);

do $$
begin
  assert (select count(*) from organisations where id = 999999) = 0,
    'FUITE : le gérant de l''organisation 1 voit l''organisation 999999 (B)';
  assert (select count(*) from stations where id = 999999) = 0,
    'FUITE : le gérant de l''organisation 1 voit la station 999999 (B)';
  assert (select count(*) from expenses where station_id = 999999) = 0,
    'FUITE : le gérant de l''organisation 1 voit une dépense de la station 999999 (B)';
  assert (select count(*) from factures where organisation_id = 999999) = 0,
    'FUITE : le gérant de l''organisation 1 voit une facture de l''organisation 999999 (B) — migration_v185';
  assert (select count(*) from assistance_demandes where organisation_id = 999999) = 0,
    'FUITE : le gérant de l''organisation 1 voit une demande d''assistance de l''organisation 999999 (B) — migration_v185';
end $$;

-- Écriture : une tentative d'insérer une dépense sur la station de l'organisation B doit
-- échouer (RLS), jamais réussir silencieusement avec les mauvaises données.
do $$
declare inseree boolean := false;
begin
  -- Isolé dans son propre bloc : si l'INSERT réussit (ce qui serait la fuite), on le note
  -- sans lever d'exception ici, pour que l'`assert` final — hors de tout `exception when` —
  -- soit celui qui fait réellement échouer ce script si la fuite se produit.
  begin
    insert into expenses (report_date, station_id, categorie, montant, motif, justificatif, created_by)
      values (current_date, 999999, 'AUTRE', 1, 'tentative malicieuse', true, '77777777-7777-7777-7777-777777777777');
    inseree := true;
  exception when others then
    inseree := false;  -- attendu : la policy RLS a rejeté l'insertion
  end;
  assert not inseree,
    'FUITE CRITIQUE : le gérant de l''organisation 1 a pu écrire une dépense sur la station 999999 (B)';
end $$;

reset role;

-- --- Non-régression (règle 4) : un agent super_admin voit toujours tout, malgré la ------
-- --- nouvelle policy RESTRICTIVE de la migration_v185 -----------------------------------
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '66666666-6666-6666-6666-666666666666', 'role', 'authenticated')::text, true);
do $$
begin
  assert (select count(*) from factures where organisation_id = 999999) = 1,
    'RÉGRESSION migration_v185 : le super_admin ne voit plus la facture de l''organisation 999999 (B)';
  assert (select count(*) from assistance_demandes where organisation_id = 999999) = 1,
    'RÉGRESSION migration_v185 : le super_admin ne voit plus la demande d''assistance de l''organisation 999999 (B)';
end $$;
reset role;

rollback;
select 'isolation_multitenant.sql : tous les blocs assert ont passé (aucune exception levée)' as resultat;
