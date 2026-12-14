-- Ajoute l'attribution par station à l'historique des prix — demande explicite de
-- l'utilisateur, suite de la migration_v230 (produits par station) : un changement de prix
-- enregistré via products.station_id (ligne propre à une station, ou NULL = ligne partagée)
-- n'était jusqu'ici pas tracé dans price_history, qui mélangeait tous les changements sans
-- dire pour quelle station.
alter table public.price_history add column if not exists station_id bigint references public.stations(id);

create or replace function public.log_product_price_history()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.prix_achat is distinct from old.prix_achat then
    insert into price_history(organisation_id, scope, categorie, produit, champ, ancienne_valeur, nouvelle_valeur, changed_by, station_id)
    values (new.organisation_id, 'produit', new.categorie, new.nom, 'prix_achat', old.prix_achat, new.prix_achat, auth.uid(), new.station_id);
  end if;
  if new.prix_vente is distinct from old.prix_vente then
    insert into price_history(organisation_id, scope, categorie, produit, champ, ancienne_valeur, nouvelle_valeur, changed_by, station_id)
    values (new.organisation_id, 'produit', new.categorie, new.nom, 'prix_vente', old.prix_vente, new.prix_vente, auth.uid(), new.station_id);
  end if;
  if new.consigne_prix is distinct from old.consigne_prix then
    insert into price_history(organisation_id, scope, categorie, produit, champ, ancienne_valeur, nouvelle_valeur, changed_by, station_id)
    values (new.organisation_id, 'produit', new.categorie, new.nom, 'consigne_prix', old.consigne_prix, new.consigne_prix, auth.uid(), new.station_id);
  end if;
  if new.consigne_prix_achat is distinct from old.consigne_prix_achat then
    insert into price_history(organisation_id, scope, categorie, produit, champ, ancienne_valeur, nouvelle_valeur, changed_by, station_id)
    values (new.organisation_id, 'produit', new.categorie, new.nom, 'consigne_prix_achat', old.consigne_prix_achat, new.consigne_prix_achat, auth.uid(), new.station_id);
  end if;
  return new;
end; $function$;

create or replace view public.v_price_history with (security_invoker=on) as
 SELECT ph.id,
    ph.organisation_id,
    ph.scope,
    ph.categorie,
    ph.produit,
    ph.champ,
    ph.ancienne_valeur,
    ph.nouvelle_valeur,
    ph.changed_by,
    ph.changed_at,
    pr.full_name AS changed_by_name,
    ph.station_id,
    s.nom AS station_nom
   FROM price_history ph
     LEFT JOIN profiles pr ON pr.id = ph.changed_by
     LEFT JOIN stations s ON s.id = ph.station_id;
