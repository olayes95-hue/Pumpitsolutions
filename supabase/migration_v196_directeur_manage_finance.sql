-- ============================================================
--  MIGRATION v196 — Le directeur peut aussi gérer les Charges fixes et valider le loyer
--  (permission manage_finance), au même titre que comptable et admin.
--
--  Demandé par l'utilisateur en creusant qui peut valider le loyer calculé (migration_v195) :
--  seuls comptable et admin avaient manage_finance jusqu'ici — directeur avait déjà
--  view_finance (voit le Point financier) mais pas la main pour agir dessus.
-- ============================================================

begin;

insert into public.role_permissions (role_key, permission_key)
values ('directeur', 'manage_finance')
on conflict do nothing;

commit;
