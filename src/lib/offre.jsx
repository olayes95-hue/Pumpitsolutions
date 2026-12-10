// @ts-check
import { useAuth } from './auth.jsx'
import { useStation } from './station.jsx'
import { fonctionsDe, activitesDe } from './formules'

// Offre de la station courante.
//
// Depuis la v101, chaque station a sa propre offre : un même client peut avoir une station en
// Complet et une autre en Essentiel. Les menus, les écrans et les activités affichés suivent
// donc la station choisie dans le sélecteur.
//   - pendant un essai, c'est l'offre d'essai (si elle est réglée) qui s'applique partout ;
//   - sans station courante, ou tant que la base n'a pas la v101, c'est l'offre du client.
//
// has('finance')     -> la fonction est-elle incluse ?
// activite('gaz')    -> l'activité est-elle incluse ? (carburant, lubrifiant, gaz, superette)
export function useOffre() {
  // useAuth() n'est pas encore annoté (lib/auth.jsx, hors scope de ce lot) : any
  // assumé ici plutôt que deviner sa forme complète.
  const { organisation, formules, reglagesPlateforme, abonnement } = /** @type {any} */ (useAuth() || {})
  // useStation() n'est pas encore annoté (lib/station.jsx, hors scope de ce lot).
  const station = /** @type {any} */ (useStation())
  const cle = abonnement?.enEssai && reglagesPlateforme?.essai_formule
    ? reglagesPlateforme.essai_formule
    : (station?.current?.formule || organisation?.formule)
  const fonctions = fonctionsDe(formules, cle)
  const activites = activitesDe(formules, cle)
  return {
    cle,
    offre: (formules || []).find((/** @type {{ key: string }} */ f) => f.key === cle) || null,
    has: (/** @type {string} */ fonction) => !fonctions || fonctions.includes(fonction),
    activite: (/** @type {string} */ a) => !activites || activites.includes(a),
  }
}
