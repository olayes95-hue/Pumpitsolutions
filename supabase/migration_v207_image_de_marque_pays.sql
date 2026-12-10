-- ============================================================
--  MIGRATION v207 — Lot 9 du chantier multi-pays : image de marque par pays.
--
--  2 couleurs de base (le reste de la palette est dérivé à l'affichage, voir
--  src/lib/theme.js dans pumpit-app et pumpit-vitrine) + 2 logos (chemins dans le
--  bucket Storage "vitrine", déjà public, déjà utilisé pour les photos de
--  vitrine_contenu). Défauts = valeurs actuelles codées en dur : zéro changement
--  visuel pour le Bénin tant que personne ne les modifie (voir appliquerTheme(), qui
--  n'applique RIEN quand les couleurs sont à ces valeurs par défaut).
-- ============================================================

begin;

alter table public.pays
  add column if not exists couleur_primaire text not null default '#00C26A',
  add column if not exists couleur_sombre text not null default '#0B1F17',
  add column if not exists logo_principal text,
  add column if not exists logo_inverse text;

create or replace view public.v_pays_publics as
select code, nom, statut, devise_symbole, indicatif_telephonique, organisme_controle,
       support, legal, paiement, couleur_primaire, couleur_sombre, logo_principal, logo_inverse
from public.pays
where statut = 'actif';
grant select on public.v_pays_publics to anon, authenticated;

commit;
