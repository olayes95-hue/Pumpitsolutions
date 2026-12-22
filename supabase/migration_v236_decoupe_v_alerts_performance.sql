-- Corrige la lenteur signalée par l'utilisateur ("encore des lenteurs dans toute l'appli").
-- Mesuré via pg_stat_statements (données réelles de production) : v_alerts est de loin la
-- requête la plus coûteuse de toute l'appli — 952 561 ms cumulés, 284 ms en moyenne, 3354
-- appels, soit près du double de la 2e requête la plus coûteuse. Elle est lue par Accueil.jsx,
-- Finance.jsx, History.jsx et Alerts.jsx.
--
-- Cause mesurée (EXPLAIN ANALYZE) : la vue a grossi au fil des migrations jusqu'à 21 branches
-- UNION ALL (242 lignes de définition). Même filtrée par type ou par station, la PLANIFICATION
-- seule (avant toute exécution) coûte 40 à 570 ms, parce que Postgres doit construire le plan
-- des 21 branches avant de pouvoir en exclure la plupart par "One-Time Filter: false" — un
-- filtre sur le résultat final ne permet pas d'éviter ce coût de planification en amont.
-- Elle avait déjà été optimisée deux fois (v215, v217, qui ont sorti la chaîne de calcul du
-- manque à verser la plus coûteuse vers une table de cache) mais a continué de grossir depuis.
--
-- Regardé qui lit quoi : Accueil.jsx et Alerts.jsx ont réellement besoin des 21 branches
-- (tableau de bord / liste complète des alertes). Mais History.jsx — appelée à CHAQUE
-- chargement de la page Historique — ne lit que le type 'VERSEMENT_INCOMPLET', donc paie
-- aujourd'hui le coût de planification des 21 branches pour n'en utiliser qu'une poignée.
--
-- Solution : découper v_alerts en 4 vues thématiques plus petites (versement, compteur, stock,
-- divers), et reconstruire v_alerts comme leur UNION ALL — comportement strictement identique
-- (vérifié avant/après par diff SQL sur données réelles avant application). History.jsx est
-- repointée sur la nouvelle vue étroite v_alerts_versement (2 branches au lieu de 21) dans le
-- même mouvement. Accueil.jsx/Alerts.jsx/Finance.jsx continuent de lire v_alerts sans
-- changement de comportement ni de performance (Postgres aplatit les vues imbriquées simples :
-- le plan final pour v_alerts est le même qu'avant, juste mieux organisé).

create or replace view public.v_alerts_versement with (security_invoker=on) as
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
          WHERE ((v_verse_recon.ecart > (1000)::numeric) AND (NOT (EXISTS ( SELECT 1
                   FROM manque_verser_mensuel_cache m
                  WHERE ((m.station_id = v_verse_recon.station_id) AND (m.mois = to_char((v_verse_recon.periode_fin)::timestamp with time zone, 'YYYY-MM'::text)) AND (m.gap_verse <= m.somme_incomplet))))))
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
                  WHERE ((g.station_id = r.station_id) AND (g.pole_groupe = r.pole_groupe) AND (r.report_date >= g.periode_debut) AND (r.report_date <= g.periode_fin))))) AND (NOT (EXISTS ( SELECT 1
                   FROM manque_verser_mensuel_cache m
                  WHERE ((m.station_id = r.station_id) AND (m.mois = to_char((r.report_date)::timestamp with time zone, 'YYYY-MM'::text)) AND (m.gap_verse <= m.somme_incomplet))))))) x
  GROUP BY x.station_id, x.report_date
UNION ALL
 SELECT m.station_id,
    (((to_date((m.mois || '-01'::text), 'YYYY-MM-DD'::text) + '1 mon'::interval) - '1 day'::interval))::date AS report_date,
    'MANQUE_A_VERSER_MENSUEL'::text AS type,
    'haute'::text AS gravite,
    (((('Manque à verser du mois (tous pôles) : '::text || round(m.gap_verse)) || ' F — '::text) || round(m.somme_incomplet)) || ' F déjà signalés au jour le jour ce mois-ci'::text) AS detail
   FROM manque_verser_mensuel_cache m
  WHERE ((m.gap_verse > (1000)::numeric) AND (m.gap_verse <= m.somme_incomplet));

create or replace view public.v_alerts_compteur with (security_invoker=on) as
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
  WHERE ((v_stock_recon.prev_date = (v_stock_recon.report_date - 1)) AND (v_stock_recon.gas_litres IS NOT NULL) AND (v_stock_recon.gas_litres > (100)::numeric) AND (COALESCE(v_stock_recon.g_open, (0)::numeric) <= COALESCE(v_stock_recon.g_open_prev, (0)::numeric)));

create or replace view public.v_alerts_stock with (security_invoker=on) as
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
 SELECT sp.station_id,
    CURRENT_DATE AS report_date,
    'STOCK_BAS_GAZ'::text AS type,
    'haute'::text AS gravite,
    string_agg((((((((sp.produit || ' : '::text) || round(sp.stock)) || ' '::text) || COALESCE(pr.unite, 'unité'::text)) || ' (seuil '::text) || round(pr.seuil)) || ')'::text), ' · '::text ORDER BY sp.produit) AS detail
   FROM (v_stock_produits sp
     JOIN products pr ON (((pr.categorie = sp.categorie) AND (pr.nom = sp.produit) AND pr.actif)))
  WHERE ((sp.categorie = 'gaz'::text) AND (sp.stock < pr.seuil))
  GROUP BY sp.station_id
UNION ALL
 SELECT sp.station_id,
    CURRENT_DATE AS report_date,
    'STOCK_BAS_LUBRIFIANT'::text AS type,
    'haute'::text AS gravite,
    string_agg((((((((sp.produit || ' : '::text) || round(sp.stock)) || ' '::text) || COALESCE(pr.unite, 'unité'::text)) || ' (seuil '::text) || round(pr.seuil)) || ')'::text), ' · '::text ORDER BY sp.produit) AS detail
   FROM (v_stock_produits sp
     JOIN products pr ON (((pr.categorie = sp.categorie) AND (pr.nom = sp.produit) AND pr.actif)))
  WHERE ((sp.categorie = 'lubrifiant'::text) AND (sp.stock < pr.seuil))
  GROUP BY sp.station_id
UNION ALL
 SELECT sp.station_id,
    CURRENT_DATE AS report_date,
    'STOCK_BAS_SUPERETTE'::text AS type,
    'haute'::text AS gravite,
    string_agg((((((((sp.produit || ' : '::text) || round(sp.stock)) || ' '::text) || COALESCE(pr.unite, 'unité'::text)) || ' (seuil '::text) || round(pr.seuil)) || ')'::text), ' · '::text ORDER BY sp.produit) AS detail
   FROM (v_stock_produits sp
     JOIN products pr ON (((pr.categorie = sp.categorie) AND (pr.nom = sp.produit) AND pr.actif)))
  WHERE ((sp.categorie = 'superette'::text) AND (sp.stock < pr.seuil))
  GROUP BY sp.station_id
UNION ALL
 SELECT t.station_id,
    CURRENT_DATE AS report_date,
    'ECART_INVENTAIRE'::text AS type,
    'haute'::text AS gravite,
    string_agg((((((((t.produit || ' : déclaré '::text) || round(t.stock_declare)) || ' vs théorique '::text) || round(t.stock_theorique)) || ' → écart '::text) ||
        CASE
            WHEN ((t.stock_declare - t.stock_theorique) > (0)::numeric) THEN '+'::text
            ELSE ''::text
        END) || round((t.stock_declare - t.stock_theorique))), ' · '::text ORDER BY t.produit) AS detail
   FROM v_stock_theorique t
  WHERE ((t.categorie = 'lubrifiant'::text) AND (abs((t.stock_declare - t.stock_theorique)) >= 0.5))
  GROUP BY t.station_id;

create or replace view public.v_alerts_divers with (security_invoker=on) as
 SELECT e.station_id,
    e.report_date,
    'DEPENSE_NON_JUSTIFIEE'::text AS type,
    'moyenne'::text AS gravite,
    (((('Dépense '::text || e.categorie) || ' '::text) || round(e.montant)) || ' F sans justificatif/motif'::text) AS detail
   FROM expenses e
  WHERE ((e.justificatif = false) OR (e.motif IS NULL) OR (e.motif = ''::text))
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
 SELECT v_bons_baisses.station_id,
    v_bons_baisses.report_date,
    'BONS_INEXPLIQUES'::text AS type,
    'haute'::text AS gravite,
    (((((((('Encours bons : −'::text || round(v_bons_baisses.baisse)) || ' F. Justifié (commandes '::text) || round(v_bons_baisses.commandes_bons)) || ' + loyer '::text) || round(v_bons_baisses.loyer_mois)) || ') → manque '::text) || round(((v_bons_baisses.baisse - v_bons_baisses.commandes_bons) - v_bons_baisses.loyer_mois))) || ' F sans commande ni loyer'::text) AS detail
   FROM v_bons_baisses
  WHERE (((v_bons_baisses.baisse - v_bons_baisses.commandes_bons) - v_bons_baisses.loyer_mois) > (100000)::numeric)
UNION ALL
 SELECT v_bons_hausses.station_id,
    v_bons_hausses.report_date,
    'BONS_INEXPLIQUES'::text AS type,
    'haute'::text AS gravite,
    (((((('Encours bons : +'::text || round(v_bons_hausses.hausse)) || ' F mais ventes à bon '::text) || round(v_bons_hausses.ventes_bon)) || ' F → hausse inexpliquée de '::text) || round((v_bons_hausses.hausse - v_bons_hausses.ventes_bon))) || ' F'::text) AS detail
   FROM v_bons_hausses
  WHERE ((v_bons_hausses.hausse - v_bons_hausses.ventes_bon) > (100000)::numeric)
UNION ALL
 SELECT x.station_id,
    x.report_date,
    'ECART_PAIEMENT_CARBURANT'::text AS type,
    'moyenne'::text AS gravite,
    (((((('Carburant : attendu '::text || round(x.attendu)) || ' F (litres×prix) vs déclaré (bon+espèces) '::text) || round(x.declare)) || ' F → écart '::text) || round((x.attendu - x.declare))) || ' F'::text) AS detail
   FROM ( SELECT d.station_id,
            d.report_date,
            ((COALESCE(d.ess_litres, (0)::numeric) * COALESCE(s.essence_pv, (0)::numeric)) + (COALESCE(d.gas_litres, (0)::numeric) * COALESCE(s.gasoil_pv, (0)::numeric))) AS attendu,
            (((COALESCE(d.ess_bon, (0)::numeric) + COALESCE(d.gas_bon, (0)::numeric)) + COALESCE(d.ess_espece, (0)::numeric)) + COALESCE(d.gas_espece, (0)::numeric)) AS declare
           FROM (daily_reports d
             JOIN settings s ON ((s.organisation_id = d.organisation_id)))) x
  WHERE (abs((x.attendu - x.declare)) > (300000)::numeric);

create or replace view public.v_alerts with (security_invoker=on) as
  select * from public.v_alerts_versement
  union all
  select * from public.v_alerts_compteur
  union all
  select * from public.v_alerts_stock
  union all
  select * from public.v_alerts_divers;

grant select on public.v_alerts_versement, public.v_alerts_compteur, public.v_alerts_stock, public.v_alerts_divers, public.v_alerts to authenticated, anon;
