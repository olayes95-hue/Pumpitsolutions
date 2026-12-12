import { Icon } from '../ds/pumpit/components/core/Icon.jsx'
import { Kpi } from './Kpi.jsx'

// Tuile KPI cliquable, qui ouvre/ferme un détail en dessous — contrairement à une Kpi normale,
// signalée par une icône visible en permanence (pas seulement au survol, pour rester visible sur
// tactile) et un contour en pointillés, pour qu'on sache qu'on peut cliquer dessus (régression
// signalée sur Finance.jsx : les premières tuiles cliquables n'avaient aucun signe visuel).
// `icon` : celle affichée fermée (chart-column par défaut — ouvre un graphique) ; "chevron-down"
// convient mieux pour un simple détail chiffré (pas un graphique).
export function KpiClicable({ ouvert, onToggle, icon = 'chart-column', ...kpiProps }) {
  return (
    // Un seul cadre (celui-ci, en pointillés) plutôt que d'en empiler un second autour de la
    // carte blanche de Kpi (qui a déjà son propre fond/padding/rayon) — sinon la tuile rend un
    // double contour, visiblement pas à la même taille que ses voisines sans bascule (régression
    // signalée). Kpi reçoit padding/fond nuls : c'est ce cadre-ci qui joue le rôle de la carte.
    <div onClick={onToggle} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && onToggle()}
      style={{ position: 'relative', cursor: 'pointer', border: '1px dashed var(--border-default)', borderRadius: 'var(--radius-2)', background: 'var(--surface-panel)', padding: 'var(--sp-5)' }}>
      <Icon name={ouvert ? 'chevron-down' : icon} size={15} color="var(--text-muted)"
        style={{ position: 'absolute', top: 'var(--sp-3)', right: 'var(--sp-3)', transform: ouvert ? 'rotate(180deg)' : 'none' }} />
      <Kpi {...kpiProps} style={{ ...kpiProps.style, padding: 0, background: 'none' }} />
    </div>
  )
}
