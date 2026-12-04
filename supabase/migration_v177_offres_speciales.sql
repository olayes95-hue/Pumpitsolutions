-- ============================================================
--  MIGRATION v177 — Offres spéciales (promo) par formule, affichées sur le site vitrine.
--
--  Demande utilisateur : pouvoir créer des offres spéciales à l'année
--  ou au mois sur les formules, et les afficher sur la page d'accueil
--  du site vitrine. Portée confirmée avec l'utilisateur : une promo
--  par formule à la fois (prix mensuel et/ou annuel, le temps d'une
--  période donnée) — pas un système de promotions multiples/historisées.
--
--  `promo_active` calculé dans la vue publique (pas recalculé côté
--  site vitrine) : une seule source de vérité pour "la promo est en
--  cours maintenant".
--
--  À exécuter dans Supabase > SQL Editor > Run (après v176).
-- ============================================================

begin;

alter table public.formules
  add column if not exists promo_mensuel numeric check (promo_mensuel is null or promo_mensuel >= 0),
  add column if not exists promo_annuel numeric check (promo_annuel is null or promo_annuel >= 0),
  add column if not exists promo_debut date,
  add column if not exists promo_fin date,
  add column if not exists promo_label text;

create or replace view public.v_formules_publiques as
select key, label, prix_mensuel, description, points_forts_vitrine, mise_en_avant_vitrine, ordre,
  promo_mensuel, promo_annuel, promo_label, promo_debut, promo_fin,
  (promo_debut is not null and promo_fin is not null and current_date between promo_debut and promo_fin
    and (promo_mensuel is not null or promo_annuel is not null)) as promo_active
from formules
where actif = true
order by ordre, prix_mensuel;

commit;
