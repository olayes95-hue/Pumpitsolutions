-- ============================================================
--  MIGRATION v213 — Correctif structurel suite à un incident réel : un décalage
--  entre la validation d'une commande (bons+chèque) et son lancement effectif a
--  laissé le solde de bons déclaré chuter plusieurs jours sans qu'aucune alerte
--  ne le signale.
--
--  Root cause 1 : une alerte « bons inexpliqués » (BONS_INEXPLIQUES) a existé
--  (migration v19), a disparu SILENCIEUSEMENT de v_alerts dans une réécriture
--  sans rapport (migration v27) — jamais remarqué, le front (tones.js,
--  formules.js) continue de la traiter comme active. Les vues sous-jacentes
--  (v_bons_baisses, v_bons_hausses) existent toujours, intactes, toujours
--  valides contre le schéma actuel. Restaurée ici verbatim (même texte, même
--  seuil 100 000 F) — confirmé par requête directe sur les données réelles de
--  production que l'incident aurait été détecté par cette alerte.
--
--  Root cause 2 : l'écart entre « bon+espèces déclarés » et « litres×prix »
--  n'est qu'un indice visuel React (Submit.jsx), jamais écrit, jamais remonté.
--  Nouvelle branche ECART_PAIEMENT_CARBURANT, groupée essence+gasoil (comme la
--  commission, Lot 3 dette technique) pour ne pas reproduire le bruit déjà
--  documenté (un écart par carburant séparé est une incohérence de saisie
--  connue, pas une fraude). Seuil 300 000 F, calibré sur l'historique réel des
--  deux stations de production pour rester rare et significatif.
--
--  v_alerts recréée avec WITH (security_invoker=on) explicitement — leçon du
--  Lot 4 (dette technique) : pg_get_viewdef ne restitue pas les options de
--  stockage, les oublier les supprime silencieusement (déjà arrivé une fois
--  cette semaine sur cette même vue).
-- ============================================================

begin;

create or replace view public.v_alerts with (security_invoker=on) as
 SELECT x.station_id,
    x.report_date,
    'VERSEMENT_INCOMPLET'::text AS type,
    'haute'::text AS gravite,
    string_agg(x.detail, ' · '::text ORDER BY x.ord, x.pole_label) AS detail
   FROM ( SELECT v_verse_recon.station_id,
            v_verse_recon.periode_fin AS report_date,
            1 AS ord,
                CASE v_verse_recon.pole_groupe
                    WHEN 'carburant'::text THEN 'Carburant'::text
                    WHEN 'gaz_lub'::text THEN 'Gaz+Lub'::text
                    WHEN 'superette'::text THEN 'Supérette'::text
                    ELSE v_verse_recon.pole_groupe
                END AS pole_label,
            (
                CASE v_verse_recon.pole_groupe
                    WHEN 'carburant'::text THEN 'Carburant'::text
                    WHEN 'gaz_lub'::text THEN 'Gaz+Lub'::text
                    WHEN 'superette'::text THEN 'Supérette'::text
                    ELSE v_verse_recon.pole_groupe
                END ||
                CASE
                    WHEN (v_verse_recon.pole_groupe = 'carburant'::text) THEN ((((((((' : (espèce '::text || round(v_verse_recon.recette_periode)) || ' − dépenses '::text) || round(v_verse_recon.depense_periode)) || ') ≠ versé '::text) || round(v_verse_recon.verse)) || ' → écart '::text) || round(v_verse_recon.ecart)) || ' F'::text)
                    ELSE ((((((' : recette '::text || round(v_verse_recon.recette_periode)) || ' ≠ versé '::text) || round(v_verse_recon.verse)) || ' → écart '::text) || round(v_verse_recon.ecart)) || ' F'::text)
                END) AS detail
           FROM v_verse_recon
          WHERE (v_verse_recon.ecart > (1000)::numeric)
        UNION ALL
         SELECT r.station_id,
            r.report_date,
            2 AS ord,
                CASE r.pole_groupe
                    WHEN 'carburant'::text THEN 'Carburant'::text
                    WHEN 'gaz_lub'::text THEN 'Gaz+Lub'::text
                    WHEN 'superette'::text THEN 'Supérette'::text
                    ELSE r.pole_groupe
                END AS pole_label,
            (((
                CASE r.pole_groupe
                    WHEN 'carburant'::text THEN 'Carburant'::text
                    WHEN 'gaz_lub'::text THEN 'Gaz+Lub'::text
                    WHEN 'superette'::text THEN 'Supérette'::text
                    ELSE r.pole_groupe
                END || ' : recette '::text) || round(r.espece)) || ' F non versée (aucune période ne la couvre, > 3 j)'::text) AS detail
           FROM v_recette_groupe_jour r
          WHERE ((r.espece > (1000)::numeric) AND (r.report_date < (CURRENT_DATE - 3)) AND (NOT (EXISTS ( SELECT 1
                   FROM v_verse_groupe g
                  WHERE ((g.station_id = r.station_id) AND (g.pole_groupe = r.pole_groupe) AND ((r.report_date >= g.periode_debut) AND (r.report_date <= g.periode_fin)))))))) x
  GROUP BY x.station_id, x.report_date
UNION ALL
 SELECT e.station_id,
    e.report_date,
    'DEPENSE_NON_JUSTIFIEE'::text AS type,
    'moyenne'::text AS gravite,
    (((('Dépense '::text || e.categorie) || ' '::text) || round(e.montant)) || ' F sans justificatif/motif'::text) AS detail
   FROM expenses e
  WHERE ((e.justificatif = false) OR (e.motif IS NULL) OR (e.motif = ''::text))
UNION ALL
 SELECT v_stock_recon.station_id,
    v_stock_recon.report_date,
    'ECART_COMPTEUR'::text AS type,
    'moyenne'::text AS gravite,
    (((('Essence: compteurs '::text || round(v_stock_recon.ess_mouvement)) || ' L vs déclaré '::text) || round(v_stock_recon.ess_litres)) || ' L'::text) AS detail
   FROM v_stock_recon
  WHERE ((v_stock_recon.ess_mouvement IS NOT NULL) AND (v_stock_recon.ess_litres IS NOT NULL) AND (abs((v_stock_recon.ess_mouvement - v_stock_recon.ess_litres)) > (100)::numeric))
UNION ALL
 SELECT v_stock_recon.station_id,
    v_stock_recon.report_date,
    'ECART_COMPTEUR'::text AS type,
    'moyenne'::text AS gravite,
    (((('Gasoil: compteurs '::text || round(v_stock_recon.gas_mouvement)) || ' L vs déclaré '::text) || round(v_stock_recon.gas_litres)) || ' L'::text) AS detail
   FROM v_stock_recon
  WHERE ((v_stock_recon.gas_mouvement IS NOT NULL) AND (v_stock_recon.gas_litres IS NOT NULL) AND (abs((v_stock_recon.gas_mouvement - v_stock_recon.gas_litres)) > (100)::numeric))
UNION ALL
 SELECT v_stock_recon.station_id,
    v_stock_recon.report_date,
    'RELEVE_COMPTEUR_MANQUANT'::text AS type,
    'moyenne'::text AS gravite,
    (((('Relevé compteur essence du '::text || to_char((v_stock_recon.report_date)::timestamp with time zone, 'DD/MM'::text)) || ' non mis à jour (index identique à la veille) — impossible de vérifier les '::text) || round(v_stock_recon.ess_litres)) || ' L déclarés'::text) AS detail
   FROM v_stock_recon
  WHERE ((v_stock_recon.prev_date = (v_stock_recon.report_date - 1)) AND (v_stock_recon.ess_litres IS NOT NULL) AND (v_stock_recon.ess_litres > (100)::numeric) AND (COALESCE(v_stock_recon.e_open, (0)::numeric) <= COALESCE(v_stock_recon.e_open_prev, (0)::numeric)))
UNION ALL
 SELECT v_stock_recon.station_id,
    v_stock_recon.report_date,
    'RELEVE_COMPTEUR_MANQUANT'::text AS type,
    'moyenne'::text AS gravite,
    (((('Relevé compteur gasoil du '::text || to_char((v_stock_recon.report_date)::timestamp with time zone, 'DD/MM'::text)) || ' non mis à jour (index identique à la veille) — impossible de vérifier les '::text) || round(v_stock_recon.gas_litres)) || ' L déclarés'::text) AS detail
   FROM v_stock_recon
  WHERE ((v_stock_recon.prev_date = (v_stock_recon.report_date - 1)) AND (v_stock_recon.gas_litres IS NOT NULL) AND (v_stock_recon.gas_litres > (100)::numeric) AND (COALESCE(v_stock_recon.g_open, (0)::numeric) <= COALESCE(v_stock_recon.g_open_prev, (0)::numeric)))
UNION ALL
 SELECT x.station_id,
    x.report_date,
    'STOCK_BAS'::text AS type,
    'haute'::text AS gravite,
    string_agg(x.detail, ' · '::text ORDER BY x.ord) AS detail
   FROM ( SELECT f.station_id,
            l.derniere_date AS report_date,
            1 AS ord,
            (((((('Essence: '::text || round(COALESCE(l.ess_stock, (0)::numeric))) || ' L (~'::text) || COALESCE(f.jours_essence, (0)::numeric)) || ' j) < seuil '::text) || round(l.seuil_essence)) || ' L'::text) AS detail
           FROM (v_stock_forecast f
             JOIN v_latest_stock l ON ((l.station_id = f.station_id)))
          WHERE ((l.ess_stock IS NOT NULL) AND (l.ess_stock < l.seuil_essence))
        UNION ALL
         SELECT f.station_id,
            l.derniere_date,
            2,
            (((((('Gasoil: '::text || round(COALESCE(l.gas_stock, (0)::numeric))) || ' L (~'::text) || COALESCE(f.jours_gasoil, (0)::numeric)) || ' j) < seuil '::text) || round(l.seuil_gasoil)) || ' L'::text)
           FROM (v_stock_forecast f
             JOIN v_latest_stock l ON ((l.station_id = f.station_id)))
          WHERE ((l.gas_stock IS NOT NULL) AND (l.gas_stock < l.seuil_gasoil))) x
  GROUP BY x.station_id, x.report_date
UNION ALL
 SELECT v_stock_recon.station_id,
    v_stock_recon.report_date,
    'ECART_STOCK'::text AS type,
    'haute'::text AS gravite,
    (((((('Essence: cuve déclarée '::text || round(v_stock_recon.ess_stock)) || ' L vs attendue '::text) || round(v_stock_recon.ess_attendu)) || ' L → écart '::text) || round(v_stock_recon.ecart_ess)) || ' L (fuite/vol ?)'::text) AS detail
   FROM v_stock_recon
  WHERE ((v_stock_recon.ecart_ess IS NOT NULL) AND (abs(v_stock_recon.ecart_ess) > (300)::numeric) AND (v_stock_recon.ess_attendu >= (0)::numeric) AND (v_stock_recon.ess_stock >= (0)::numeric) AND (COALESCE(v_stock_recon.ess_retenu, (0)::numeric) <= (30000)::numeric) AND (abs(v_stock_recon.ecart_ess) <= (20000)::numeric))
UNION ALL
 SELECT v_stock_recon.station_id,
    v_stock_recon.report_date,
    'ECART_STOCK'::text AS type,
    'haute'::text AS gravite,
    (((((('Gasoil: cuve déclarée '::text || round(v_stock_recon.gas_stock)) || ' L vs attendue '::text) || round(v_stock_recon.gas_attendu)) || ' L → écart '::text) || round(v_stock_recon.ecart_gas)) || ' L (fuite/vol ?)'::text) AS detail
   FROM v_stock_recon
  WHERE ((v_stock_recon.ecart_gas IS NOT NULL) AND (abs(v_stock_recon.ecart_gas) > (300)::numeric) AND (v_stock_recon.gas_attendu >= (0)::numeric) AND (v_stock_recon.gas_stock >= (0)::numeric) AND (COALESCE(v_stock_recon.gas_retenu, (0)::numeric) <= (30000)::numeric) AND (abs(v_stock_recon.ecart_gas) <= (20000)::numeric))
UNION ALL
 SELECT v_stock_recon.station_id,
    v_stock_recon.report_date,
    'DONNEES_INCOHERENTES'::text AS type,
    'moyenne'::text AS gravite,
    (((((('Essence: relevés compteur/cuve incohérents le '::text || to_char((v_stock_recon.report_date)::timestamp with time zone, 'DD/MM'::text)) || ' — ventes '::text) || round(COALESCE(v_stock_recon.ess_retenu, (0)::numeric))) || ' L, cuve attendue '::text) || round(v_stock_recon.ess_attendu)) || ' L. Vérifie les index compteurs et la cuve (ce n''est pas une fuite).'::text) AS detail
   FROM v_stock_recon
  WHERE ((v_stock_recon.ecart_ess IS NOT NULL) AND ((v_stock_recon.ess_attendu < (0)::numeric) OR (COALESCE(v_stock_recon.ess_retenu, (0)::numeric) > (30000)::numeric) OR (abs(v_stock_recon.ecart_ess) > (20000)::numeric)))
UNION ALL
 SELECT v_stock_recon.station_id,
    v_stock_recon.report_date,
    'DONNEES_INCOHERENTES'::text AS type,
    'moyenne'::text AS gravite,
    (((((('Gasoil: relevés compteur/cuve incohérents le '::text || to_char((v_stock_recon.report_date)::timestamp with time zone, 'DD/MM'::text)) || ' — ventes '::text) || round(COALESCE(v_stock_recon.gas_retenu, (0)::numeric))) || ' L, cuve attendue '::text) || round(v_stock_recon.gas_attendu)) || ' L. Vérifie les index compteurs et la cuve (ce n''est pas une fuite).'::text) AS detail
   FROM v_stock_recon
  WHERE ((v_stock_recon.ecart_gas IS NOT NULL) AND ((v_stock_recon.gas_attendu < (0)::numeric) OR (COALESCE(v_stock_recon.gas_retenu, (0)::numeric) > (30000)::numeric) OR (abs(v_stock_recon.ecart_gas) > (20000)::numeric)))
UNION ALL
 SELECT s.id AS station_id,
    (d.d)::date AS report_date,
    'POINT_MANQUANT'::text AS type,
    'moyenne'::text AS gravite,
    'Aucun point saisi ce jour-là'::text AS detail
   FROM (stations s
     CROSS JOIN generate_series((CURRENT_DATE - '14 days'::interval), (CURRENT_DATE - '1 day'::interval), '1 day'::interval) d(d))
  WHERE ((NOT (EXISTS ( SELECT 1
           FROM daily_reports r
          WHERE ((r.station_id = s.id) AND (r.report_date = (d.d)::date) AND ((r.e1_m IS NOT NULL) OR (r.g1_m IS NOT NULL) OR (r.e1 IS NOT NULL) OR (r.g1 IS NOT NULL) OR (r.e2_m IS NOT NULL) OR (r.g2_m IS NOT NULL) OR (r.e2 IS NOT NULL) OR (r.g2 IS NOT NULL) OR (r.e3_m IS NOT NULL) OR (r.g3_m IS NOT NULL) OR (r.e3 IS NOT NULL) OR (r.g3 IS NOT NULL) OR (r.e4_m IS NOT NULL) OR (r.g4_m IS NOT NULL) OR (r.e4 IS NOT NULL) OR (r.g4 IS NOT NULL) OR (r.e5_m IS NOT NULL) OR (r.g5_m IS NOT NULL) OR (r.e5 IS NOT NULL) OR (r.g5 IS NOT NULL) OR (r.e6_m IS NOT NULL) OR (r.g6_m IS NOT NULL) OR (r.e6 IS NOT NULL) OR (r.g6 IS NOT NULL) OR (r.e7_m IS NOT NULL) OR (r.g7_m IS NOT NULL) OR (r.e7 IS NOT NULL) OR (r.g7 IS NOT NULL) OR (r.e8_m IS NOT NULL) OR (r.g8_m IS NOT NULL) OR (r.e8 IS NOT NULL) OR (r.g8 IS NOT NULL) OR (r.e9_m IS NOT NULL) OR (r.g9_m IS NOT NULL) OR (r.e9 IS NOT NULL) OR (r.g9 IS NOT NULL) OR (r.e10_m IS NOT NULL) OR (r.g10_m IS NOT NULL) OR (r.e10 IS NOT NULL) OR (r.g10 IS NOT NULL)))))) AND (EXISTS ( SELECT 1
           FROM profiles p
          WHERE (p.approved AND (p.role = ANY (ARRAY['gerant'::text, 'pompiste'::text, 'vendeuse'::text])) AND (p.created_at < d.d) AND ((p.station_id = s.id) OR (EXISTS ( SELECT 1
                   FROM profile_stations ps
                  WHERE ((ps.profile_id = p.id) AND (ps.station_id = s.id)))))))))
 UNION ALL
  SELECT station_id, report_date, 'BONS_INEXPLIQUES'::text AS type, 'haute'::text AS gravite,
    'Encours bons : −'::text || round(baisse) || ' F. Justifié (commandes '::text || round(commandes_bons) || ' + loyer '::text || round(loyer_mois) || ') → manque '::text || round(baisse - commandes_bons - loyer_mois) || ' F sans commande ni loyer'::text AS detail
   FROM v_bons_baisses WHERE (baisse - commandes_bons - loyer_mois) > 100000::numeric
 UNION ALL
  SELECT station_id, report_date, 'BONS_INEXPLIQUES'::text AS type, 'haute'::text AS gravite,
    'Encours bons : +'::text || round(hausse) || ' F mais ventes à bon '::text || round(ventes_bon) || ' F → hausse inexpliquée de '::text || round(hausse - ventes_bon) || ' F'::text AS detail
   FROM v_bons_hausses WHERE (hausse - ventes_bon) > 100000::numeric
 UNION ALL
  SELECT x.station_id, x.report_date, 'ECART_PAIEMENT_CARBURANT'::text AS type, 'moyenne'::text AS gravite,
    'Carburant : attendu '::text || round(x.attendu) || ' F (litres×prix) vs déclaré (bon+espèces) '::text || round(x.declare) || ' F → écart '::text || round(x.attendu - x.declare) || ' F'::text AS detail
   FROM ( SELECT d.station_id, d.report_date,
            COALESCE(d.ess_litres, 0::numeric) * COALESCE(s.essence_pv, 0::numeric) + COALESCE(d.gas_litres, 0::numeric) * COALESCE(s.gasoil_pv, 0::numeric) AS attendu,
            COALESCE(d.ess_bon, 0::numeric) + COALESCE(d.gas_bon, 0::numeric) + COALESCE(d.ess_espece, 0::numeric) + COALESCE(d.gas_espece, 0::numeric) AS declare
          FROM daily_reports d JOIN settings s ON s.organisation_id = d.organisation_id) x
   WHERE abs(x.attendu - x.declare) > 300000::numeric;

commit;
