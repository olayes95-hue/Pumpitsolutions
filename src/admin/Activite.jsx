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

function JournalBackoffice() {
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
      <Panel title="Journal du back-office" meta={`${filtrees.length}`} flush>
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

// Connexions (réussies et échouées) sur TOUS les clients — vue plateforme, voir
// connexions_plateforme() (migration_v178). Alimenté depuis lib/auth.jsx (succès) et
// Login.jsx (échec) : auth.audit_log_entries (le journal d'auth intégré de Supabase) n'est pas
// peuplé sur ce projet, d'où cette table dédiée.
function Connexions() {
  const [lignes, setLignes] = useState([])
  const [err, setErr] = useState('')
  useEffect(() => {
    supabase.rpc('connexions_plateforme', { p_limit: 300 }).then(({ data, error }) => {
      if (error) { setErr(error.message); return }
      setLignes(data || [])
    })
  }, [])
  const columns = [
    { key: 'created_at', header: 'Quand', render: l => dateHeure(l.created_at) },
    { key: 'email_tentative', header: 'E-mail saisi', render: l => l.email_tentative || '—' },
    { key: 'full_name', header: 'Compte', render: l => l.full_name || '—' },
    { key: 'organisation_nom', header: 'Client', render: l => l.organisation_nom || '—' },
    { key: 'succes', header: 'Résultat', render: l => <Badge tone={l.succes ? 'ok' : 'alarm'}>{l.succes ? 'Réussie' : 'Échouée'}</Badge> },
    { key: 'raison_echec', header: 'Raison', render: l => l.succes ? '—' : (l.raison_echec || '—') },
  ]
  return (
    <Panel title="Connexions" meta={`${lignes.length}`} flush>
      {err && <p style={{ padding: 'var(--gutter-panel)', color: 'var(--state-alarm)' }}>{err}</p>}
      {lignes.length ? <DataTable columns={columns} rows={lignes} /> : <PanelEmpty icon="history" label="Aucune connexion enregistrée pour l'instant." />}
    </Panel>
  )
}

// Activité des clients (toutes organisations confondues) — voir activite_clients_plateforme()
// (migration_v178), qui relit audit_log (déjà en place côté app client) à travers la permission
// "agents" plutôt que d'affaiblir son cloisonnement par organisation (tenant_isolation).
function ActiviteClients() {
  const [lignes, setLignes] = useState([])
  const [err, setErr] = useState('')
  const [ouverteId, setOuverteId] = useState(null)
  useEffect(() => {
    supabase.rpc('activite_clients_plateforme', { p_limit: 300 }).then(({ data, error }) => {
      if (error) { setErr(error.message); return }
      setLignes(data || [])
    })
  }, [])
  const ouverte = lignes.find(l => l.id === ouverteId) || null
  const columns = [
    { key: 'changed_at', header: 'Quand', render: l => dateHeure(l.changed_at) },
    { key: 'organisation_nom', header: 'Client', render: l => l.organisation_nom || '—' },
    { key: 'changed_by_email', header: 'Qui', render: l => l.changed_by_email || '—' },
    { key: 'table_name', header: 'Sur', render: l => l.table_name },
    { key: 'action', header: 'Action', render: l => <Badge tone={ACTION_TONE[l.action] || 'idle'}>{ACTION_LABEL[l.action] || l.action}</Badge> },
    { key: 'ouvrir', header: '', align: 'right', render: l => <Button size="sm" onClick={() => setOuverteId(l.id)}>Détail</Button> },
  ]
  return (
    <>
      <Panel title="Activité des clients" meta={`${lignes.length}`} flush>
        {err && <p style={{ padding: 'var(--gutter-panel)', color: 'var(--state-alarm)' }}>{err}</p>}
        {lignes.length ? <DataTable columns={columns} rows={lignes} /> : <PanelEmpty icon="history" label="Aucune activité enregistrée pour l'instant." />}
      </Panel>
      <Drawer open={!!ouverte} onClose={() => setOuverteId(null)}
        title={ouverte?.table_name} meta={ouverte ? `${ACTION_LABEL[ouverte.action] || ouverte.action} — ${dateHeure(ouverte.changed_at)} par ${ouverte.changed_by_email || '—'} chez ${ouverte.organisation_nom || '—'}` : ''}>
        {ouverte && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
            {ouverte.action === 'UPDATE' ? (
              diffChamps(ouverte).length
                ? diffChamps(ouverte).map(d => <DrawerRow key={d.champ} mono={false} label={d.champ} value={`${valeurTexte(d.avant)} → ${valeurTexte(d.apres)}`} />)
                : <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)' }}>Aucun champ suivi n'a changé.</p>
            ) : (
              Object.entries(ouverte.new_data || ouverte.old_data || {}).filter(([k]) => !CHAMPS_IGNORES.has(k)).map(([k, v]) => (
                <DrawerRow key={k} mono={false} label={k} value={valeurTexte(v)} />
              ))
            )}
          </div>
        )}
      </Drawer>
    </>
  )
}

const MODES = [
  { value: 'backoffice', label: 'Back-office' },
  { value: 'connexions', label: 'Connexions' },
  { value: 'clients', label: 'Activité clients' },
]

export default function Activite() {
  const [mode, setMode] = useState('backoffice')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
      <Tabs value={mode} onChange={setMode} items={MODES} />
      {mode === 'backoffice' && <JournalBackoffice />}
      {mode === 'connexions' && <Connexions />}
      {mode === 'clients' && <ActiviteClients />}
    </div>
  )
}
