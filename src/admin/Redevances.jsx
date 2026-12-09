import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { exportRowsToCsv } from '../lib/csv'
import { Panel, PanelEmpty } from '../ds/pumpit/components/core/Panel.jsx'
import { Button } from '../ds/pumpit/components/core/Button.jsx'
import { Badge } from '../ds/pumpit/components/core/Badge.jsx'
import { DataTable } from '../ds/pumpit/components/data/DataTable.jsx'

const fnum = (n) => Math.round(Number(n) || 0).toLocaleString('fr-FR')

// Suivi des redevances (Lot 6, dernier du chantier multi-pays) : un seul écran pour
// PumpIT (tous pays, permission redevances) ET pour partenaire_admin (ses pays
// seulement) — v_redevances_partenaire filtre déjà par agent_pays_visible, même patron
// que Supervision/Clients/Assistance au Lot 5. Lecture seule stricte : le plan interdit
// explicitement à un partenaire de modifier une redevance.
export default function Redevances() {
  const [lignes, setLignes] = useState([])
  const [partenaires, setPartenaires] = useState({})
  const [mois, setMois] = useState(new Date().toISOString().slice(0, 7))

  async function load() {
    const { data } = await supabase.from('v_redevances_partenaire').select('*').eq('mois', mois)
    const rows = data || []
    setLignes(rows)
    const ids = [...new Set(rows.map(r => r.partenaire_id).filter(Boolean))]
    if (ids.length) {
      const { data: profils } = await supabase.from('profiles').select('id, full_name').in('id', ids)
      setPartenaires(Object.fromEntries((profils || []).map(p => [p.id, p.full_name])))
    } else setPartenaires({})
  }
  useEffect(() => { load() }, [mois])

  // Regroupé par pays (une ligne par offre dans la vue) — total affiché par pays, détail par offre en dessous.
  const parPays = {}
  for (const l of lignes) {
    const p = parPays[l.pays_code] || (parPays[l.pays_code] = { pays_code: l.pays_code, partenaire_id: l.partenaire_id, nb_stations_actives: 0, montant_du: 0, detail: [] })
    p.nb_stations_actives += l.nb_stations_actives
    p.montant_du += Number(l.montant_du)
    p.detail.push(l)
  }
  const parPaysListe = Object.values(parPays).sort((a, b) => a.pays_code.localeCompare(b.pays_code))

  const cols = [
    { key: 'pays_code', header: 'Pays' },
    { key: 'partenaire', header: 'Partenaire', render: r => partenaires[r.partenaire_id] || (r.partenaire_id ? '—' : 'Direct PumpIT') },
    { key: 'nb_stations_actives', header: 'Stations actives', align: 'right' },
    { key: 'montant_du', header: 'Redevance due', align: 'right', render: r => <Badge tone="accent">{fnum(r.montant_du)}</Badge> },
  ]

  function exporter() {
    exportRowsToCsv(`redevances_${mois}.csv`,
      [['Pays', 'pays_code'], ['Partenaire', 'partenaire'], ['Offre', 'formule'], ['Stations actives', 'nb_stations_actives'], ['Tarif/station', 'redevance_station_mensuelle'], ['Redevance due', 'montant_du']],
      lignes.map(l => ({ ...l, partenaire: partenaires[l.partenaire_id] || '' })))
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
      <Panel title="Redevances" meta={mois}
        actions={<>
          <input type="month" value={mois} onChange={e => setMois(e.target.value)} style={{ font: '400 14px/1.3 var(--font-ui)', padding: '6px 10px', borderRadius: 'var(--radius-1)', border: '1px solid var(--border-default)' }} />
          <Button size="sm" icon="download" onClick={exporter} disabled={!lignes.length}>Exporter en CSV</Button>
        </>}
        flush>
        {!parPaysListe.length
          ? <PanelEmpty icon="wallet" label="Aucune redevance pour ce mois (aucune station facturée avec au moins une saisie)." />
          : <DataTable columns={cols} rows={parPaysListe} />}
      </Panel>
    </div>
  )
}
