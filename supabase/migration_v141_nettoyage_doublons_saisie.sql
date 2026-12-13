-- ============================================================
--  MIGRATION v141 — Nettoyage des doublons créés par le bug corrigé en
--  v140 (enregistrer_saisie_jour non security definer : le DELETE
--  échouait silencieusement pour un non-admin, l'INSERT s'empilait par-
--  dessus à chaque "Envoyer" d'une journée déjà saisie).
--
--  Script de DONNÉES, pas de schéma — identifié, vérifié ligne par ligne
--  avant exécution (voir conversation : état des lieux du 2026-10-19).
--
--  Règle de nettoyage : pour chaque "identité métier" dupliquée (même
--  station + date + catégorie/pôle + montant[+ motif]), on garde la
--  ligne la PLUS RÉCENTE (id le plus grand) — car un re-saisie ultérieure
--  contient parfois une correction (ex. expenses.id 183→215 : le pôle
--  "lubrifiant" a été ajouté à la 2ᵉ sauvegarde ; id 222→228 : la photo
--  justificative a été ajoutée à la 4ᵉ) — jamais la plus ancienne.
--
--  Portée : expenses, deposits, et les mouvements de coût de revient
--  supérette (stock_movements, source='vente', categorie='superette')
--  — les trois tables vidées par delete-puis-insert dans
--  enregistrer_saisie_jour(). deliveries n'avait aucun doublon détecté.
--
--  Vérifié avant exécution (lecture seule) : aucune ligne supprimée
--  n'est référencée par bank_lines.matched_deposit_id (seule clé
--  étrangère pointant vers l'une de ces 3 tables).
--
--  Pas de compte figé en assertion : la station continue d'être utilisée
--  pendant la préparation de ce script (le fix v140 étant déjà actif,
--  certains doublons se résorbent déjà seuls à la prochaine resaisie) —
--  le nombre réel de lignes supprimées est simplement rapporté, pas
--  comparé à un chiffre gelé au moment de l'audit.
-- ============================================================

begin;

do $$
declare v_count int;
begin
  -- ---------- expenses ----------
  with doublons as (
    select id, row_number() over (
      partition by station_id, report_date, categorie, montant, motif
      order by id desc
    ) as rn
    from public.expenses
  )
  delete from public.expenses e using doublons d where e.id = d.id and d.rn > 1;
  get diagnostics v_count = row_count;
  raise notice 'expenses : % doublons supprimés', v_count;

  -- ---------- deposits ----------
  with doublons as (
    select id, row_number() over (
      partition by station_id, report_date, pole, montant, periode_debut, periode_fin
      order by id desc
    ) as rn
    from public.deposits
  )
  delete from public.deposits d2 using doublons d where d2.id = d.id and d.rn > 1;
  get diagnostics v_count = row_count;
  raise notice 'deposits : % doublons supprimés', v_count;

  -- ---------- stock_movements (coût de revient supérette) ----------
  with doublons as (
    select id, row_number() over (
      partition by station_id, date_mouvement, categorie, valeur
      order by id desc
    ) as rn
    from public.stock_movements
    where source = 'vente' and categorie = 'superette'
  )
  delete from public.stock_movements sm using doublons d where sm.id = d.id and d.rn > 1;
  get diagnostics v_count = row_count;
  raise notice 'stock_movements : % doublons supprimés', v_count;
end $$;

commit;
