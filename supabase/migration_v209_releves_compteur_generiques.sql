-- ============================================================
--  MIGRATION v209 — Dette technique, Lot 3, sous-point 2 : relevés compteur génériques
--  par machine/côté pour tout type additionnel, avec contrôle anti-fraude.
--
--  Chemin essence/gasoil INTACT (e*_m/g*_m, enregistrer_saisie_jour(), v_stock_recon,
--  le garde-fou client existant) — rien de tout ça n'est touché. Pour un type
--  additionnel seulement (station_machines.produit_id, posé par le chantier multi-pays,
--  dormant jusqu'ici) : nouvelle table de relevés, en parallèle de la saisie à plat déjà
--  existante dans Submit.jsx (carburant_extra), jamais en remplacement.
--
--  v_alerts gagne UNE branche de plus (union all), purement additive — toutes les
--  branches existantes restent identiques au caractère près (copiées depuis
--  pg_get_viewdef en production, pas retranscrites à la main, pour éliminer tout
--  risque de faute de frappe sur une vue de cette taille).
--
--  Correctif (trouvé en préparant le Lot 4, comparateur de schéma staging/prod) :
--  v_alerts est créée en production avec l'option WITH (security_invoker=on) — comme
--  34 autres vues du même genre — mais pg_get_viewdef() ne restitue QUE le texte de
--  la requête, pas les options de stockage ; "create or replace view" sans la
--  respécifier la supprime silencieusement. Première version de cette migration
--  (déjà appliquée sur staging) l'avait perdue par inadvertance — corrigé ici avant
--  toute application en production.
-- ============================================================

begin;

create table public.machine_releves (
  id bigint generated always as identity primary key,
  organisation_id bigint not null default current_org_id() references public.organisations(id),
  station_id bigint not null references public.stations(id),
  station_machine_id bigint not null references public.station_machines(id),
  report_date date not null,
  index_matin numeric,
  index_soir numeric,
  created_at timestamptz not null default now(),
  unique (station_machine_id, report_date)
);
alter table public.machine_releves enable row level security;

-- Même patron d'accès que daily_reports (p_reports_ins/upd/sel/del) : le gérant peut
-- écrire pour sa station dans la fenêtre de correction, l'admin sans limite, lecture
-- large comme pour les rapports.
create policy p_machine_releves_ins on public.machine_releves for insert
  with check (is_admin() or (station_id = my_station() and report_date >= current_date - jours_correction_gerant()));
create policy p_machine_releves_upd on public.machine_releves for update
  using (is_admin() or (station_id = my_station() and report_date >= current_date - jours_correction_gerant()));
create policy p_machine_releves_sel on public.machine_releves for select
  using (is_admin() or station_id = my_station() or (array[station_id] && my_accessible_stations() and (has_permission('view_dashboard') or has_permission('view_history') or has_permission('view_finance'))));
create policy p_machine_releves_del on public.machine_releves for delete using (is_admin());
create policy tenant_isolation on public.machine_releves as restrictive for all
  using (organisation_id = current_org_id()) with check (organisation_id = current_org_id());

-- Écart compteur agrégé par produit additionnel : mouvement du jour (somme des relevés
-- du matin, toutes les machines affectées à ce produit, moins la veille) vs litres
-- déclarés dans carburant_extra. carburant_extra[nom] peut être absent -> litres_declares
-- null -> pas de comparaison possible, pas d'alerte (cohérent avec ess/gas qui exigent
-- aussi `is not null` avant de comparer).
create view public.v_ecart_compteur_extra as
with par_jour as (
  select mr.station_id, mr.report_date, sm.produit_id,
    sum(mr.index_matin) as total_matin
  from public.machine_releves mr
  join public.station_machines sm on sm.id = mr.station_machine_id
  where mr.index_matin is not null
  group by mr.station_id, mr.report_date, sm.produit_id
), mouvement as (
  select pj.station_id, pj.report_date, pj.produit_id,
    pj.total_matin - lag(pj.total_matin) over (partition by pj.station_id, pj.produit_id order by pj.report_date) as mouvement,
    lag(pj.report_date) over (partition by pj.station_id, pj.produit_id order by pj.report_date) as prev_date
  from par_jour pj
)
select m.station_id, m.report_date, p.nom as produit_nom, m.mouvement,
  (d.carburant_extra -> p.nom ->> 'litres')::numeric as litres_declares
from mouvement m
join public.products p on p.id = m.produit_id
left join public.daily_reports d on d.station_id = m.station_id and d.report_date = m.report_date
where m.prev_date = m.report_date - 1;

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
  SELECT v.station_id,
     v.report_date,
     'ECART_COMPTEUR_EXTRA'::text AS type,
     'moyenne'::text AS gravite,
     ((((v.produit_nom || ': compteurs '::text) || round(v.mouvement)) || ' L vs déclaré '::text) || round(COALESCE(v.litres_declares, 0::numeric))) || ' L'::text AS detail
    FROM public.v_ecart_compteur_extra v
   WHERE v.litres_declares IS NOT NULL AND abs(v.mouvement - v.litres_declares) > 100::numeric;

commit;
