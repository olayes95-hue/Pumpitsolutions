-- ============================================================
--  MIGRATION v201 — Lot 3 du chantier multi-pays : site vitrine (pumpits.fr).
--
--  vitrine_contenu éclatée en une ligne par pays (comme recommandé par l'audit Phase 0,
--  reporté du Lot 2 à ce lot) — la ligne unique actuelle devient la ligne BJ, valeurs
--  inchangées. v_formules_publiques lit désormais formules_prix_pays (posée au Lot 2,
--  jamais consommée par un écran réel jusqu'ici) au lieu de formules directement.
--  v_pays_publics : vue dédiée accordée à anon (comme v_formules_publiques déjà), plutôt
--  que d'élargir la policy de `pays` lui-même — colonnes publiques seulement.
-- ============================================================

begin;

create view public.v_pays_publics as
select code, nom, statut, devise_symbole, indicatif_telephonique, organisme_controle,
       support, legal, paiement
from public.pays
where statut = 'actif';
grant select on public.v_pays_publics to anon, authenticated;

-- Ordre des colonnes existantes STRICTEMENT préservé (CREATE OR REPLACE VIEW ne permet
-- pas de renommer/réinsérer une colonne en milieu de liste) — pays_code ajoutée à la fin.
create or replace view public.v_formules_publiques as
select f.key, f.label, fpp.prix_mensuel, f.description,
       f.points_forts_vitrine, f.mise_en_avant_vitrine, f.ordre,
       fpp.promo_mensuel, fpp.promo_annuel, fpp.promo_label, fpp.promo_debut, fpp.promo_fin,
       (fpp.promo_debut is not null and fpp.promo_fin is not null
        and current_date >= fpp.promo_debut and current_date <= fpp.promo_fin
        and (fpp.promo_mensuel is not null or fpp.promo_annuel is not null)) as promo_active,
       fpp.pays_code
from public.formules f
join public.formules_prix_pays fpp on fpp.formule = f.key
where f.actif = true
order by f.ordre, fpp.prix_mensuel;

alter table public.vitrine_contenu add column if not exists pays_code text references public.pays(code);
update public.vitrine_contenu set pays_code = 'BJ' where id = 1 and pays_code is null;
-- CHECK(id=1) et la PK sur id empêchaient toute 2e ligne (un futur pays) — pays_code
-- devient la vraie clé. id reste une colonne (identité historique), plus contrainte.
alter table public.vitrine_contenu drop constraint if exists vitrine_contenu_id_check;
alter table public.vitrine_contenu drop constraint if exists vitrine_contenu_pkey;
alter table public.vitrine_contenu add constraint vitrine_contenu_pays_code_key unique (pays_code);

alter table public.demo_requests add column if not exists pays_code text references public.pays(code);

commit;
