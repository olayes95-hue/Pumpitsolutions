-- ============================================================
--  MIGRATION v222 — Évolution mensuelle du fonds de roulement (Finance,
--  onglet Trésorerie), demandée par le directeur de station.
--
--  Le "Fonds de roulement" existant (Finance.jsx, panneau "Bilan simplifié")
--  n'est qu'un instantané à aujourd'hui (ou à la fin de la période choisie) —
--  chaque composant (stock cuve, bons restants, solde bancaire, solde
--  clients...) est lu depuis sa valeur LA PLUS RÉCENTE, pas une valeur datée.
--  Pour un graphe d'évolution, chaque composant doit être recalculé tel qu'il
--  était à la fin de CHAQUE mois passé, pas juste aujourd'hui.
--
--  Vérifié avant d'écrire cette fonction (lecture seule, définitions des vues
--  existantes) que c'est possible avec les données déjà en base : le stock de
--  cuve, le stock gaz/lubrifiant, les bons restants et le solde bancaire sont
--  tous dérivés de tables DATÉES (daily_reports.report_date, fuel_orders.
--  date_lancement, bank_lines.date_operation, stock_movements.date_mouvement)
--  — il suffit de borner chaque requête à "à la date de fin de mois" au lieu
--  de prendre la ligne la plus récente sans limite.
--
--  commandesEnCoursValeur (valeur des commandes lancées non encore reçues) EST
--  repris ici : vérifié sur les données réelles (station 1) que ce poste est
--  loin d'être négligeable (~11M F actuellement en cours, pour un fonds de
--  roulement de quelques millions) — l'omettre aurait sérieusement sous-estimé
--  le fonds de roulement des mois récents. Reconstruit par date grâce à
--  order_receptions.report_date (chaque réception est datée) : pour une date
--  passée, la quantité "déjà reçue" ne compte que les réceptions antérieures
--  à cette date, pas le statut actuel de la commande.
--
--  gazPromoNceAPayer (NCE gaz promo à régler au fournisseur) N'est PAS repris :
--  basé sur un statut actuel (statut='a_regler'), pas sur une date — aucun
--  historique de changement de statut n'est conservé, impossible à
--  reconstruire pour une date passée. Vérifié sur les données réelles : montant
--  actuel nul pour les deux stations — aucun effet aujourd'hui, à ajouter si un
--  historique de statut existe un jour.
-- ============================================================

begin;

create or replace function public.fonds_roulement_mensuel(p_station_id bigint, p_mois_historique integer default 12)
returns table(mois text, fonds_roulement numeric)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_org bigint;
begin
  if not (public.is_admin() or p_station_id = public.my_station()
      or (array[p_station_id] && public.my_accessible_stations() and public.has_permission('view_finance')))
  then
    raise exception 'Accès non autorisé à cette station.';
  end if;

  select organisation_id into v_org from stations where id = p_station_id;

  return query
  with mois_serie as (
    select to_char(d, 'YYYY-MM') as mois,
           (date_trunc('month', d) + interval '1 month' - interval '1 day')::date as fin
    from generate_series(
      date_trunc('month', current_date) - (greatest(p_mois_historique, 1) - 1) * interval '1 month',
      date_trunc('month', current_date), interval '1 month'
    ) d
  ),
  ouverture as (
    select date_ouverture, montant from finance_soldes_ouverture where station_id = p_station_id
  ),
  dernier_report as (
    select m.mois, m.fin,
      (select r.ess_stock from daily_reports r where r.station_id = p_station_id and r.ess_stock is not null and r.report_date <= m.fin order by r.report_date desc limit 1) as ess_stock,
      (select r.gas_stock from daily_reports r where r.station_id = p_station_id and r.gas_stock is not null and r.report_date <= m.fin order by r.report_date desc limit 1) as gas_stock,
      (select r.total_bon_cumul from daily_reports r where r.station_id = p_station_id and r.total_bon_cumul is not null and r.report_date <= m.fin order by r.report_date desc limit 1) as bon_cumul_declare,
      (select r.report_date from daily_reports r where r.station_id = p_station_id and r.total_bon_cumul is not null and r.report_date <= m.fin order by r.report_date desc limit 1) as bon_cumul_date
    from mois_serie m
  ),
  bons as (
    select dr.mois,
      coalesce(dr.bon_cumul_declare, 0) - coalesce((
        select sum(case
          when o.categorie = 'carburant' then coalesce(o.bons_base, 0)
          when o.categorie in ('gaz', 'lubrifiant') and o.mode_paiement = 'bons' then coalesce(o.montant_paiement, 0)
          else 0 end)
        from fuel_orders o
        where o.station_id = p_station_id and o.date_lancement is not null and o.statut <> 'annulee'
          and o.date_lancement >= coalesce(dr.bon_cumul_date, '1900-01-01'::date) and o.date_lancement <= dr.fin
      ), 0) as bons_restant
    from dernier_report dr
  ),
  stock_carburant as (
    select dr.mois,
      coalesce(dr.ess_stock, 0) * coalesce((select essence_pa from settings where organisation_id = v_org), 705)
      + coalesce(dr.gas_stock, 0) * coalesce((select gasoil_pa from settings where organisation_id = v_org), 730) as valeur
    from dernier_report dr
  ),
  stock_gaz_lub as (
    select m.mois, coalesce(sum(sp.q * coalesce(pr.prix_achat, 0)), 0) as valeur
    from mois_serie m
    left join lateral (
      select distinct on (categorie, produit) categorie, produit, q
      from v_stock_declare_jour
      where station_id = p_station_id and report_date <= m.fin
      order by categorie, produit, report_date desc
    ) sp on true
    left join products pr on pr.categorie = sp.categorie and pr.nom = sp.produit
    group by m.mois
  ),
  stock_superette as (
    select m.mois,
      coalesce((select superette_stock_initial from settings where organisation_id = v_org), 0)
      + coalesce((
        select sum(case when mv.type = 'sortie' then -coalesce(mv.valeur, 0) else coalesce(mv.valeur, 0) end)
        from stock_movements mv
        where mv.station_id = p_station_id and mv.categorie = 'superette' and mv.date_mouvement <= m.fin
      ), 0) as valeur
    from mois_serie m
  ),
  solde_clients as (
    select m.mois,
      coalesce((
        select sum(e.montant) from expenses e join clients c on c.id = e.client_id
        where c.station_id = p_station_id and e.report_date <= m.fin
      ), 0)
      - coalesce((
        select sum(cr.montant) from client_remboursements cr join clients c on c.id = cr.client_id
        where c.station_id = p_station_id and cr.report_date <= m.fin
      ), 0) as valeur
    from mois_serie m
  ),
  cash_charges as (
    select m.mois,
      coalesce((
        select sum(v.recettes_especes - v.total_depense - v.total_verse) from v_ventes_mensuelles v
        where v.station_id = p_station_id and v.mois <= m.mois
          and ((select date_ouverture from ouverture) is null or v.mois >= to_char((select date_ouverture from ouverture), 'YYYY-MM'))
      ), 0) as cash_cumule,
      coalesce((
        select sum(c.montant) from charges c
        where c.station_id = p_station_id and c.categorie != 'REVENU' and c.statut != 'paye' and c.mois <= m.mois
          and ((select date_ouverture from ouverture) is null or c.mois >= to_char((select date_ouverture from ouverture), 'YYYY-MM'))
      ), 0) as charges_a_payer
    from mois_serie m
  ),
  commandes_en_cours as (
    -- Une commande dont le statut ACTUEL n'est plus 'lancee'/'partielle' est soldée, point final
    -- — même si son journal de réceptions (order_receptions, daté) est incomplet pour une raison
    -- quelconque (ancienne donnée, saisie directe du statut...). Sans ce garde-fou, une réception
    -- non journalisée fait compter à tort une commande déjà reçue comme "encore en cours" pour le
    -- mois en cours (régression trouvée en comparant au Bilan simplifié en direct, qui lui se fie
    -- au statut actuel, jamais au journal de réceptions).
    select m.mois, coalesce(sum(
      case when o.statut not in ('lancee', 'partielle') or coalesce(o.quantite_commandee, 0) <= 0 then 0 else
        (case when coalesce(o.categorie, 'carburant') = 'carburant' then coalesce(o.bons_base, 0) + coalesce(o.cheque_montant, 0) else coalesce(o.montant_paiement, 0) end)
        * greatest(o.quantite_commandee - coalesce((select sum(orr.quantite_recue) from order_receptions orr where orr.order_id = o.id and orr.report_date <= m.fin), 0), 0)
        / o.quantite_commandee
      end
    ), 0) as valeur
    from mois_serie m
    left join fuel_orders o on o.station_id = p_station_id and o.statut <> 'annulee' and o.date_lancement is not null and o.date_lancement <= m.fin
    group by m.mois
  ),
  solde_bancaire as (
    select m.mois,
      case when si.date_solde is null then 0 else
        si.montant
        + coalesce((select sum(d.montant) from deposits d where d.station_id = p_station_id and d.report_date > si.date_solde and d.report_date <= m.fin), 0)
        - coalesce((select sum(o.cheque_montant) from fuel_orders o where o.station_id = p_station_id and o.statut <> 'annulee' and o.date_lancement is not null and o.date_lancement > si.date_solde and o.date_lancement <= m.fin), 0)
        + coalesce((select sum(b.montant) from bank_lines b join bank_line_categories bc on bc.id = b.categorie_id and bc.key = 'virement_fournisseur' where b.station_id = p_station_id and b.type = 'credit' and b.date_operation > si.date_solde and b.date_operation <= m.fin), 0)
        - coalesce((select sum(b.montant) from bank_lines b join bank_line_categories bc on bc.id = b.categorie_id and bc.key = 'frais_bancaire' where b.station_id = p_station_id and b.type = 'debit' and b.date_operation > si.date_solde and b.date_operation <= m.fin), 0)
      end as valeur
    from mois_serie m
    left join compte_bancaire_solde_initial si on si.station_id = p_station_id
  )
  select m.mois,
    coalesce(sc.valeur, 0) + coalesce(sgl.valeur, 0) + coalesce(ssu.valeur, 0) + coalesce(b.bons_restant, 0)
    + coalesce(scl.valeur, 0) + coalesce(cc.cash_cumule, 0) + coalesce(ceg.valeur, 0)
    + case when (select date_ouverture from ouverture) is not null and m.mois >= to_char((select date_ouverture from ouverture), 'YYYY-MM')
           then (select montant from ouverture) else 0 end
    + coalesce(sb.valeur, 0) - coalesce(cc.charges_a_payer, 0) as fonds_roulement
  from mois_serie m
  left join stock_carburant sc on sc.mois = m.mois
  left join stock_gaz_lub sgl on sgl.mois = m.mois
  left join stock_superette ssu on ssu.mois = m.mois
  left join bons b on b.mois = m.mois
  left join solde_clients scl on scl.mois = m.mois
  left join cash_charges cc on cc.mois = m.mois
  left join commandes_en_cours ceg on ceg.mois = m.mois
  left join solde_bancaire sb on sb.mois = m.mois
  order by m.mois;
end;
$function$;

commit;
