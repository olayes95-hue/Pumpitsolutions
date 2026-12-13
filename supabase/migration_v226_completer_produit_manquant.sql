-- Permet à n'importe quel utilisateur authentifié (vendeuse incluse, sans manage_products) de
-- compléter les infos de base manquantes d'un produit existant (seuil, unité, conditionnement,
-- prix) DEPUIS SON INTERFACE — jamais d'écraser une valeur déjà renseignée (RLS products
-- réserve l'UPDATE à is_admin()/manage_products ; cette fonction security definer ne comble
-- que les trous, elle ne remplace jamais une valeur existante). Demande explicite de
-- l'utilisateur : "elle doit pouvoir les renseigner depuis son interface afin que ça puisse
-- peupler la base".
--
-- Testé en transaction annulée, sous une session vendeuse réelle : comble bien seuil=0,
-- prix_achat/prix_vente/conditionnement nuls ; un second appel avec des valeurs différentes ne
-- modifie plus aucun des champs déjà remplis au premier appel.
create or replace function public.completer_produit_manquant(
  p_product_id bigint,
  p_seuil numeric default null,
  p_unite text default null,
  p_conditionnement_nom text default null,
  p_conditionnement_qte numeric default null,
  p_prix_achat numeric default null,
  p_prix_vente numeric default null
) returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update public.products set
    seuil = case when (seuil is null or seuil = 0) and p_seuil is not null then p_seuil else seuil end,
    unite = case when unite is null and p_unite is not null then p_unite else unite end,
    conditionnement_nom = case when conditionnement_nom is null and p_conditionnement_nom is not null then p_conditionnement_nom else conditionnement_nom end,
    conditionnement_qte = case when conditionnement_qte is null and p_conditionnement_qte is not null then p_conditionnement_qte else conditionnement_qte end,
    prix_achat = case when prix_achat is null and p_prix_achat is not null then p_prix_achat else prix_achat end,
    prix_vente = case when prix_vente is null and p_prix_vente is not null then p_prix_vente else prix_vente end
  where id = p_product_id and organisation_id = current_org_id();
end;
$$;

grant execute on function public.completer_produit_manquant(bigint, numeric, text, text, numeric, numeric, numeric) to authenticated;
