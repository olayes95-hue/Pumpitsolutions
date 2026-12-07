import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'
import { REGISTRY } from '../src/ds/pumpit/components/core/Icon.jsx'

// Lot 1 (docs/PLAN_DETTE_TECHNIQUE.md) : Icon() renvoie silencieusement `null` pour un nom
// absent du registre (aucune erreur, aucun avertissement console) — déjà arrivé deux fois en
// production (icônes "history" et "calendar-clock" invisibles sans aucun signal). Ce test
// détecte ce mode de défaillance avant le déploiement : il n'exécute aucun composant, il
// compare les noms littéraux `<Icon name="...">` trouvés dans le code source aux clés du
// REGISTRY réellement exporté par Icon.jsx — pas une copie entretenue à la main qui pourrait
// elle-même diverger.

function fichiersJsx(dir, acc = []) {
  for (const entree of readdirSync(dir)) {
    const chemin = join(dir, entree)
    const info = statSync(chemin)
    if (info.isDirectory()) fichiersJsx(chemin, acc)
    else if (entree.endsWith('.jsx')) acc.push(chemin)
  }
  return acc
}

// Capture uniquement un nom littéral entre guillemets — un nom dynamique (`name={variable}`)
// ne peut pas être vérifié statiquement et n'est pas dans le périmètre de ce test.
const NOM_LITTERAL = /<Icon\b[^>]*\bname=["']([a-z0-9-]+)["']/g

describe('Registre des icônes (Icon.jsx)', () => {
  it('chaque <Icon name="..."> littéral utilisé dans src/ existe dans REGISTRY', () => {
    const manquants = []
    for (const fichier of fichiersJsx('src')) {
      const contenu = readFileSync(fichier, 'utf8')
      for (const m of contenu.matchAll(NOM_LITTERAL)) {
        const nom = m[1]
        if (!(nom in REGISTRY)) manquants.push(`${nom} (${fichier})`)
      }
    }
    expect(manquants, manquants.join(', ')).toEqual([])
  })

  it('le registre contient au moins une icône (le composant Icon ne renvoie jamais null par défaut)', () => {
    expect(Object.keys(REGISTRY).length).toBeGreaterThan(0)
  })
})
