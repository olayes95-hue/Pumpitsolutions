import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { dateHeure } from '../lib/plateforme'
import { Panel, PanelEmpty } from '../ds/pumpit/components/core/Panel.jsx'
import { Badge } from '../ds/pumpit/components/core/Badge.jsx'
import { Button } from '../ds/pumpit/components/core/Button.jsx'
import { Tabs } from '../ds/pumpit/components/navigation/Tabs.jsx'
import { DataTable } from '../ds/pumpit/components/data/DataTable.jsx'
import { Drawer, DrawerRow } from '../ds/pumpit/components/feedback/Drawer.jsx'

// Catégorie + libellé par table, et quel(s) champ(s) servent de "titre" de la ligne (en plus du
// diff) — tout ce qui n'est pas répertorié reste visible, juste sans libellé particulier.
const TABLES = {
  plateforme_roles: { categorie: 'equipe', label: 'Rôle plateforme', titre: r => (r.new_data || r.old_data)?.label },
  profiles: { categorie: 'equipe', label: 'Agent', titre: r => (r.new_data || r.old_data)?.full_name },
  organisations: { categorie: 'clients', label: 'Client', titre: r => (r.new_data || r.old_data)?.nom },
  stations: { categorie: 'clients', label: 'Station', titre: r => (r.new_data || r.old_data)?.nom },
  demo_requests: { categorie: 'demos', label: 'Demande de démo', titre: r => (r.new_data || r.old_data)?.nom },
  notification_rules: { categorie: 'reglages', label: 'Règle de notification', titre: r => (r.new_data || r.old_data)?.trigger_key },
  plateforme_reglages: { categorie: 'reglages', label: 'Réglages plateforme', titre: () => null },
}
const CATEGORIES = [
  { value: 'tous', label: 'Tout' },
  { value: 'equipe', label: 'Équipe PumpIT' },
  { value: 'clients', label: 'Clients' },
  { value: 'demos', label: 'Demandes de démo' },
  { value: 'reglages', label: 'Réglages & notifications' },
]
// Champs volontairement ignorés dans le diff affiché : bruyants ou sans intérêt pour la lecture.
const CHAMPS_IGNORES = new Set(['updated_at', 'created_at', 'code_invitation'])
const ACTION_LABEL = { INSERT: 'Créé', UPDATE: 'Modifié', DELETE: 'Supprimé' }
const ACTION_TONE = { INSERT: 'ok', UPDATE: 'info', DELETE: 'alarm' }

function diffChamps(row) {
  const avant = row.old_data || {}
  const apres = row.new_data || {}
  const cles = [...new Set([...Object.keys(avant), ...Object.keys(apres)])].filter(k => !CHAMPS_IGNORES.has(k))
  return cles.filter(k => JSON.stringify(avant[k]) !== JSON.stringify(apres[k]))
    .map(k => ({ champ: k, avant: avant[k], apres: apres[k] }))
}
function valeurTexte(v) {
  if (v == null) return '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

export default function Activite() {
  const [lignes, setLignes] = useState([])
  const [categorie, setCategorie] = useState('tous')
  const [ouverteId, setOuverteId] = useState(null)

  useEffect(() => {
    supabase.from('activite_backoffice').select('*').order('changed_at', { ascending: false }).limit(300)
      .then(({ data }) => setLignes(data || []))
  }, [])

  const filtrees = categorie === 'tous' ? lignes : lignes.filter(l => TABLES[l.table_name]?.categorie === categorie)
  const ouverte = lignes.find(l => l.id === ouverteId) || null

  const columns = [
    { key: 'changed_at', header: 'Quand', render: l => dateHeure(l.changed_at) },
    { key: 'changed_by_email', header: 'Qui', render: l => l.changed_by_email || '—' },
    { key: 'table_name', header: 'Sur', render: l => TABLES[l.table_name]?.label || l.table_name },
    { key: 'titre', header: 'Élément', render: l => TABLES[l.table_name]?.titre(l) || l.row_id || '—' },
    { key: 'action', header: 'Action', render: l => <Badge tone={ACTION_TONE[l.action] || 'idle'}>{ACTION_LABEL[l.action] || l.action}</Badge> },
    { key: 'resume', header: 'Détail', render: l => {
      if (l.action !== 'UPDATE') return null
      const d = diffChamps(l)
      if (!d.length) return null
      return <span style={{ font: '400 13px/1.3 var(--font-ui)', color: 'var(--text-muted)' }}>{d.length} champ{d.length > 1 ? 's' : ''} modifié{d.length > 1 ? 's' : ''}</span>
    } },
    { key: 'ouvrir', header: '', align: 'right', render: l => <Button size="sm" onClick={() => setOuverteId(l.id)}>Détail</Button> },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
      <Tabs value={categorie} onChange={setCategorie} items={CATEGORIES} />
      <Panel title="Journal d'activité" meta={`${filtrees.length}`} flush>
        {filtrees.length ? <DataTable columns={columns} rows={filtrees} /> : <PanelEmpty icon="history" label="Aucune activité pour l'instant." />}
      </Panel>

      <Drawer open={!!ouverte} onClose={() => setOuverteId(null)}
        title={ouverte ? (TABLES[ouverte.table_name]?.label || ouverte.table_name) : ''}
        meta={ouverte ? `${ACTION_LABEL[ouverte.action] || ouverte.action} — ${dateHeure(ouverte.changed_at)} par ${ouverte.changed_by_email || '—'}` : ''}>
        {ouverte && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
            {ouverte.action === 'UPDATE' ? (
              diffChamps(ouverte).length
                ? diffChamps(ouverte).map(d => (
                  <DrawerRow key={d.champ} mono={false} label={d.champ} value={`${valeurTexte(d.avant)} → ${valeurTexte(d.apres)}`} />
                ))
                : <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)' }}>Aucun champ suivi n'a changé.</p>
            ) : (
              Object.entries(ouverte.new_data || ouverte.old_data || {}).filter(([k]) => !CHAMPS_IGNORES.has(k)).map(([k, v]) => (
                <DrawerRow key={k} mono={false} label={k} value={valeurTexte(v)} />
              ))
            )}
          </div>
        )}
      </Drawer>
    </div>
  )
}
