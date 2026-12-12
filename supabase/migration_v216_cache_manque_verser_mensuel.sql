-- ============================================================
--  MIGRATION v216 — Déplace le calcul du manque à verser mensuel hors du chemin
--  chaud de v_alerts, vers une table précalculée rafraîchie une fois par mois.
--
--  Root cause de la lenteur (au-delà du correctif d'urgence v215) : le calcul du
--  manque à verser mensuel traverse v_pole_recon_jour → v_verse_recon →
--  v_recette_groupe_jour, une chaîne de sous-requêtes corrélées déjà connue du
--  code comme coûteuse (voir le commentaire de Finance.jsx : "Point financier ne
--  suit pas le manque à verser par pôle au quotidien... allé chercher à la
--  demande, uniquement à l'export" — c'était déjà volontairement évité des
--  chemins fréquents AVANT ce chantier). v_alerts est un chemin très fréquent
--  (Alertes, Tableau de bord, Journal, Point financier) : y recalculer cette
--  chaîne à chaque chargement d'écran va directement à l'encontre de ce choix
--  de conception déjà établi.
--
--  Correctif : un mois CLOS ne change plus jamais une fois ses dépôts/dépenses
--  définitivement saisis — calculer une fois par mois, pas à chaque chargement
--  d'écran. Table de cache + fonction de rafraîchissement + tâche pg_cron
--  mensuelle (extension déjà utilisée dans ce projet, voir cron.job existants).
-- ============================================================

begin;

create table public.manque_verser_mensuel_cache (
  station_id bigint not null references public.stations(id),
  mois text not null,
  gap_verse numeric not null,
  somme_incomplet numeric not null,
  calcule_le timestamptz not null default now(),
  primary key (station_id, mois)
);
-- Table de cache technique, jamais lue directement par le client (seulement via
-- v_alerts, qui a déjà security_invoker=on et ses propres policies sur les
-- tables sources) — pas de RLS nécessaire, dans le même esprit que
-- schema_migrations (dette technique Lot 4).

create or replace function public.recalculer_manque_verser_mensuel(p_mois text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  insert into public.manque_verser_mensuel_cache (station_id, mois, gap_verse, somme_incomplet)
  with gap_mensuel as (
    select station_id,
      sum(case when pole_groupe = 'carburant' then
            case when nb_cloture > 0 and recette_cloture is not null then recette_cloture - verse
                 when not couvert then espece else 0 end
          else 0 end) as manque_carburant,
      sum(case when pole_groupe = 'gaz_lub' then
            case when nb_cloture > 0 and recette_cloture is not null then recette_cloture - verse
                 when not couvert then espece else 0 end
          else 0 end) as manque_gazlub,
      sum(case when pole_groupe = 'superette' then
            case when nb_cloture > 0 and recette_cloture is not null then recette_cloture - verse
                 when not couvert then espece else 0 end
          else 0 end) as manque_superette
    from v_pole_recon_jour
    where to_char(report_date, 'YYYY-MM') = p_mois
    group by station_id
  ), dep_mensuel as (
    select station_id,
      sum(case when upper(coalesce(categorie, '')) = 'SUPERETTE' then montant else 0 end) as dep_superette,
      sum(case when upper(coalesce(categorie, '')) not in ('CARBURANT', 'SUPERETTE') then montant else 0 end) as dep_general
    from expenses
    where coalesce(non_cash, false) = false and to_char(report_date, 'YYYY-MM') = p_mois
    group by station_id
  ), incomplet_mensuel as (
    select station_id, sum(ecart) as somme
    from v_verse_recon where ecart > 1000 and to_char(periode_fin, 'YYYY-MM') = p_mois
    group by station_id
    union all
    select r.station_id, sum(r.espece) as somme
    from v_recette_groupe_jour r
    where r.espece > 1000 and r.report_date < current_date - 3 and to_char(r.report_date, 'YYYY-MM') = p_mois
      and not exists (select 1 from v_verse_groupe g where g.station_id = r.station_id and g.pole_groupe = r.pole_groupe and r.report_date >= g.periode_debut and r.report_date <= g.periode_fin)
    group by r.station_id
  ), incomplet_mensuel_total as (
    select station_id, sum(somme) as somme_incomplet from incomplet_mensuel group by station_id
  )
  select g.station_id, p_mois,
    (g.manque_carburant - coalesce(d.dep_general, 0)) + g.manque_gazlub + (g.manque_superette - coalesce(d.dep_superette, 0)),
    coalesce(i.somme_incomplet, 0)
  from gap_mensuel g
  left join dep_mensuel d on d.station_id = g.station_id
  left join incomplet_mensuel_total i on i.station_id = g.station_id
  on conflict (station_id, mois) do update set
    gap_verse = excluded.gap_verse, somme_incomplet = excluded.somme_incomplet, calcule_le = now();
end;
$function$;

commit;
