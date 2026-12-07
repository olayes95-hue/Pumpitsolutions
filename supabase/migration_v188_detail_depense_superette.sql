-- ============================================================
--  MIGRATION v188 — Détail vendeuse des dépenses supérette (Vedoko).
--
--  Le gérant saisit une dépense SUPERETTE comme un montant global (ex. "150 000 F achats
--  supérette"), sans dire quels articles ont été achetés. Cette migration ajoute la table où
--  la vendeuse peut détailler cette dépense après coup (article, quantité, prix) jusqu'à
--  retomber sur le total déclaré, et la RPC qui enregistre ce détail + le mouvement de stock
--  "reçu" correspondant en une seule transaction.
--
--  Clé naturelle (station_id, report_date), PAS de FK vers expenses.id : enregistrer_saisie_jour
--  fait un delete+reinsert complet des lignes `expenses` du jour à CHAQUE sauvegarde du gérant
--  (vérifié dans son corps SQL), donc expenses.id n'est pas stable — une FK se serait cassée
--  silencieusement à la prochaine saisie du gérant pour ce jour-là. Le total à détailler est
--  recalculé à la volée (sum(expenses.montant) where categorie='SUPERETTE' pour ce couple
--  station/date), comme le reste du schéma le fait déjà (daily_reports, superette_sales,
--  deliveries utilisent cette même clé naturelle).
--
--  SECURITY DEFINER (pas invoker) avec vérification explicite p_station_id = my_station() :
--  en creusant le pattern existant, enregistrer_vente_superette_jour (migration_v122) est
--  SECURITY INVOKER et fait un delete sur stock_movements — or la policy p_mvt_del de cette
--  table est `using (is_admin())`, donc pour une vendeuse (non-admin) ce delete ne supprime
--  silencieusement RIEN (RLS le bloque, sans erreur) avant de réinsérer : un bug latent de
--  doublons à chaque resoumission du même jour (aucun doublon trouvé en prod aujourd'hui,
--  probablement parce que personne n'a encore resoumis le même jour deux fois — pas corrigé
--  ici, hors périmètre de cette migration, à signaler séparément). Pour éviter de reproduire
--  ce même piège ici, cette RPC suit plutôt le pattern de enregistrer_saisie_jour (SECURITY
--  DEFINER + vérification manuelle d'autorisation en première ligne du corps de fonction).
-- ============================================================

begin;

create table if not exists public.superette_depense_lignes (
  id bigint generated always as identity primary key,
  station_id bigint not null references public.stations(id),
  report_date date not null,
  product_id bigint references public.products(id),
  nom text not null,
  quantite numeric not null default 0,
  prix_unitaire numeric not null default 0,
  montant numeric not null default 0,
  organisation_id bigint not null default public.current_org_id(),
  created_by uuid references public.profiles(id),
  created_at timestamptz default now()
);

create index if not exists idx_sdl_station_date on public.superette_depense_lignes(station_id, report_date);

create trigger trg_set_organisation before insert on public.superette_depense_lignes
  for each row execute function public.set_organisation_id();

alter table public.superette_depense_lignes enable row level security;

-- Même forme que les policies de stock_movements (migration_v23 + migration_v170) : lecture
-- élargie aux rôles multi-station avec permission de supervision, écriture restreinte à sa
-- propre station (ou admin). Les écritures réelles passent par la RPC ci-dessous (SECURITY
-- DEFINER, qui ne dépend pas de ces policies), ces policies ne servent que de filet pour tout
-- accès direct à la table.
create policy p_sdl_sel on public.superette_depense_lignes for select
  using (public.is_admin() or station_id = public.my_station()
    or (array[station_id] && public.my_accessible_stations()
        and (public.has_permission('view_stock') or public.has_permission('view_dashboard') or public.has_permission('view_finance'))));

create policy p_sdl_ins on public.superette_depense_lignes for insert
  with check (auth.role() = 'authenticated' and (public.is_admin() or station_id = public.my_station()));

create policy p_sdl_del on public.superette_depense_lignes for delete
  using (public.is_admin() or station_id = public.my_station());

create policy tenant_isolation on public.superette_depense_lignes as restrictive for all
  using (organisation_id = public.current_org_id())
  with check (organisation_id = public.current_org_id());

create or replace function public.detailler_depense_superette(
  p_station_id bigint, p_report_date date, p_lignes jsonb
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (is_admin() or p_station_id = my_station()) then
    raise exception 'Non autorisé : vous ne pouvez pas détailler une dépense pour cette station.';
  end if;

  delete from public.superette_depense_lignes
    where station_id = p_station_id and report_date = p_report_date;
  insert into public.superette_depense_lignes
    (station_id, report_date, product_id, nom, quantite, prix_unitaire, montant, created_by)
  select p_station_id, p_report_date, x.product_id, x.nom, x.quantite, x.prix_unitaire, x.montant, auth.uid()
  from jsonb_to_recordset(p_lignes) as x(product_id bigint, nom text, quantite numeric, prix_unitaire numeric, montant numeric);

  -- Ref distinct de "saisie-vendeuse-{date}" (son champ "reçu" habituel) pour que ni l'un ni
  -- l'autre ne s'écrasent — les deux mécanismes coexistent, au risque assumé de double
  -- comptage si la vendeuse remplit les deux pour le même achat (expliqué côté UI).
  delete from public.stock_movements
    where station_id = p_station_id and categorie = 'superette'
      and ref = 'detail-depense-' || p_report_date::text;
  insert into public.stock_movements
    (station_id, categorie, type, source, produit, quantite, note, ref, date_mouvement, created_by)
  select p_station_id, 'superette', 'entree', 'achat', x.nom, x.quantite,
    'Détail dépense supérette (chef de poste)', 'detail-depense-' || p_report_date::text, p_report_date, auth.uid()
  from jsonb_to_recordset(p_lignes) as x(product_id bigint, nom text, quantite numeric, prix_unitaire numeric, montant numeric)
  where x.quantite > 0;
end;
$$;

revoke execute on function public.detailler_depense_superette(bigint, date, jsonb) from anon;

commit;
