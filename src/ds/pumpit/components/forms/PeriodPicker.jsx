import { useRef, useState } from 'react'
import { Button } from '../core/Button.jsx'
import { Checkbox } from './Checkbox.jsx'

const MOIS = [['01', 'Janv'], ['02', 'Févr'], ['03', 'Mars'], ['04', 'Avril'], ['05', 'Mai'], ['06', 'Juin'],
  ['07', 'Juil'], ['08', 'Août'], ['09', 'Sept'], ['10', 'Oct'], ['11', 'Nov'], ['12', 'Déc']]

// Sélecteur de période unique — un seul bouton, un seul panneau, année(s) ET mois ensemble
// (remplace deux sélecteurs séparés "Années" / "Mois"). Par défaut multi-sélection des deux
// dimensions ; choisir une année sans aucun mois = toute l'année. multiple=false : clic
// remplace au lieu d'ajouter (pour les pages où mois/année identifient une action d'écriture
// précise — Point financier — et ne peuvent pas désigner plusieurs mois à la fois). Par
// défaut (chez l'appelant), année et mois en cours — voir chaque page.
export function PeriodPicker({ years, months, setYears, setMonths, availableYears, showMonths = true, multiple = true }) {
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState(null)
  const anchorRef = useRef(null)
  // `position: fixed` + coordonnées calculées à l'ouverture, plutôt que `absolute` ancré au
  // bouton : un `Panel flush` (très utilisé autour de ce sélecteur) a `overflow: hidden` sur
  // son conteneur — quand le contenu sous le bouton est court (ex. un tableau vide), ce menu
  // en `absolute` était rogné par ce conteneur avant même d'atteindre Novembre/Décembre, les
  // rendant invisibles/non cliquables (régression réelle signalée). `fixed` échappe à ce
  // rognage, qui ne s'applique qu'aux descendants en flux normal ou en `absolute`.
  // Largeur estimée du panneau (colonnes années + mois, gap, padding) — sert à le décaler
  // vers la gauche quand le bouton est collé au bord droit de l'écran (ex. seul élément
  // d'actions d'un panneau, poussé à droite par son en-tête). Sans ça, le panneau s'ouvrait
  // hors de l'écran, invisible : le défilement horizontal est désactivé sur toute l'app
  // (overflow-x:hidden, src/styles.css), donc rien ne permettait de le faire réapparaître.
  const LARGEUR_ESTIMEE = showMonths ? 280 : 130
  const MARGE_ECRAN = 12
  const toggleOpen = () => {
    if (!open && anchorRef.current) {
      const r = anchorRef.current.getBoundingClientRect()
      const left = Math.min(r.left, window.innerWidth - LARGEUR_ESTIMEE - MARGE_ECRAN)
      setPos({ top: r.bottom + 4, left: Math.max(left, MARGE_ECRAN) })
    }
    setOpen(v => !v)
  }
  // En mode simple, l'année reste toujours exactement une (jamais vidée par un clic) ; le mois
  // peut être vidé en recliquant sur le mois déjà choisi (= toute l'année).
  const toggleYear = (v) => multiple
    ? setYears(years.includes(v) ? years.filter(x => x !== v) : [...years, v])
    : setYears([v])
  const toggleMonth = (v) => multiple
    ? setMonths(months.includes(v) ? months.filter(x => x !== v) : [...months, v])
    : setMonths(months.includes(v) ? [] : [v])

  const label = () => {
    if (!years.length && !months.length) return 'Toutes périodes'
    if (years.length === 1 && months.length === 1) return `${MOIS.find(([v]) => v === months[0])?.[1] || months[0]} ${years[0]}`
    if (years.length === 1 && !months.length) return years[0]
    const parts = []
    parts.push(years.length === 1 ? years[0] : years.length ? `${years.length} années` : null)
    parts.push(months.length === 1 ? MOIS.find(([v]) => v === months[0])?.[1] : months.length ? `${months.length} mois` : null)
    return parts.filter(Boolean).join(' · ') || 'Toutes périodes'
  }

  return (
    <div style={{ position: 'relative' }} ref={anchorRef}>
      <Button size="sm" icon="calendar-days" tone={(years.length || months.length) ? 'dark' : 'neutral'} onClick={toggleOpen}>{label()}</Button>
      {open && pos && (
        <div style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 1000, padding: 'var(--sp-4)', background: 'var(--surface-panel)', border: 'var(--border-panel)', borderRadius: 'var(--radius-1)', boxShadow: '0 4px 16px rgba(0,0,0,.16)', display: 'flex', gap: 'var(--sp-6)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)', minWidth: 90, maxHeight: 280, overflowY: 'auto' }}>
            <span style={{ font: '600 12px/1.2 var(--font-ui)', color: 'var(--text-muted)' }}>Année(s)</span>
            {availableYears.map(y => <Checkbox key={y} label={y} checked={years.includes(y)} onChange={() => toggleYear(y)} />)}
          </div>
          {showMonths && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)', minWidth: 110, maxHeight: 280, overflowY: 'auto' }}>
              <span style={{ font: '600 12px/1.2 var(--font-ui)', color: 'var(--text-muted)' }}>Mois{!multiple ? ' (optionnel — toute l\'année si aucun)' : ''}</span>
              {MOIS.map(([v, l]) => <Checkbox key={v} label={l} checked={months.includes(v)} onChange={() => toggleMonth(v)} />)}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
