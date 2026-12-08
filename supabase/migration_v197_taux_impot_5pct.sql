-- ============================================================
--  MIGRATION v197 — Taux réel d'impôt sur les résultats : 5% (des commissions), pas 0,1%.
--
--  Signalé par l'utilisateur : la vraie règle du régime forfaitaire pour YTRYFA est 5% des
--  commissions, pas 0,1% — valeur par défaut jamais mise à jour depuis sa création
--  (migration_v179_multi_pays.sql). Le taux reste réglable par organisation (Clients.jsx),
--  cette migration corrige juste la valeur réelle actuellement en place.
-- ============================================================

begin;

update public.organisations set taux_impot_resultat = 0.05 where id = 1;

commit;
