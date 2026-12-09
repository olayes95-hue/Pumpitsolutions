-- ============================================================
--  MIGRATION v205 — Lot 7 (correctif) : finir le bootstrap pays ↔ partenaire.
--
--  Révélé en activant un 2e pays réel (Niger) et en créant un vrai partenaire_admin :
--  create_organisation casse dès 2 pays actifs (aucun champ pour préciser lequel),
--  le partenaire créé a agent_pays vide (aucun écran pour le renseigner), le Niger n'a
--  aucune ligne formules_prix_pays (les RPC partenaire ne font qu'UPDATE, jamais INSERT).
-- ============================================================

begin;

-- 1. Rattrapage pour tout pays déjà créé sans formules_prix_pays (le Niger aujourd'hui),
--    puis seed automatique pour chaque futur pays — pas une étape manuelle à oublier.
insert into formules_prix_pays (formule, pays_code, prix_mensuel, plancher_mensuel)
select f.key, p.code, f.prix_mensuel, f.prix_mensuel
from pays p cross join formules f
where f.actif and not exists (select 1 from formules_prix_pays fpp where fpp.pays_code = p.code and fpp.formule = f.key);

create or replace function public.seed_formules_prix_pays() returns trigger
language plpgsql security definer set search_path to 'public'
as $function$
begin
  insert into formules_prix_pays (formule, pays_code, prix_mensuel, plancher_mensuel)
  select f.key, new.code, f.prix_mensuel, f.prix_mensuel from formules f where f.actif
  on conflict do nothing;
  return new;
end; $function$;
create trigger trg_seed_formules_prix_pays after insert on pays
  for each row execute function public.seed_formules_prix_pays();

-- 2. pays.partenaire_id -> agent_pays : ajoute (ne retire jamais) la ligne correspondante
--    quand on désigne un partenaire responsable d'un pays, pour que l'attribution de
--    visibilité (agent_pays) ne dépende pas d'un second geste manuel oublié.
create or replace function public.sync_agent_pays_partenaire() returns trigger
language plpgsql security definer set search_path to 'public'
as $function$
begin
  if new.partenaire_id is not null and new.partenaire_id is distinct from old.partenaire_id then
    insert into agent_pays (agent_id, pays_code) values (new.partenaire_id, new.code) on conflict do nothing;
  end if;
  return new;
end; $function$;
create trigger trg_sync_agent_pays_partenaire after update of partenaire_id on pays
  for each row execute function public.sync_agent_pays_partenaire();

-- 3. PumpIT doit aussi pouvoir régler les prix/paramètres d'un pays avant ou sans
--    partenaire rattaché (aujourd'hui seul agent_can('parametres_pays'), jamais donné à
--    super_admin/admin, pouvait le faire) — même logique que la permission 'pays',
--    déjà donnée identiquement aux deux rôles depuis le Lot 1.
update plateforme_roles set permissions = permissions || array['parametres_pays']
  where key in ('super_admin','admin') and not ('parametres_pays' = any(permissions));

create or replace function public.partenaire_modifier_prix(
  p_pays_code text, p_formule text, p_prix_mensuel numeric,
  p_promo_mensuel numeric default null, p_promo_annuel numeric default null,
  p_promo_debut date default null, p_promo_fin date default null, p_promo_label text default null
) returns formules_prix_pays
language plpgsql security definer set search_path to 'public'
as $function$
declare v formules_prix_pays; v_plancher numeric;
begin
  if not ((public.agent_can('parametres_pays') or public.agent_can('pays')) and public.agent_pays_visible(p_pays_code)) then
    raise exception 'Permission « paramètres du pays » requise pour %.', p_pays_code;
  end if;
  select plancher_mensuel into v_plancher from formules_prix_pays where formule = p_formule and pays_code = p_pays_code;
  if not found then raise exception 'Offre/pays inconnu.'; end if;
  if p_prix_mensuel < v_plancher then raise exception 'Le prix (%) ne peut pas être sous le plancher (%).', p_prix_mensuel, v_plancher; end if;
  update formules_prix_pays set
    prix_mensuel = p_prix_mensuel, promo_mensuel = p_promo_mensuel, promo_annuel = p_promo_annuel,
    promo_debut = p_promo_debut, promo_fin = p_promo_fin, promo_label = p_promo_label
  where formule = p_formule and pays_code = p_pays_code
  returning * into v;
  return v;
end; $function$;

create or replace function public.partenaire_modifier_pays(
  p_pays_code text, p_frais_mise_en_service numeric, p_support jsonb, p_paiement jsonb
) returns pays
language plpgsql security definer set search_path to 'public'
as $function$
declare v pays;
begin
  if not ((public.agent_can('parametres_pays') or public.agent_can('pays')) and public.agent_pays_visible(p_pays_code)) then
    raise exception 'Permission « paramètres du pays » requise pour %.', p_pays_code;
  end if;
  update pays set frais_mise_en_service = p_frais_mise_en_service, support = p_support, paiement = p_paiement
  where code = p_pays_code
  returning * into v;
  if not found then raise exception 'Pays inconnu : %', p_pays_code; end if;
  return v;
end; $function$;

commit;
