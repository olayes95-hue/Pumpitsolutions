-- ============================================================
--  MIGRATION v192 — Lot 1 du chantier multi-pays : référentiel pays.
--
--  Table de référence pays, organisations.pays_code, migration des données existantes,
--  nouvelle permission 'pays' (super_admin + admin) pour l'écran admin dédié.
--
--  Table de référence globale (comme organisations/plateforme_reglages/formules/
--  plateforme_roles) : pas de policy tenant_isolation.
--
--  Numéro v192 et non v191 : migration_v191_drop_lubrifiant_types.sql existe déjà sur une
--  branche non fusionnée au moment de l'écriture de celle-ci.
-- ============================================================

begin;

create table public.pays (
  code text primary key,                 -- 'BJ', 'BF', 'NE'
  nom text not null,
  statut text not null default 'en_preparation' check (statut in ('actif','en_preparation','inactif')),
  fuseau_horaire text,
  indicatif_telephonique text,
  devise_symbole text not null default 'F',
  taux_tva numeric not null default 0,
  taux_impot_resultat_defaut numeric not null default 0.001,
  essai_jours integer not null default 30,
  essai_formule text references public.formules(key),
  frais_mise_en_service numeric default 0,
  support jsonb not null default '{}',      -- {telephone, whatsapp, email, horaires}
  paiement jsonb not null default '[]',     -- moyens de paiement acceptés
  legal jsonb not null default '{}',        -- {raison_sociale, rccm, ifu, adresse, cgu_url}
  organisme_controle text,                  -- remplace "ANM" codé en dur (câblage : Lot 2+)
  partenaire_id uuid references public.profiles(id),  -- null = direct PumpIT (Lot 4+)
  redevance_station_mensuelle numeric default 0,
  created_at timestamptz not null default now()
);

alter table public.organisations add column if not exists pays_code text references public.pays(code);

alter table public.pays enable row level security;

create policy p_pays_sel on public.pays for select
  using (auth.role() = 'authenticated');

create policy p_pays_write on public.pays for all
  using (agent_can('pays'))
  with check (agent_can('pays'));

update public.plateforme_roles set permissions = array_append(permissions, 'pays')
  where key in ('super_admin', 'admin') and not ('pays' = any(permissions));

-- Seed Bénin : valeurs réelles reprises de plateforme_reglages (taux_tva, essai_jours) et
-- des valeurs codées en dur trouvées dans le code (ANM dans Inspections.jsx, +229 en
-- placeholder) — aucune valeur inventée.
insert into public.pays (code, nom, statut, fuseau_horaire, indicatif_telephonique, devise_symbole,
  taux_tva, taux_impot_resultat_defaut, essai_jours, frais_mise_en_service, organisme_controle)
values ('BJ', 'Bénin', 'actif', 'Africa/Porto-Novo', '+229', 'F', 0, 0.001, 30, 0, 'ANM')
on conflict (code) do nothing;

-- organisations.pays reste en place, inchangée, en lecture seule (règle 4).
update public.organisations set pays_code = 'BJ' where pays = 'Bénin' and pays_code is null;

commit;
