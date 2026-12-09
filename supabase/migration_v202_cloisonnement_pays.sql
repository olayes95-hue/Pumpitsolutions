-- ============================================================
--  MIGRATION v202 — Lot 4 du chantier multi-pays : cloisonnement par pays du
--  back-office (agent_pays, agent_pays_visible, rôles partenaires, extension des
--  fonctions bo_* concernées et des policies).
--
--  Règle centrale de ce lot : agent_pays_visible() s'AJOUTE à chaque filtre de portée
--  existant (agent_scope_visible, agent_can('assistance')/('demos')), il ne le remplace
--  jamais. Pour tout rôle qui n'est pas un partenaire_*, agent_pays_visible() renvoie
--  toujours true — donc super_admin/admin/commercial/support/comptable gardent
--  EXACTEMENT leur comportement actuel ; seul un futur rôle partenaire_* est
--  réellement restreint à ses pays (via la table agent_pays, vide aujourd'hui).
--
--  Volontairement HORS de ce lot (reporté au Lot 5, voir docs/PLAN_MULTI_PAYS_PARTENAIRE.md) :
--  bo_agents/bo_commerciaux/bo_performance_commerciale (suivi d'équipe partenaire —
--  décision prise avec l'utilisateur) ; écriture sur pays/formules_prix_pays/
--  vitrine_contenu/factures par un partenaire (aucune permission 'pays'/'facturation'
--  donnée aux rôles partenaire_* ici, pour ne pas mélanger avec l'écran "Pays" réservé
--  à PumpIT ni ouvrir la facturation avant que Lot 5 en précise le besoin exact).
--  ocr-bordereau et la lecture de assistance_messages ne sont pas touchées : vérifiées,
--  elles ne dépendent que de is_platform_admin()/current_org_id(), jamais vrai pour un
--  partenaire ni aujourd'hui pour support/comptable (aucune régression possible, aucun
--  nouvel accès à cloisonner).
--
--  admin-create-agent (Edge Function) n'est PAS modifiée dans ce lot, contrairement à ce
--  que le plan envisageait : vérifié à l'implémentation — elle exige déjà agent_can('agents')
--  en tout premier contrôle, et agent_definir() (son chemin "compte existant") fait de même.
--  Aucun rôle partenaire_* ne reçoit la permission 'agents' ici (même raison que pour
--  'pays' : elle donnerait aussi accès à bo_agents()/l'équipe PumpIT globale). Un
--  partenaire ne peut donc pas encore atteindre cette fonction du tout — la restreindre
--  n'aurait rien à restreindre. La création d'une équipe partenaire est, de fait, la même
--  question que bo_agents/bo_commerciaux/bo_performance_commerciale : reportée au Lot 5,
--  qui devra introduire sa propre permission dédiée plutôt que réutiliser 'agents'.
-- ============================================================

begin;

-- 1. agent_pays + agent_pays_visible() --------------------------------------------

create table public.agent_pays (
  agent_id uuid not null references public.profiles(id),
  pays_code text not null references public.pays(code),
  primary key (agent_id, pays_code)
);
alter table public.agent_pays enable row level security;
create policy p_agent_pays_sel on public.agent_pays for select
  using (public.agent_can('agents') or agent_id = auth.uid());
create policy p_agent_pays_write on public.agent_pays for all
  using (public.is_platform_admin()) with check (public.is_platform_admin());

create or replace function public.agent_pays_visible(p_pays_code text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select case
    when public.is_platform_admin() then true
    when (select plateforme_role from public.profiles where id = auth.uid()) not like 'partenaire\_%' then true
    else exists (select 1 from public.agent_pays ap where ap.agent_id = auth.uid() and ap.pays_code = p_pays_code)
  end
$$;
revoke execute on function public.agent_pays_visible(text) from anon;

-- 2. Rôles partenaires --------------------------------------------------------------
-- Permissions identiques à commercial/support existants, jamais 'pays'/'facturation'/
-- 'agents'/'reglages'/'offres' — ces privilèges restent hors de portée d'un partenaire
-- dans ce lot (voir en-tête).

insert into public.plateforme_roles (key, label, description, permissions, ordre) values
  ('partenaire_admin', 'Partenaire — administrateur',
    'Gère les clients, démos et l''assistance de ses pays, ainsi que son équipe partenaire (Lot 5).',
    array['supervision','clients','demos','assistance','ouvrir_client'], 5),
  ('partenaire_commercial', 'Partenaire — commercial',
    'Crée les clients et gère les essais et démos de ses pays.',
    array['supervision','clients','demos'], 6),
  ('partenaire_support', 'Partenaire — support',
    'Répond aux demandes d''assistance des clients de ses pays.',
    array['supervision','assistance','ouvrir_client'], 7)
on conflict (key) do nothing;

-- 3. Fonctions bo_* (5 sur 8 — bo_agents/bo_commerciaux/bo_performance_commerciale
--    reportées au Lot 5, décision prise avec l'utilisateur) -----------------------

create or replace function public.bo_activite(p_jours integer default 30)
 returns table(jour date, nb_saisies bigint, nb_stations bigint, nb_organisations bigint)
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not public.agent_can('supervision') then raise exception 'Permission « supervision » requise.'; end if;
  return query
  select d::date,
    (select count(*) from submissions sub join organisations o on o.id = sub.organisation_id
       where sub.report_date = d::date and public.agent_scope_visible(o.apporte_par) and public.agent_pays_visible(o.pays_code)),
    (select count(distinct sub.station_id) from submissions sub join organisations o on o.id = sub.organisation_id
       where sub.report_date = d::date and public.agent_scope_visible(o.apporte_par) and public.agent_pays_visible(o.pays_code)),
    (select count(distinct sub.organisation_id) from submissions sub join organisations o on o.id = sub.organisation_id
       where sub.report_date = d::date and public.agent_scope_visible(o.apporte_par) and public.agent_pays_visible(o.pays_code))
  from generate_series(current_date - (greatest(least(coalesce(p_jours, 30), 365), 1) - 1), current_date, interval '1 day') d
  order by 1;
end; $function$;

create or replace function public.bo_resultat_organisations(p_mois text default to_char(current_date::timestamp with time zone, 'YYYY-MM'::text))
 returns table(organisation_id bigint, organisation_nom text, pays text, produits numeric, charges numeric, resultat numeric)
 language plpgsql security definer set search_path to 'public'
as $function$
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
        coalesce((select sum(e.montant) from expenses e where e.station_id = s.id and to_char(e.report_date, 'YYYY-MM') = p_mois and e.categorie != 'SUPERETTE'), 0) as tot_auto,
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
    where public.agent_scope_visible(o.apporte_par) and public.agent_pays_visible(o.pays_code)
    group by o.id, o.nom, o.pays
    order by 6;
end; $function$;

create or replace function public.bo_stations()
 returns table(station_id bigint, station_nom text, organisation_id bigint, organisation_nom text, derniere timestamp with time zone, n7 bigint, etat text, formule text, prix_mensuel numeric)
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not public.agent_can('supervision') then raise exception 'Permission « supervision » requise.'; end if;
  return query
  select s.id, s.nom, o.id, o.nom, x.derniere, coalesce(x.n7, 0),
    case when x.aujourdhui then 'a_jour'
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
end; $function$;

create or replace function public.bo_supervision()
 returns table(id bigint, nom text, formule text, statut text, abonnement_jusqu_au date, essai_jusqu_au date, accessible boolean, code_invitation text, created_at timestamp with time zone, nb_stations bigint, nb_actives_aujourdhui bigint, nb_approuves bigint, nb_en_attente bigint, derniere_activite timestamp with time zone, nb_alertes bigint, nb_factures_impayees bigint, total_factures_impayees numeric, nb_demandes_ouvertes bigint, revenu_mensuel numeric, pays text, apporte_par uuid)
 language plpgsql security definer set search_path to 'public'
as $function$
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
  where public.agent_scope_visible(o.apporte_par) and public.agent_pays_visible(o.pays_code)
  order by o.nom;
end; $function$;

-- bo_mrr_mensuel n'avait AUCUN filtre de portée (ni agent_scope_visible, ni jointure
-- organisations) — écart pré-existant indépendant du pays, corrigé ici en même temps
-- puisqu'il faut de toute façon ajouter la jointure pour le filtre pays.
create or replace function public.bo_mrr_mensuel(p_mois integer default 12)
 returns table(mois text, montant_ht numeric, montant_ttc numeric, nb_factures bigint)
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  if not agent_can('supervision') then raise exception 'Permission « supervision » requise.'; end if;
  return query
    select to_char(f.date_emission, 'YYYY-MM'), coalesce(sum(f.montant_ht), 0), coalesce(sum(f.montant_ttc), 0), count(*)
    from factures f
    join organisations o on o.id = f.organisation_id
    where f.statut in ('emise', 'payee') and f.date_emission >= (current_date - (p_mois || ' months')::interval)
      and public.agent_scope_visible(o.apporte_par) and public.agent_pays_visible(o.pays_code)
    group by to_char(f.date_emission, 'YYYY-MM')
    order by 1;
end; $function$;

-- 4. RLS -----------------------------------------------------------------------------

alter policy p_org_sel on public.organisations
  using ((id = my_organisation_id()) or (agent_scope_visible(apporte_par) and agent_pays_visible(pays_code)));
alter policy p_org_write on public.organisations
  using (agent_can('clients') and agent_scope_visible(apporte_par) and agent_pays_visible(pays_code))
  with check (agent_can('clients') and agent_scope_visible(apporte_par) and agent_pays_visible(pays_code));

alter policy p_demo_requests_sel on public.demo_requests
  using (agent_can('demos') and agent_pays_visible(pays_code));
alter policy p_demo_requests_upd on public.demo_requests
  using (agent_can('demos') and agent_pays_visible(pays_code))
  with check (agent_can('demos') and agent_pays_visible(pays_code));

alter policy p_assistance_demandes_sel on public.assistance_demandes
  using (
    (agent_can('assistance') and agent_pays_visible((select o.pays_code from organisations o where o.id = assistance_demandes.organisation_id)))
    or (organisation_id = my_organisation_id() and (created_by = auth.uid() or is_admin()))
  );

-- assistance_role() est le vrai point de passage pour agir sur une demande
-- (assistance_envoyer/assistance_statut/assistance_marquer_lu en dépendent tous) —
-- c'est lui qui portait agent_can('assistance') sans aucune portée jusqu'ici.
create or replace function public.assistance_role(p_demande bigint)
returns text language sql stable security definer set search_path to 'public'
as $function$
  select case
    when public.agent_can('assistance') and public.agent_pays_visible(o.pays_code) then 'plateforme'
    when d.organisation_id = public.my_organisation_id()
         and (d.created_by = auth.uid() or public.is_admin())
         and exists (select 1 from profiles p where p.id = auth.uid() and p.approved) then 'client'
  end
  from assistance_demandes d join organisations o on o.id = d.organisation_id where d.id = p_demande;
$function$;

commit;
