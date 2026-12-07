-- ============================================================
--  MIGRATION v190 — Correctif de donnée : catégorie LOYER mal configurée.
--
--  La catégorie LOYER (expense_categories), créée par l'utilisateur pendant cette session,
--  avait été marquée non_cash=true (comme "Carburant / déplacement propriétaire" : aucun
--  paiement réel, pas de justificatif). Clarifié avec l'utilisateur : le loyer payé "avec les
--  bons" est une charge cash normale (déduite des bons encaissés, déjà pris en compte par la
--  déclaration quotidienne des bons du gérant) — pas une charge non-cash. Remis en cohérence
--  avec SBEE/SONEB/AUTRE : non_cash=false, pôle par défaut carburant (les bons sont
--  typiquement liés au carburant dans cette app).
-- ============================================================

begin;

update public.expense_categories set non_cash = false, defaut_pole = 'carburant' where key = 'LOYER';

commit;
