// Un produit (même catégorie+nom) peut avoir une ligne partagée (station_id null, la valeur par
// défaut pour toutes les stations) et, pour certaines stations, une ligne propre qui prévaut sur
// la partagée (prix différent, etc. — migration_v230, demande explicite de l'utilisateur : "on
// peut ne pas avoir les mêmes prix pour les deux stations"). Toute requête `products` doit
// fetcher les deux (station_id = ma station OU null) puis réduire avec cette fonction pour ne
// garder qu'une ligne par produit, la propre à la station primant sur la partagée.
export function resolveProductsForStation(rows, stationId) {
  const byKey = new Map()
  for (const p of rows || []) {
    const key = p.categorie + '|' + p.nom
    const existing = byKey.get(key)
    if (!existing || (p.station_id != null && p.station_id === stationId)) byKey.set(key, p)
  }
  return [...byKey.values()]
}

// Filtre PostgREST à ajouter à toute requête `.from('products')` qui ne cible pas déjà une seule
// ligne par id — récupère la ligne partagée ET celle de la station, à réduire ensuite avec
// resolveProductsForStation(). Sans stationId (page sans contexte station), ne garde que les
// lignes partagées — jamais celles d'une autre station au hasard.
export function orStationOuPartage(query, stationId) {
  return stationId ? query.or(`station_id.eq.${stationId},station_id.is.null`) : query.is('station_id', null)
}
