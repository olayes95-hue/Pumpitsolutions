-- Deux demandes de l'utilisateur sur les produits supérette :
--
-- 1. "normalement les prix sont associés à des fournisseurs, je peux avoir différents prix" —
--    décision retenue : une liste de prix de référence par (produit, fournisseur), indépendante
--    du prix_achat retenu pour la valorisation du stock (les livraisons réelles, table
--    `deliveries`, restent au niveau catégorie, pas produit — inchangées). Nouvelle table
--    product_supplier_prices.
-- 2. "il y a aussi pour la supérette la possibilité de vendre en gros" — décision retenue :
--    bascule manuelle par la vendeuse à la caisse (comme le fait déjà Orders.jsx pour l'achat
--    en gros via prix_achat_gros/conditionnement_qte), pas de seuil de quantité automatique.
--    Nouveau champ products.prix_vente_gros, symétrique de prix_achat_gros déjà existant.

alter table public.products add column if not exists prix_vente_gros numeric;

create table if not exists public.product_supplier_prices (
  id bigint generated always as identity primary key,
  organisation_id bigint not null default current_org_id() references public.organisations(id),
  categorie text not null,
  nom text not null,
  supplier_id bigint not null references public.suppliers(id) on delete cascade,
  prix_achat numeric not null,
  note text,
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now(),
  unique (organisation_id, categorie, nom, supplier_id)
);

create trigger trg_set_organisation before insert on public.product_supplier_prices
  for each row execute function public.set_organisation_id();

alter table public.product_supplier_prices enable row level security;

create policy "p_psp_sel" on public.product_supplier_prices for select
  using (auth.role() = 'authenticated');
create policy "p_psp_all" on public.product_supplier_prices for all
  using (is_admin() or (select my_permissions()) && array['manage_products','manage_suppliers'])
  with check (is_admin() or (select my_permissions()) && array['manage_products','manage_suppliers']);
create policy "tenant_isolation" on public.product_supplier_prices as restrictive
  using (organisation_id = current_org_id()) with check (organisation_id = current_org_id());

grant select, insert, update, delete on public.product_supplier_prices to authenticated;
grant usage, select on sequence public.product_supplier_prices_id_seq to authenticated;

-- definir_infos_produit_station : ajout de p_prix_vente_gros (nouveau paramètre en toute fin de
-- liste pour ne rien réordonner) — DROP d'abord, sinon Postgres crée une 2e surcharge au lieu
-- de remplacer (piège déjà rencontré cette session, migration_v232).
drop function if exists public.definir_infos_produit_station(text, text, bigint, numeric, text, text, numeric, numeric, numeric, boolean, integer, text, numeric, numeric, numeric);

create or replace function public.definir_infos_produit_station(
  p_categorie text, p_nom text, p_station_id bigint,
  p_seuil numeric default null, p_unite text default null,
  p_conditionnement_nom text default null, p_conditionnement_qte numeric default null,
  p_prix_achat numeric default null, p_prix_vente numeric default null,
  p_actif boolean default null, p_ordre integer default null, p_unite_stock text default null,
  p_prix_achat_gros numeric default null, p_consigne_prix numeric default null,
  p_consigne_prix_achat numeric default null, p_prix_vente_gros numeric default null
)
returns public.products
language plpgsql
security definer
set search_path to 'public'
as $function$
declare v_row public.products%rowtype; v_shared public.products%rowtype;
begin
  select * into v_row from public.products
    where organisation_id = current_org_id() and categorie = p_categorie and nom = p_nom and station_id = p_station_id;
  if not found then
    select * into v_shared from public.products
      where organisation_id = current_org_id() and categorie = p_categorie and nom = p_nom and station_id is null;
    if not found then
      raise exception 'Produit introuvable : %/%', p_categorie, p_nom;
    end if;
    insert into public.products (
      organisation_id, categorie, nom, unite, seuil, conditionnement_nom, conditionnement_qte,
      prix_achat_gros, consigne_prix, consigne_prix_achat, statut, actif, station_id,
      prix_achat, prix_vente, prix_vente_gros, created_by, ordre, unite_stock
    ) values (
      v_shared.organisation_id, v_shared.categorie, v_shared.nom, v_shared.unite, v_shared.seuil,
      v_shared.conditionnement_nom, v_shared.conditionnement_qte, v_shared.prix_achat_gros,
      v_shared.consigne_prix, v_shared.consigne_prix_achat, v_shared.statut, v_shared.actif,
      p_station_id, v_shared.prix_achat, v_shared.prix_vente, v_shared.prix_vente_gros, auth.uid(), v_shared.ordre, v_shared.unite_stock
    ) returning * into v_row;
  end if;

  update public.products set
    seuil = coalesce(p_seuil, seuil),
    unite = coalesce(p_unite, unite),
    conditionnement_nom = coalesce(p_conditionnement_nom, conditionnement_nom),
    conditionnement_qte = coalesce(p_conditionnement_qte, conditionnement_qte),
    prix_achat = coalesce(p_prix_achat, prix_achat),
    prix_vente = coalesce(p_prix_vente, prix_vente),
    prix_vente_gros = coalesce(p_prix_vente_gros, prix_vente_gros),
    actif = coalesce(p_actif, actif),
    ordre = coalesce(p_ordre, ordre),
    unite_stock = coalesce(p_unite_stock, unite_stock),
    prix_achat_gros = coalesce(p_prix_achat_gros, prix_achat_gros),
    consigne_prix = coalesce(p_consigne_prix, consigne_prix),
    consigne_prix_achat = coalesce(p_consigne_prix_achat, consigne_prix_achat)
  where id = v_row.id
  returning * into v_row;
  return v_row;
end;
$function$;
