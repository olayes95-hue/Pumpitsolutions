// Image de marque par pays (Lot 9 du chantier multi-pays) : applique les couleurs de
// base d'un pays (pays.couleur_primaire/couleur_sombre) sur document.documentElement,
// le reste de la palette (hover, press, texte, fond…) est dérivé ici plutôt que stocké
// colonne par colonne. N'applique RIEN tant que les couleurs sont à leur valeur par
// défaut (celles déjà codées en dur dans tokens.css) — zéro changement visuel pour un
// pays qui n'a jamais été personnalisé, par construction, pas par coïncidence de calcul.
const DEFAUT_PRIMAIRE = '#00c26a'
const DEFAUT_SOMBRE = '#0b1f17'

function hexVersHsl(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return null
  const n = parseInt(m[1], 16)
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  let h = 0, s = 0
  const l = (max + min) / 2
  const d = max - min
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1))
    switch (max) {
      case r: h = ((g - b) / d) % 6; break
      case g: h = (b - r) / d + 2; break
      default: h = (r - g) / d + 4
    }
    h *= 60
    if (h < 0) h += 360
  }
  return [h, s * 100, l * 100]
}
function hslVersHex(h, s, l) {
  s /= 100; l /= 100
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs((h / 60) % 2 - 1))
  const m = l - c / 2
  let r = 0, g = 0, b = 0
  if (h < 60) [r, g, b] = [c, x, 0]
  else if (h < 120) [r, g, b] = [x, c, 0]
  else if (h < 180) [r, g, b] = [0, c, x]
  else if (h < 240) [r, g, b] = [0, x, c]
  else if (h < 300) [r, g, b] = [x, 0, c]
  else [r, g, b] = [c, 0, x]
  const vers255 = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')
  return `#${vers255(r)}${vers255(g)}${vers255(b)}`
}
// deltaL en points de pourcentage de luminosité (positif = plus clair), deltaS optionnel.
function ajuster(hex, deltaL, deltaS = 0) {
  const hsl = hexVersHsl(hex)
  if (!hsl) return hex
  const [h, s, l] = hsl
  return hslVersHex(h, Math.max(0, Math.min(100, s + deltaS)), Math.max(0, Math.min(100, l + deltaL)))
}

export function appliquerTheme(pays) {
  const root = document.documentElement.style
  const primaire = (pays?.couleur_primaire || '').toLowerCase()
  const sombre = (pays?.couleur_sombre || '').toLowerCase()

  if (!primaire || primaire === DEFAUT_PRIMAIRE) {
    for (const v of ['--vert-pump', '--vert-pump-hover', '--vert-pump-press', '--vert-texte', '--vert-fonce', '--vert-fond']) root.removeProperty(v)
  } else {
    root.setProperty('--vert-pump', primaire)
    root.setProperty('--vert-pump-hover', ajuster(primaire, -6))
    root.setProperty('--vert-pump-press', ajuster(primaire, -11))
    root.setProperty('--vert-texte', ajuster(primaire, -14))
    root.setProperty('--vert-fonce', ajuster(primaire, -24))
    root.setProperty('--vert-fond', ajuster(primaire, 45, -30))
  }

  if (!sombre || sombre === DEFAUT_SOMBRE) {
    for (const v of ['--nuit', '--nuit-2']) root.removeProperty(v)
  } else {
    root.setProperty('--nuit', sombre)
    root.setProperty('--nuit-2', ajuster(sombre, 7))
  }
}
