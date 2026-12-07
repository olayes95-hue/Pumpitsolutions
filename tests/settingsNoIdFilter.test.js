import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'fs'
import { join } from 'path'

// Lot 2 (docs/PLAN_DETTE_TECHNIQUE.md) : `settings` a pour VRAIE clé primaire
// `organisation_id`, pas `id` (chaque ligne a `id = 1`, y compris celles d'organisations
// différentes). Un `.eq('id', 1)` sur `settings` ne filtrait donc rien d'utile — la policy
// RLS tenant_isolation restreignait déjà à la bonne ligne — mais devenait un piège silencieux
// dans tout contexte qui bypasse RLS (SECURITY DEFINER, service_role). Ce test empêche sa
// réintroduction par copier-coller d'un futur appel à `.from('settings')`.
//
// `plateforme_reglages` et `vitrine_contenu` sont de VRAIS singletons (CHECK id = 1, une
// seule ligne pour toute la plateforme) — leur propre `.eq('id', 1)` reste nécessaire et
// n'est pas concerné par ce test.

function fichiersSrc(dir, acc = []) {
  for (const entree of readdirSync(dir)) {
    const chemin = join(dir, entree)
    const info = statSync(chemin)
    if (info.isDirectory()) fichiersSrc(chemin, acc)
    else if (entree.endsWith('.js') || entree.endsWith('.jsx')) acc.push(chemin)
  }
  return acc
}

describe('settings — pas de filtre .eq(\'id\', 1)', () => {
  it('aucun appel à from(\'settings\') dans src/ n\'enchaîne .eq(\'id\', 1)', () => {
    const fautifs = []
    for (const fichier of fichiersSrc('src')) {
      const contenu = readFileSync(fichier, 'utf8')
      // Repère from('settings') suivi, dans les ~200 caractères suivants (même appel
      // chaîné), d'un .eq('id', 1) — tolère select(...)/update(...) entre les deux.
      const re = /from\('settings'\)[^;]{0,200}?\.eq\('id',\s*1\)/g
      if (re.test(contenu)) fautifs.push(fichier)
    }
    expect(fautifs, fautifs.join(', ')).toEqual([])
  })
})
