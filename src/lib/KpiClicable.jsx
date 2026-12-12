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
    <div onClick={onToggle} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && onToggle()}
      style={{ position: 'relative', cursor: 'pointer', border: '1px dashed var(--border-default)', borderRadius: 'var(--radius-2)' }}>
      <Icon name={ouvert ? 'chevron-down' : icon} size={15} color="var(--text-muted)"
        style={{ position: 'absolute', top: 'var(--sp-3)', right: 'var(--sp-3)', transform: ouvert ? 'rotate(180deg)' : 'none' }} />
      <Kpi {...kpiProps} />
    </div>
  )
}
