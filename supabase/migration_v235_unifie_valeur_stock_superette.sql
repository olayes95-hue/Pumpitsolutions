-- Corrige le bug signalé par l'utilisateur ("le montant stock supérette n'est pas à jour") :
-- v_stock_valeur calculait la valeur supérette de DEUX façons incompatibles à la fois (UNION ALL
-- sans déduplication) :
--   1. Ancienne méthode (migration_v23, tout début du projet) : stock initial (settings) + somme
--      historique de stock_movements.valeur → donnait -380 820 F (Beaurivage) et -2 151 157 F
--      (Vedoko), négatif donc déjà visiblement faux (dérive silencieuse depuis juin, les
--      mouvements plus récents ont valeur=0/NULL faute de prix d'achat renseigné).
--   2. Nouvelle méthode (comme gaz/carburant, ajoutée implicitement par migration_v118 sans
--      jamais toucher v_stock_valeur) : quantité théorique par produit × prix d'achat actuel →
--      donnait 0 F (seuls 6 des 261 produits supérette actifs ont un prix d'achat renseigné).
-- Décision utilisateur : garder la méthode 2 uniquement (cohérente avec gaz/carburant, se
-- corrige automatiquement au fur et à mesure que les prix d'achat sont complétés via Produits &
-- prix ou l'écran d'inventaire supérette) — suppression de la méthode 1.
--
-- Fixe au passage un bug latent introduit par migration_v230 (produits par station) : l'ancienne
-- jointure `pr.categorie = sp.categorie and pr.nom = sp.produit` ne tenait pas compte du fait
-- qu'un produit peut désormais avoir une ligne partagée (station_id null) ET une ligne propre à
-- une station — elle aurait compté la quantité deux fois dès qu'une dérogation par station
-- existe. Résolu comme resolveProductsForStation() côté front : on préfère la ligne de la
-- station, à défaut la ligne partagée.

create or replace view v_stock_valeur with (security_invoker=on) as
select sp.station_id, sp.categorie, sum(sp.stock * coalesce(pr.prix_achat, 0)) as valeur
from v_stock_produits sp
left join lateral (
  select p.prix_achat from products p
  where p.categorie = sp.categorie and p.nom = sp.produit
    and (p.station_id = sp.station_id or p.station_id is null)
  order by p.station_id nulls last
  limit 1
) pr on true
group by sp.station_id, sp.categorie;

grant select on v_stock_valeur to authenticated, anon;
