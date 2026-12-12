-- ============================================================
--  MIGRATION v218 — Politique de conservation : purge des photos de bordereaux
--  de versement une fois vérifiés, après un délai de sécurité.
--
--  deposits.verifie (coché depuis Rapprochement bancaire, BankRecon.jsx) peut
--  être annulé ("Dévérifier") si une erreur de rapprochement est découverte
--  plus tard — la suppression de la photo n'intervient donc qu'après un délai
--  de 30 jours après la vérification (décision prise avec l'utilisateur), pour
--  laisser le temps de corriger une vérification erronée avant de perdre la
--  preuve. La ligne reste en base (jamais supprimée) — seule la photo Storage
--  disparaît ; photo_purgee_le garde la trace que la photo a existé et a été
--  supprimée, pour que l'écran continue de montrer la ligne (plutôt que la
--  faire disparaître silencieusement comme si aucune photo n'avait jamais été
--  déposée).
-- ============================================================

begin;

alter table public.deposits add column if not exists photo_purgee_le timestamptz;

commit;
