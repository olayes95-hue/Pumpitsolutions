-- ============================================================
--  MIGRATION v204 — Lot 6 (dernier) du chantier multi-pays : redevances.
--
--  pays.redevance_station_mensuelle (Lot 1) et pays.partenaire_id (Lot 1) existent
--  depuis longtemps mais ne sont lus nulle part — ce lot leur donne enfin un usage réel.
--  « Station active » : facturée (une facture emise/payee couvre le mois) et au moins
--  une saisie dans le mois civil — définition du plan, qui n'existait encore nulle part
--  (bo_stations a une fenêtre glissante de 7 jours, bo_supervision ne compte que le jour
--  même, bo_mrr_mensuel ne regarde que les factures).
--
--  Export mensuel automatisé (email, cron) explicitement reporté — aucun partenaire
--  n'existe encore en production pour le recevoir, destinataires non tranchés par le
--  plan. Ce lot construit la vue + l'écran de consultation seulement.
-- ============================================================

begin;

update plateforme_roles set permissions = permissions || array['redevances']
  where key in ('super_admin','admin') and not ('redevances' = any(permissions));
update plateforme_roles set permissions = permissions || array['redevances']
  where key = 'partenaire_admin' and not ('redevances' = any(permissions));

-- Le filtre (agent_can/agent_pays_visible) est écrit DANS la vue, pas laissé à la RLS
-- des tables sous-jacentes : une vue s'exécute par défaut avec les privilèges de son
-- propriétaire sur ces tables (c'est précisément ce qui permet déjà à
-- v_formules_publiques/v_pays_publics de contourner la RLS de formules/pays pour anon),
-- donc sans ce filtre explicite, accorder select sur cette vue à authenticated
-- exposerait les redevances de tous les pays à n'importe quel agent connecté.
create view public.v_redevances_partenaire as
select o.pays_code, p.partenaire_id, m.mois, s.formule,
       count(distinct s.id) as nb_stations_actives,
       p.redevance_station_mensuelle,
       count(distinct s.id) * coalesce(p.redevance_station_mensuelle, 0) as montant_du
from stations s
join organisations o on o.id = s.organisation_id
join pays p on p.code = o.pays_code
join (select distinct station_id, to_char(report_date, 'YYYY-MM') as mois from submissions) m
  on m.station_id = s.id
where agent_can('redevances') and agent_pays_visible(o.pays_code)
  and exists (
    select 1 from factures f where f.organisation_id = o.id and f.statut in ('emise','payee')
      and to_char(f.periode_debut, 'YYYY-MM') <= m.mois and to_char(f.periode_fin, 'YYYY-MM') >= m.mois
  )
group by o.pays_code, p.partenaire_id, m.mois, s.formule, p.redevance_station_mensuelle
order by m.mois desc, o.pays_code, s.formule;

grant select on public.v_redevances_partenaire to authenticated;

commit;
