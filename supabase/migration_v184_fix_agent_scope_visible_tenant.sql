-- ============================================================
--  MIGRATION v184 — CORRECTIF DE SÉCURITÉ CRITIQUE : fuite cross-tenant sur organisations.
--
--  Découvert en préparant le Lot 1 de docs/PLAN_DETTE_TECHNIQUE.md (test automatisé
--  supabase/tests/isolation_multitenant.sql), vérifié sur staging avant d'écrire ce
--  correctif, pas une supposition théorique.
--
--  La policy RLS p_org_sel sur organisations est :
--    (id = my_organisation_id()) OR agent_scope_visible(apporte_par)
--
--  agent_scope_visible() a été conçue pour un appelant du BACK-OFFICE PumpIT (elle a une
--  branche « l'appelant n'est pas un commercial → il voit tout », pensée pour support/
--  comptable/admin/super_admin). Problème : cette même fonction est utilisée directement
--  dans une policy que N'IMPORTE QUEL UTILISATEUR CÔTÉ CLIENT interroge (gérant, pompiste,
--  vendeuse, directeur). Pour ces comptes, profiles.plateforme_role vaut NULL — et
--  `NULL IS DISTINCT FROM 'commercial'` vaut VRAI en SQL. La branche « voit tout » s'activait
--  donc pour TOUT utilisateur tenant, sans exception : n'importe quel gérant pouvait lire la
--  ligne organisations de n'importe quel autre client (nom, formule, abonnement, essai,
--  pays, devise, code_invitation, apporte_par).
--
--  Correctif : ajouter une garde explicite en tête de fonction — un appelant SANS
--  plateforme_role (donc pas un agent du back-office au sens de cette fonction) ne passe
--  JAMAIS la branche « voit tout », quelle que soit la suite. Pour organisations, sa
--  visibilité retombe alors uniquement sur `id = my_organisation_id()` (son propre
--  tenant), ce qui est le comportement correct.
--
--  Zéro changement de comportement pour les appelants légitimes (vérifié avant d'écrire
--  cette migration) : les 4 fonctions qui appellent agent_scope_visible() directement
--  (bo_stations, bo_activite, bo_supervision, bo_resultat_organisations) exigent toutes
--  déjà un agent_can(...) réussi avant d'atteindre cet appel — leur appelant a donc
--  TOUJOURS un plateforme_role non nul à ce stade, la nouvelle garde ne change rien pour
--  eux. p_org_write (écriture sur organisations) exige déjà agent_can('clients'), déjà
--  faux pour un tenant — doublement protégé maintenant, sans changement observable.
--
--  Testé sur staging (supabase/tests/isolation_multitenant.sql) avant d'être proposé ici :
--  le scénario qui échouait (gérant de l'organisation 1 lisant l'organisation de test B)
--  passe après ce correctif — voir le compte rendu de session.
--
--  À appliquer en PRODUCTION DÈS QUE POSSIBLE (faille active, pas une amélioration de
--  confort) — exécuter dans Supabase > SQL Editor > Run.
-- ============================================================

begin;

create or replace function public.agent_scope_visible(p_apporte_par uuid)
returns boolean
language sql stable security definer set search_path to 'public' as $$
  select
    case
      when (select p.plateforme_role from public.profiles p where p.id = auth.uid()) is null then false
      when public.agent_can('agents') then true
      when (select p.plateforme_role from public.profiles p where p.id = auth.uid()) is distinct from 'commercial' then true
      else p_apporte_par = auth.uid()
    end
$$;

commit;
