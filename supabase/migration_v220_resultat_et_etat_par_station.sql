-- ============================================================
--  MIGRATION v220 — Back-office : détail par station dans « Résultat des
--  clients », et clarification des libellés d'« État des stations ».
--
--  Deux constats de l'utilisateur sur la page Statistiques (back-office) :
--  1. « Résultat des clients » n'affiche qu'un total par client (toutes
--     stations confondues) — demandé : voir chaque station séparément.
--  2. « État des stations » affichait "En retard" pour une station qui n'a
--     simplement pas encore saisi AUJOURD'HUI (normal tôt le matin) exactement
--     comme pour une station silencieuse depuis plusieurs jours (vraiment
--     préoccupant) — même libellé, gravité très différente.
--
--  bo_resultat_organisations() n'est pas modifiée (aucun autre appelant connu,
--  mais rien à gagner à la retoucher) — nouvelle fonction bo_resultat_stations()
--  à côté, même logique de calcul par station que son CTE par_station interne
--  (copiée verbatim), simplement sans l'agrégation finale par client.
-- ============================================================

begin;

create or replace function public.bo_resultat_stations(p_mois text default to_char((current_date)::timestamp with time zone, 'YYYY-MM'::text))
returns table(station_id bigint, station_nom text, organisation_id bigint, organisation_nom text, pays text, produits numeric, charges numeric, resultat numeric)
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not agent_can('supervision') then raise exception 'Permission « supervision » requise.'; end if;
  return query
    with par_station as (
      select
        s.id as station_id, s.nom as station_nom, s.organisation_id,
        coalesce((select sum(v.commission_carburant) from v_ventes_mensuelles v where v.station_id = s.id and v.mois = p_mois), 0) as comm_carb,
        coalesce((select sum(cr.commission_gaz + cr.commission_lubrifiant + cr.commission_gaz_promo) from v_commission_reelle_mensuelle cr where cr.station_id = s.id and cr.mois = p_mois), 0) as comm_gaz_lub,
        case when st.superette_commission_reelle
          then coalesce((select sum(cs.commission_superette) from v_commission_superette_mensuelle cs where cs.station_id = s.id and cs.mois = p_mois), 0)
          else coalesce((select sum(v.ventes_superette) from v_ventes_mensuelles v where v.station_id = s.id and v.mois = p_mois), 0) * coalesce(st.taux_superette, 0) / 100
        end as comm_superette,
        coalesce((select sum(c.montant) from charges c where c.station_id = s.id and c.mois = p_mois and c.categorie = 'AUTRES_PRODUITS'), 0) as autres_produits,
        coalesce((select sum(c.montant) from charges c where c.station_id = s.id and c.mois = p_mois and c.categorie not in ('AUTRES_PRODUITS', 'IMPOT_RESULTAT')), 0) as tot_manuel,
        coalesce((select sum(e.montant) from expenses e where e.station_id = s.id and to_char(e.report_date, 'YYYY-MM') = p_mois and e.categorie != 'SUPERETTE'), 0) as tot_auto,
        coalesce((select sum(pe.perte_montant) from v_pertes_mensuelles pe where pe.station_id = s.id and pe.mois = p_mois), 0) as perte_montant,
        coalesce((select sum(cr2.montant) from client_remboursements cr2 where cr2.station_id = s.id and to_char(cr2.report_date, 'YYYY-MM') = p_mois), 0) as remb_clients
      from stations s
      join settings st on st.organisation_id = s.organisation_id
    )
    select ps.station_id, ps.station_nom, o.id, o.nom, o.pays,
      (ps.comm_carb + ps.comm_gaz_lub + ps.comm_superette + ps.autres_produits),
      (ps.tot_auto + ps.tot_manuel + ps.perte_montant - ps.remb_clients),
      (ps.comm_carb + ps.comm_gaz_lub + ps.comm_superette + ps.autres_produits) - (ps.tot_auto + ps.tot_manuel + ps.perte_montant - ps.remb_clients)
    from par_station ps
    join organisations o on o.id = ps.organisation_id
    where public.agent_scope_visible(o.apporte_par) and public.agent_pays_visible(o.pays_code)
    order by o.nom, ps.station_nom;
end;
$function$;

-- bo_stations() : distingue "pas encore saisi aujourd'hui, mais hier c'était bon" (recent,
-- pas alarmant) d'un vrai retard de plusieurs jours (en_retard, à surveiller). Seul le
-- libellé/seuil change — le reste de la fonction est inchangé.
create or replace function public.bo_stations()
returns table(station_id bigint, station_nom text, organisation_id bigint, organisation_nom text, derniere timestamp with time zone, n7 bigint, etat text, formule text, prix_mensuel numeric)
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.agent_can('supervision') then raise exception 'Permission « supervision » requise.'; end if;
  return query
  select s.id, s.nom, o.id, o.nom, x.derniere, coalesce(x.n7, 0),
    case when x.aujourdhui then 'a_jour'
         when x.derniere >= now() - interval '2 days' then 'recent'
         when x.derniere >= now() - interval '7 days' then 'en_retard'
         else 'inactive' end,
    s.formule, f.prix_mensuel
  from stations s join organisations o on o.id = s.organisation_id
  join formules f on f.key = s.formule
  left join lateral (
    select max(sub.created_at) as derniere,
           count(*) filter (where sub.report_date >= current_date - 6) as n7,
           bool_or(sub.report_date = current_date) as aujourdhui
    from submissions sub where sub.station_id = s.id
  ) x on true
  where public.agent_scope_visible(o.apporte_par) and public.agent_pays_visible(o.pays_code)
  order by o.nom, s.nom;
end;
$function$;

commit;
