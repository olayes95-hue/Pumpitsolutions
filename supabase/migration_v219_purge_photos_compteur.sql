-- ============================================================
--  MIGRATION v219 — Politique de conservation : purge des photos de compteur
--  (attachments.categorie='compteur') pour un mois clos sans aucun écart.
--
--  Si un mois (station, mois) clos depuis au moins 30 jours n'a déclenché
--  AUCUNE des 4 alertes qui s'appuient sur les relevés compteur/cuve
--  (ECART_STOCK, ECART_COMPTEUR, RELEVE_COMPTEUR_MANQUANT, DONNEES_INCOHERENTES),
--  les photos de ce mois ne servent plus de preuve à vérifier — purgées du
--  Storage. Même délai de sécurité que les bordereaux de versement
--  (migration_v218), choisi par cohérence avec l'utilisateur.
--
--  La ligne attachments n'est jamais supprimée — seule la photo Storage
--  disparaît ; photo_purgee_le garde la trace qu'elle a existé.
--
--  Limite connue, acceptée : meterHasPhoto() (Submit.jsx) vérifie l'existence
--  de la ligne attachments (catégorie + préfixe de note), pas photo_path — une
--  fois purgée, l'écran de saisie historique afficherait encore "Photo ✓" pour
--  un mois ancien et clos. Sans risque réel (Submit.jsx n'édite jamais un mois
--  aussi ancien, hors fenêtre de correction du gérant) — pas corrigé ici.
-- ============================================================

begin;

alter table public.attachments add column if not exists photo_purgee_le timestamptz;

commit;
