// @ts-check
// Préparation i18n (dette technique, Lot 6) : extrait les textes de l'interface dans un
// dictionnaire plutôt que codés en dur dans le JSX, SANS changer l'affichage — français
// uniquement pour l'instant (aucune autre langue n'existe encore). Permet d'ajouter une
// langue plus tard sans retoucher chaque fichier déjà migré.
//
// Usage : t('login.title') -> texte français ; t('login.greeting', { nom: 'Awa' }) ->
// remplace {nom} dans le texte du dictionnaire.
//
// Migration fichier par fichier, jamais massive (voir docs/PLAN_DETTE_TECHNIQUE.md) :
// seuls les fichiers déjà migrés utilisent t() aujourd'hui, le reste de l'app garde son
// texte en dur jusqu'à son propre lot.
import fr from './locales/fr.json'

const DICTIONNAIRES = { fr }
const LANGUE_ACTUELLE = 'fr' // seule langue disponible pour l'instant

/**
 * @param {string} cle
 * @param {Record<string, string | number>} [params]
 * @returns {string}
 */
export function t(cle, params) {
  const texte = DICTIONNAIRES[LANGUE_ACTUELLE]?.[cle]
  if (texte === undefined) return cle
  if (!params) return texte
  return Object.entries(params).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), texte)
}
