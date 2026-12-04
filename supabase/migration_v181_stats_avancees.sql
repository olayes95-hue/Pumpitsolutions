-- ============================================================
--  MIGRATION v181 — Statistiques avancées (admin > Statistiques).
--
--  Demande utilisateur : revenu dans le temps (MRR), conversion
--  essai → payant, performance commerciale, répartition par pays,
--  combien de clients sont en résultat positif/négatif.
--
--  bo_supervision() étendue avec pays/apporte_par (la conversion
--  essai→payant et la répartition par pays se calculent côté front
--  à partir de ce qui est déjà chargé par Stats.jsx — pas de nouvelle
--  fonction pour ça).
--
--  Trois nouvelles fonctions SECURITY DEFINER (même convention que
--  bo_supervision/bo_stations/bo_activite : vérifient elles-mêmes la
--  permission avant de lire) :
--    - bo_mrr_mensuel : revenu facturé réel (factures), mois par mois.
--    - bo_performance_commerciale : clients apportés, revenu, commission
--      due/versée, par commercial.
--    - bo_resultat_organisations : produits/charges/résultat par client
--      pour un mois donné — MÊME formule que le calcul mono-station de
--      Finance.jsx (voir aussi export-financier-mensuel), rejouée par
--      station puis sommée par organisation. Scope visible identique à
--      bo_supervision (agent_scope_visible) : un commercial ne voit que
--      ses propres clients.
--
--  À exécuter dans Supabase > SQL Editor > Run (après v180).
-- ============================================================

begin;

drop function if exists public.bo_supervision();
create function public.bo_supervision()
returns table(id bigint, nom text, formule text, statut text, abonnement_jusqu_au date, essai_jusqu_au date, accessible boolean, code_invitation text, created_at timestamptz, nb_stations bigint, nb_actives_aujourdhui bigint, nb_approuves bigint, nb_en_attente bigint, derniere_activite timestamptz, nb_alertes bigint, nb_factures_impayees bigint, total_factures_impayees numeric, nb_demandes_ouvertes bigint, revenu_mensuel numeric, pays text, apporte_par uuid)
language plpgsql security definer set search_path = public as $$
begin
  if not public.agent_can('supervision') then raise exception 'Permission « supervision » requise.'; end if;
  return query
  select o.id, o.nom, o.formule, o.statut, o.abonnement_jusqu_au, o.essai_jusqu_au, public.organisation_accessible(o),
    o.code_invitation, o.created_at,
    (select count(*) from stations s where s.organisation_id = o.id),
    (select count(distinct sub.station_id) from submissions sub where sub.organisation_id = o.id and sub.report_date = current_date),
    (select count(*) from profiles p where p.organisation_id = o.id and p.approved and p.plateforme_role is null),
    (select count(*) from profiles p where p.organisation_id = o.id and not p.approved and p.plateforme_role is null),
    (select max(sub.created_at) from submissions sub where sub.organisation_id = o.id),
    (select count(*) from notifications n where n.organisation_id = o.id and not n.resolved),
    (select count(*) from factures f where f.organisation_id = o.id and f.statut = 'emise'),
    (select coalesce(sum(f.montant_ttc), 0) from factures f where f.organisation_id = o.id and f.statut = 'emise'),
    (select count(*) from assistance_demandes d where d.organisation_id = o.id and d.statut <> 'resolue'),
    (select coalesce(sum(f.prix_mensuel), 0) from stations s join formules f on f.key = s.formule where s.organisation_id = o.id),
    o.pays, o.apporte_par
  from organisations o
  where public.agent_scope_visible(o.apporte_par)
  order by o.nom;
end; $$;

create or replace function public.bo_mrr_mensuel(p_mois int default 12)
returns table(mois text, montant_ht numeric, montant_ttc numeric, nb_factures bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not agent_can('supervision') then raise exception 'Permission « supervision » requise.'; end if;
  return query
    select to_char(f.date_emission, 'YYYY-MM'), coalesce(sum(f.montant_ht), 0), coalesce(sum(f.montant_ttc), 0), count(*)
    from factures f
    where f.statut in ('emise', 'payee') and f.date_emission >= (current_date - (p_mois || ' months')::interval)
    group by to_char(f.date_emission, 'YYYY-MM')
    order by 1;
end; $$;

create or replace function public.bo_performance_commerciale()
returns table(agent_id uuid, full_name text, nb_clients bigint, revenu_mensuel numeric, total_du numeric, total_verse numeric, solde_du numeric)
language plpgsql security definer set search_path = public as $$
begin
  if not agent_can('agents') then raise exception 'Permission « équipe » requise.'; end if;
  return query
    select p.id, p.full_name,
      (select count(*) from organisations o where o.apporte_par = p.id),
      (select coalesce(sum(fo.prix_mensuel), 0) from organisations o join stations s on s.organisation_id = o.id join formules fo on fo.key = s.formule where o.apporte_par = p.id),
      coalesce(vs.total_du, 0), coalesce(vs.total_verse, 0), coalesce(vs.solde_du, 0)
    from profiles p
    left join v_solde_commission_agent vs on vs.agent_id = p.id
    where p.plateforme_role = 'commercial';
end; $$;

create or replace function public.bo_resultat_organisations(p_mois text default to_char(current_date, 'YYYY-MM'))
returns table(organisation_id bigint, organisation_nom text, pays text, produits numeric, charges numeric, resultat numeric)
language plpgsql security definer set search_path = public as $$
begin
  if not agent_can('supervision') then raise exception 'Permission « supervision » requise.'; end if;
  return query
    with par_station as (
      select
        s.id as station_id, s.organisation_id,
        coalesce((select sum(v.commission_carburant) from v_ventes_mensuelles v where v.station_id = s.id and v.mois = p_mois), 0) as comm_carb,
        coalesce((select sum(cr.commission_gaz + cr.commission_lubrifiant + cr.commission_gaz_promo) from v_commission_reelle_mensuelle cr where cr.station_id = s.id and cr.mois = p_mois), 0) as comm_gaz_lub,
        case when st.superette_commission_reelle
          then coalesce((select sum(cs.commission_superette) from v_commission_superette_mensuelle cs where cs.station_id = s.id and cs.mois = p_mois), 0)
          else coalesce((select sum(v.ventes_superette) from v_ventes_mensuelles v where v.station_id = s.id and v.mois = p_mois), 0) * coalesce(st.taux_superette, 0) / 100
        end as comm_superette,
        coalesce((select sum(c.montant) from charges c where c.station_id = s.id and c.mois = p_mois and c.categorie = 'AUTRES_PRODUITS'), 0) as autres_produits,
        coalesce((select sum(c.montant) from charges c where c.station_id = s.id and c.mois = p_mois and c.categorie not in ('AUTRES_PRODUITS', 'IMPOT_RESULTAT')), 0) as tot_manuel,
        coalesce((select sum(e.montant) from expenses e where e.station_id = s.id and to_char(e.report_date, 'YYYY-MM') = p_mois and e.categorie in ('SBEE', 'CARBURANT')), 0) as tot_auto,
        coalesce((select sum(pe.perte_montant) from v_pertes_mensuelles pe where pe.station_id = s.id and pe.mois = p_mois), 0) as perte_montant,
        coalesce((select sum(cr2.montant) from client_remboursements cr2 where cr2.station_id = s.id and to_char(cr2.report_date, 'YYYY-MM') = p_mois), 0) as remb_clients
      from stations s
      join settings st on st.organisation_id = s.organisation_id
    )
    select o.id, o.nom, o.pays,
      sum(ps.comm_carb + ps.comm_gaz_lub + ps.comm_superette + ps.autres_produits),
      sum(ps.tot_auto + ps.tot_manuel + ps.perte_montant - ps.remb_clients),
      sum(ps.comm_carb + ps.comm_gaz_lub + ps.comm_superette + ps.autres_produits) - sum(ps.tot_auto + ps.tot_manuel + ps.perte_montant - ps.remb_clients)
    from par_station ps
    join organisations o on o.id = ps.organisation_id
    where public.agent_scope_visible(o.apporte_par)
    group by o.id, o.nom, o.pays
    order by 6;
end; $$;

commit;
