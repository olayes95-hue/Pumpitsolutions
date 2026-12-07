-- ============================================================
--  MIGRATION v185 — Lot 2 (docs/PLAN_DETTE_TECHNIQUE.md) : policy RESTRICTIVE
--  tenant_isolation manquante sur factures, assistance_demandes, assistance_messages.
--
--  Trouvé par l'audit Phase 0 (docs/AUDIT_DETTE_TECHNIQUE.md §2.4) : ces 3 tables portent
--  organisation_id mais, contrairement au reste du projet, l'isolation par organisation est
--  intégrée À L'INTÉRIEUR de leur policy PERMISSIVE plutôt qu'imposée par une policy
--  RESTRICTIVE séparée. Pas exploitable aujourd'hui (vérifié), mais ça retire le filet de
--  sécurité structurel qui empêcherait automatiquement une future policy permissive ajoutée
--  par erreur (sans clause d'organisation) d'exposer ces 3 tables sensibles (facturation,
--  support client) entre clients.
--
--  Chaque policy RESTRICTIVE ci-dessous reproduit EXACTEMENT les mêmes exceptions
--  cross-tenant déjà légitimes dans la policy permissive actuelle de la table (vérifié
--  avant d'écrire cette migration, pg_policy en main) — zéro changement de comportement
--  pour un agent back-office déjà autorisé à voir plusieurs organisations :
--   - factures : is_platform_admin() (lecture), agent_can('facturation') (lecture ET
--     écriture — p_factures_write n'a aujourd'hui aucune restriction d'organisation).
--   - assistance_demandes : agent_can('assistance').
--   - assistance_messages : is_platform_admin() (seule exception déjà présente dans
--     p_assistance_messages_sel ; aucune policy d'écriture directe n'existe sur cette
--     table aujourd'hui — les écritures passent par une fonction SECURITY DEFINER qui
--     contourne RLS, donc "for all" ici n'a d'effet réel que sur la lecture).
--
--  Testé sur staging avant la production : un agent `support`/`comptable`/`admin` garde
--  exactement le même accès qu'avant (règle 4 du plan) ; un client A ne peut toujours pas
--  lire/écrire une ligne de l'organisation B (déjà vrai avant, vérifié toujours vrai après).
-- ============================================================

begin;

-- Idempotent (convention du projet) : CREATE POLICY n'a pas d'équivalent "IF NOT EXISTS"
-- en SQL standard Postgres, on simule avec DROP POLICY IF EXISTS avant chaque création.
drop policy if exists tenant_isolation on public.factures;
drop policy if exists tenant_isolation on public.assistance_demandes;
drop policy if exists tenant_isolation on public.assistance_messages;

create policy tenant_isolation on public.factures as restrictive for all
  using (organisation_id = current_org_id() or is_platform_admin() or agent_can('facturation'))
  with check (organisation_id = current_org_id() or is_platform_admin() or agent_can('facturation'));

create policy tenant_isolation on public.assistance_demandes as restrictive for all
  using (organisation_id = current_org_id() or agent_can('assistance'))
  with check (organisation_id = current_org_id() or agent_can('assistance'));

create policy tenant_isolation on public.assistance_messages as restrictive for all
  using (organisation_id = current_org_id() or is_platform_admin())
  with check (organisation_id = current_org_id() or is_platform_admin());

commit;
