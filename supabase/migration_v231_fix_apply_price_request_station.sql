-- apply_price_request() mettait à jour products.id = new.product_id directement — si ce produit
-- est la ligne PARTAGÉE (cas normal, voir migration_v230), valider une demande de correction de
-- prix pour UNE station changeait le prix pour TOUTES les stations. Corrigé pour cloner-sur-
-- écriture la ligne de new.station_id (déjà présent sur chaque demande), comme
-- definir_infos_produit_station()/completer_produit_manquant_station().
--
-- Testé en transaction annulée : approuver une demande station_id=1 sur le produit partagé crée
-- une ligne propre à la station 1 avec le nouveau prix ; la ligne partagée reste inchangée.
create or replace function public.apply_price_request()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_prod public.products%rowtype;
  v_target_id bigint;
begin
  if new.statut = 'validee' and old.statut is distinct from 'validee' then
    select * into v_prod from public.products where id = new.product_id;

    select id into v_target_id from public.products
      where organisation_id = v_prod.organisation_id and categorie = v_prod.categorie and nom = v_prod.nom
        and station_id is not distinct from new.station_id;
    if v_target_id is null then
      insert into public.products (
        organisation_id, categorie, nom, unite, seuil, conditionnement_nom, conditionnement_qte,
        prix_achat_gros, consigne_prix, consigne_prix_achat, statut, actif, station_id,
        prix_achat, prix_vente, created_by, ordre
      ) values (
        v_prod.organisation_id, v_prod.categorie, v_prod.nom, v_prod.unite, v_prod.seuil,
        v_prod.conditionnement_nom, v_prod.conditionnement_qte, v_prod.prix_achat_gros,
        v_prod.consigne_prix, v_prod.consigne_prix_achat, v_prod.statut, v_prod.actif,
        new.station_id, v_prod.prix_achat, v_prod.prix_vente, new.demande_par, v_prod.ordre
      ) returning id into v_target_id;
    end if;

    if new.champ = 'prix_vente' then update public.products set prix_vente = new.prix_demande where id = v_target_id;
    elsif new.champ = 'consigne_prix' then update public.products set consigne_prix = new.prix_demande where id = v_target_id;
    elsif new.champ = 'consigne_prix_achat' then update public.products set consigne_prix_achat = new.prix_demande where id = v_target_id;
    else update public.products set prix_achat = new.prix_demande where id = v_target_id;
    end if;
  end if;
  return new;
end;
$function$;
