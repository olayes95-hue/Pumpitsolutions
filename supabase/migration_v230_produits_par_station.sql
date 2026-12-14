-- Permet à chaque station d'avoir son propre prix (et ses propres autres infos) pour un même
-- produit — demande explicite de l'utilisateur ("on peut ne pas avoir les mêmes prix pour les
-- deux stations, ni prix d'achat ni prix de vente"). Approche "défaut partagé + dérogation"
-- (confirmée par l'utilisateur) : pas de migration de données risquée — les produits existants
-- restent station_id NULL (partagés par toutes les stations) ; une station qui veut un prix (ou
-- toute autre info) différent obtient SA PROPRE ligne (station_id renseigné), clonée de la ligne
-- partagée au moment où elle en a besoin, via la RPC ci-dessous plutôt qu'un UPDATE direct qui
-- aurait sinon changé le prix pour TOUTES les stations.
--
-- NULLS NOT DISTINCT (PG17) : un seul produit partagé par nom+catégorie reste possible (comme
-- avant), mais chaque station peut en plus avoir SA ligne propre — testé en transaction annulée
-- avant application : partagé + 1 station coexistent, un 2e partagé est bien rejeté.
alter table public.products drop constraint products_org_categorie_nom_key;
alter table public.products add constraint products_org_categorie_nom_station_key unique nulls not distinct (organisation_id, categorie, nom, station_id);

-- Donne à une station sa propre ligne produit si elle n'en a pas encore (clonée de la ligne
-- partagée), puis applique les champs fournis (non nuls) dessus. Si la station a déjà sa
-- propre ligne, les champs sont simplement mis à jour dessus — jamais sur la ligne partagée,
-- qui reste inchangée pour les autres stations.
create or replace function public.definir_infos_produit_station(
  p_categorie text, p_nom text, p_station_id bigint,
  p_seuil numeric default null, p_unite text default null,
  p_conditionnement_nom text default null, p_conditionnement_qte numeric default null,
  p_prix_achat numeric default null, p_prix_vente numeric default null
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
      prix_achat, prix_vente, created_by, ordre
    ) values (
      v_shared.organisation_id, v_shared.categorie, v_shared.nom, v_shared.unite, v_shared.seuil,
      v_shared.conditionnement_nom, v_shared.conditionnement_qte, v_shared.prix_achat_gros,
      v_shared.consigne_prix, v_shared.consigne_prix_achat, v_shared.statut, v_shared.actif,
      p_station_id, v_shared.prix_achat, v_shared.prix_vente, auth.uid(), v_shared.ordre
    ) returning * into v_row;
  end if;

  update public.products set
    seuil = coalesce(p_seuil, seuil),
    unite = coalesce(p_unite, unite),
    conditionnement_nom = coalesce(p_conditionnement_nom, conditionnement_nom),
    conditionnement_qte = coalesce(p_conditionnement_qte, conditionnement_qte),
    prix_achat = coalesce(p_prix_achat, prix_achat),
    prix_vente = coalesce(p_prix_vente, prix_vente)
  where id = v_row.id
  returning * into v_row;
  return v_row;
end;
$$;
grant execute on function public.definir_infos_produit_station(text, text, bigint, numeric, text, text, numeric, numeric, numeric) to authenticated;

-- Même principe que completer_produit_manquant (migration_v226), mais station-aware : ne comble
-- que les trous de LA LIGNE DE CETTE STATION (clonée si besoin), jamais de la ligne partagée.
create or replace function public.completer_produit_manquant_station(
  p_categorie text, p_nom text, p_station_id bigint,
  p_seuil numeric default null, p_unite text default null,
  p_conditionnement_nom text default null, p_conditionnement_qte numeric default null,
  p_prix_achat numeric default null, p_prix_vente numeric default null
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
    -- Rien à cloner si la ligne partagée n'a elle-même aucun trou à combler pour cette station.
    insert into public.products (
      organisation_id, categorie, nom, unite, seuil, conditionnement_nom, conditionnement_qte,
      prix_achat_gros, consigne_prix, consigne_prix_achat, statut, actif, station_id,
      prix_achat, prix_vente, created_by, ordre
    ) values (
      v_shared.organisation_id, v_shared.categorie, v_shared.nom, v_shared.unite, v_shared.seuil,
      v_shared.conditionnement_nom, v_shared.conditionnement_qte, v_shared.prix_achat_gros,
      v_shared.consigne_prix, v_shared.consigne_prix_achat, v_shared.statut, v_shared.actif,
      p_station_id, v_shared.prix_achat, v_shared.prix_vente, auth.uid(), v_shared.ordre
    ) returning * into v_row;
  end if;

  update public.products set
    seuil = case when (seuil is null or seuil = 0) and p_seuil is not null then p_seuil else seuil end,
    unite = case when unite is null and p_unite is not null then p_unite else unite end,
    conditionnement_nom = case when conditionnement_nom is null and p_conditionnement_nom is not null then p_conditionnement_nom else conditionnement_nom end,
    conditionnement_qte = case when conditionnement_qte is null and p_conditionnement_qte is not null then p_conditionnement_qte else conditionnement_qte end,
    prix_achat = case when prix_achat is null and p_prix_achat is not null then p_prix_achat else prix_achat end,
    prix_vente = case when prix_vente is null and p_prix_vente is not null then p_prix_vente else prix_vente end
  where id = v_row.id
  returning * into v_row;
  return v_row;
end;
$$;
grant execute on function public.completer_produit_manquant_station(text, text, bigint, numeric, text, text, numeric, numeric, numeric) to authenticated;
