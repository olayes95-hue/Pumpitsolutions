-- Élargit definir_infos_produit_station() (migration_v230) à TOUS les champs gérés par
-- Produits & prix, pas seulement les 4 premiers — confirmé par l'utilisateur : "tout peut
-- différer par station", pas que les prix. nom/categorie restent exclus : ce sont des clés
-- d'identité du produit (changer le nom par station créerait un produit différent, pas une
-- dérogation), modifiables uniquement sur la ligne partagée via le catalogue.
-- CREATE OR REPLACE ne suffit pas ici : ajouter des paramètres en fin de liste change la
-- signature et crée une 2e fonction en double (surcharge ambiguë) au lieu de remplacer la
-- précédente — il faut la supprimer explicitement d'abord (testé : l'appel à 4 arguments
-- nommés échouait ensuite avec "is not unique").
drop function if exists public.definir_infos_produit_station(text, text, bigint, numeric, text, text, numeric, numeric, numeric);

create function public.definir_infos_produit_station(
  p_categorie text, p_nom text, p_station_id bigint,
  p_seuil numeric default null, p_unite text default null,
  p_conditionnement_nom text default null, p_conditionnement_qte numeric default null,
  p_prix_achat numeric default null, p_prix_vente numeric default null,
  p_actif boolean default null, p_ordre integer default null, p_unite_stock text default null,
  p_prix_achat_gros numeric default null, p_consigne_prix numeric default null, p_consigne_prix_achat numeric default null
) returns public.products
language plpgsql
security definer
set search_path to 'public'
as $$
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
      prix_achat, prix_vente, created_by, ordre, unite_stock
    ) values (
      v_shared.organisation_id, v_shared.categorie, v_shared.nom, v_shared.unite, v_shared.seuil,
      v_shared.conditionnement_nom, v_shared.conditionnement_qte, v_shared.prix_achat_gros,
      v_shared.consigne_prix, v_shared.consigne_prix_achat, v_shared.statut, v_shared.actif,
      p_station_id, v_shared.prix_achat, v_shared.prix_vente, auth.uid(), v_shared.ordre, v_shared.unite_stock
    ) returning * into v_row;
  end if;

  update public.products set
    seuil = coalesce(p_seuil, seuil),
    unite = coalesce(p_unite, unite),
    conditionnement_nom = coalesce(p_conditionnement_nom, conditionnement_nom),
    conditionnement_qte = coalesce(p_conditionnement_qte, conditionnement_qte),
    prix_achat = coalesce(p_prix_achat, prix_achat),
    prix_vente = coalesce(p_prix_vente, prix_vente),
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
$$;
grant execute on function public.definir_infos_produit_station(text, text, bigint, numeric, text, text, numeric, numeric, numeric, boolean, integer, text, numeric, numeric, numeric) to authenticated;
