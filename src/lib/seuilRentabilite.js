// @ts-check
import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// Seuil de rentabilité (litres de carburant à vendre pour couvrir les charges) — calculé
// côté base (fonction seuil_rentabilite_mois, migration_v199), pas dupliqué en JS ici :
// Finance.jsx ET Prevision.jsx partagent ce hook, source unique.
/** @param {number} n */
function moisClos(n) { const d = new Date(); d.setMonth(d.getMonth() - n); return d.toISOString().slice(0, 7) }

// moisActuel : "YYYY-MM" précis, ou null/undefined (ex. vue annuelle) — dans ce cas
// litresSeuilRentabilite reste null, le calcul par mois n'a pas de sens agrégé sur une année.
/**
 * @param {number | null | undefined} stationId
 * @param {string | null | undefined} moisActuel
 */
export function useSeuilRentabilite(stationId, moisActuel) {
  const [litresSeuilRentabilite, setLitresSeuilRentabilite] = useState(null)
  const [seuilRentabiliteMoyen, setSeuilRentabiliteMoyen] = useState(/** @type {number | null} */ (null))
  const [seuilsMoisClosCount, setSeuilsMoisClosCount] = useState(0)

  useEffect(() => {
    if (!stationId || !moisActuel) { setLitresSeuilRentabilite(null); return }
    supabase.rpc('seuil_rentabilite_mois', { p_station_id: stationId, p_mois: moisActuel })
      .then(({ data }) => setLitresSeuilRentabilite(data ?? null))
  }, [stationId, moisActuel])

  useEffect(() => {
    if (!stationId) return
    const moisList = [1, 2, 3].map(moisClos)
    Promise.all(moisList.map(m => supabase.rpc('seuil_rentabilite_mois', { p_station_id: stationId, p_mois: m })))
      .then(results => {
        const valeurs = results.map(r => r.data).filter(v => v != null)
        setSeuilsMoisClosCount(valeurs.length)
        setSeuilRentabiliteMoyen(valeurs.length ? valeurs.reduce((s, v) => s + v, 0) / valeurs.length : null)
      })
  }, [stationId])

  return { litresSeuilRentabilite, seuilRentabiliteMoyen, seuilsMoisClosCount }
}
