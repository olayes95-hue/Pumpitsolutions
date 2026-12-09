-- ============================================================
--  MIGRATION v200 — Lot 2 du chantier multi-pays : prix par pays, planchers, facture
--  (devise + émetteur figés à l'émission).
--
--  plateforme_reglages n'est PAS éclatée en per-pays : la table `pays` (Lot 1) a déjà
--  devise_symbole/taux_tva/essai_jours/essai_formule/legal/support — il suffit de faire
--  lire ces champs par pays aux endroits qui lisaient plateforme_reglages. plateforme_
--  reglages reste en place, inchangée (sert encore de repli si pays_code est absent).
--
--  vitrine_contenu reste hors périmètre (Lot 3, site vitrine).
-- ============================================================

begin;

-- prefixe_facture manquait sur `pays` (Lot 1) — "numérotation par pays" du référentiel du
-- plan. Simple ajout de colonne, cohérent avec le reste de la table.
alter table public.pays add column if not exists prefixe_facture text;
update public.pays set prefixe_facture = 'PI' where code = 'BJ' and prefixe_facture is null;

-- Le Lot 1 avait créé la ligne BJ sans remplir legal/support (restés '{}') — complétés ici
-- avec les vraies valeurs actuelles de plateforme_reglages, pour que pays devienne la
-- vraie source sans dépendre indéfiniment du repli. Aucune valeur inventée.
update public.pays set
  legal = legal || jsonb_strip_nulls(jsonb_build_object(
    'raison_sociale', (select raison_sociale from plateforme_reglages where id = 1),
    'adresse', (select adresse from plateforme_reglages where id = 1),
    'rccm', (select rccm from plateforme_reglages where id = 1),
    'ifu', (select ifu from plateforme_reglages where id = 1),
    'coordonnees_bancaires', (select coordonnees_bancaires from plateforme_reglages where id = 1)
  )),
  support = support || jsonb_strip_nulls(jsonb_build_object(
    'telephone', (select telephone_assistance from plateforme_reglages where id = 1),
    'whatsapp', (select whatsapp_assistance from plateforme_reglages where id = 1),
    'email', (select email from plateforme_reglages where id = 1),
    'horaires', (select horaires_assistance from plateforme_reglages where id = 1)
  ))
where code = 'BJ';

create table public.formules_prix_pays (
  formule text not null references public.formules(key),
  pays_code text not null references public.pays(code),
  prix_mensuel numeric not null check (prix_mensuel >= 0),
  prix_annuel numeric check (prix_annuel >= 0),
  plancher_mensuel numeric not null default 0 check (plancher_mensuel >= 0),
  promo_mensuel numeric check (promo_mensuel >= 0),
  promo_annuel numeric check (promo_annuel >= 0),
  promo_debut date,
  promo_fin date,
  promo_label text,
  primary key (formule, pays_code)
);

-- Refuse un prix sous le plancher, sauf is_platform_admin() (PumpIT peut forcer un
-- ajustement, un futur partenaire jamais) — posé dès la création de la table.
create or replace function public.verifier_plancher_prix_pays()
returns trigger language plpgsql set search_path = public as $$
begin
  if not is_platform_admin() and new.prix_mensuel < new.plancher_mensuel then
    raise exception 'Le prix mensuel (%) ne peut pas être inférieur au plancher (%).', new.prix_mensuel, new.plancher_mensuel;
  end if;
  return new;
end;
$$;

create trigger trg_plancher_prix_pays before insert or update on public.formules_prix_pays
  for each row execute function public.verifier_plancher_prix_pays();

alter table public.formules_prix_pays enable row level security;

create policy p_fpp_sel on public.formules_prix_pays for select
  using (auth.role() = 'authenticated');

create policy p_fpp_write on public.formules_prix_pays for all
  using (agent_can('pays'))
  with check (agent_can('pays'));

-- Seed BJ : reproduction exacte des prix actuels de `formules` — aucun nouveau prix
-- inventé. Plancher = prix actuel (BJ est l'exploitation directe, pas un partenaire ;
-- empêche juste un futur passage sous le prix actuel sans décision explicite).
insert into public.formules_prix_pays (formule, pays_code, prix_mensuel, prix_annuel, plancher_mensuel,
  promo_mensuel, promo_annuel, promo_debut, promo_fin, promo_label)
select key, 'BJ', prix_mensuel, null, prix_mensuel, promo_mensuel, promo_annuel, promo_debut, promo_fin, promo_label
from public.formules
on conflict do nothing;

-- Devise et émetteur manquaient sur factures — TVA déjà figée à l'émission, pas ces deux-là.
alter table public.factures add column if not exists devise_symbole text;
alter table public.factures add column if not exists emetteur_raison_sociale text;

create or replace function public.emettre_facture(p_org bigint, p_debut date, p_mois integer default 1)
returns factures language plpgsql security definer set search_path = public as $$
declare
  o organisations; p pays; r plateforme_reglages; v factures;
  v_lignes jsonb; ht numeric; tva numeric; v_nb bigint;
  v_taux_tva numeric; v_prefixe text; v_raison_sociale text; v_devise text;
begin
  if not public.agent_can('facturation') then raise exception 'Permission « facturation » requise.'; end if;
  if p_mois is null or p_mois < 1 or p_mois > 24 then raise exception 'Nombre de mois invalide (1 à 24).'; end if;
  if p_debut is null then raise exception 'La date de début est obligatoire.'; end if;
  select * into o from organisations where id = p_org;
  if not found then raise exception 'Client inconnu.'; end if;
  select * into r from plateforme_reglages where id = 1;
  if o.pays_code is not null then select * into p from pays where code = o.pays_code; end if;

  -- pays prioritaire si renseigné, repli sur plateforme_reglages/organisations sinon —
  -- identique à la valeur réelle d'aujourd'hui pour Beaurivage/Vedoko (BJ a été semé avec
  -- ces mêmes valeurs), donc aucun changement de comportement pour eux (règle 4).
  v_taux_tva := coalesce(p.taux_tva, r.taux_tva, 0);
  v_prefixe := coalesce(p.prefixe_facture, r.prefixe_facture, 'PI');
  v_raison_sociale := coalesce(p.legal ->> 'raison_sociale', r.raison_sociale);
  v_devise := coalesce(p.devise_symbole, o.devise_symbole, 'F');

  -- Une ligne par offre payante : quantité = stations × mois, prix unitaire = prix mensuel de l'offre.
  select jsonb_agg(jsonb_build_object(
           'designation', 'Abonnement PumpIT ' || x.label || ' : ' || x.noms,
           'quantite', x.n * p_mois, 'prix_unitaire', x.prix, 'montant', x.n * p_mois * x.prix) order by x.ordre, x.label),
         sum(x.n * p_mois * x.prix), sum(x.n)
    into v_lignes, ht, v_nb
  from (
    select f.label, f.ordre, f.prix_mensuel as prix, count(*) as n, string_agg(s.nom, ', ' order by s.nom) as noms
    from stations s join formules f on f.key = s.formule
    where s.organisation_id = p_org and f.prix_mensuel > 0
    group by f.key, f.label, f.ordre, f.prix_mensuel
  ) x;
  if v_lignes is null then raise exception 'Aucune station payante à facturer pour ce client.'; end if;

  tva := round(ht * v_taux_tva / 100);
  insert into factures(numero, organisation_id, periode_debut, periode_fin, formule, designation,
                       quantite, prix_unitaire, montant_ht, taux_tva, montant_tva, montant_ttc, lignes,
                       devise_symbole, emetteur_raison_sociale)
  values (
    v_prefixe || '-' || to_char(current_date, 'YYYY') || '-' || lpad(nextval('facture_numero_seq')::text, 5, '0'),
    p_org, p_debut, (p_debut + make_interval(months => p_mois) - interval '1 day')::date, o.formule,
    'Abonnement PumpIT, ' || v_nb || ' station' || case when v_nb > 1 then 's' else '' end,
    p_mois, ht / p_mois, ht, v_taux_tva, tva, ht + tva, v_lignes,
    v_devise, v_raison_sociale)
  returning * into v;
  return v;
end;
$$;

commit;
