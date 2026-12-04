import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth.jsx'
import { STATUT_DEMO, dateHeure, lienTel, lienWhatsApp } from '../lib/plateforme'
import { Panel, PanelEmpty } from '../ds/pumpit/components/core/Panel.jsx'
import { Button } from '../ds/pumpit/components/core/Button.jsx'
import { Badge } from '../ds/pumpit/components/core/Badge.jsx'
import { Field } from '../ds/pumpit/components/forms/Field.jsx'
import { Select } from '../ds/pumpit/components/forms/Select.jsx'
import { Input } from '../ds/pumpit/components/forms/Input.jsx'
import { Tabs } from '../ds/pumpit/components/navigation/Tabs.jsx'
import { DataTable } from '../ds/pumpit/components/data/DataTable.jsx'
import { Drawer, DrawerRow } from '../ds/pumpit/components/feedback/Drawer.jsx'
import { AlertBanner } from '../ds/pumpit/components/feedback/AlertBanner.jsx'

const STATUT_OPTIONS = Object.entries(STATUT_DEMO).map(([value, { label }]) => ({ value, label }))

// Demandes de démo envoyées depuis le formulaire du site vitrine (pumpits.fr) — suivi commercial
// séparé de « Clients » : ce sont des prospects, pas encore des clients.
export default function DemoRequests() {
  const { session } = useAuth()
  const [demandes, setDemandes] = useState([])
  const [filtre, setFiltre] = useState('a_traiter')
  const [ouverteId, setOuverteId] = useState(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function load() {
    const { data, error } = await supabase.from('demo_requests').select('*').order('created_at', { ascending: false }).limit(300)
    if (error) { setErr(error.message); return }
    setDemandes(data || [])
  }
  useEffect(() => { load() }, [])

  const ouverte = demandes.find(d => d.id === ouverteId) || null
  useEffect(() => { setNote(ouverte?.note || '') }, [ouverteId])

  const aTraiter = demandes.filter(d => d.statut === 'nouveau')
  const liste = filtre === 'a_traiter' ? aTraiter : demandes

  async function majStatut(statut) {
    setBusy(true); setErr('')
    const { error } = await supabase.from('demo_requests').update({
      statut, note, traite_par: session.user.id, traite_at: new Date().toISOString(),
    }).eq('id', ouverte.id)
    setBusy(false)
    if (error) { setErr(error.message); return }
    load()
  }

  const columns = [
    { key: 'created_at', header: 'Reçue', render: d => dateHeure(d.created_at) },
    { key: 'nom', header: 'Nom', render: d => d.nom },
    { key: 'station', header: 'Station', render: d => d.station },
    { key: 'pays', header: 'Pays', render: d => d.pays || '—' },
    { key: 'ville', header: 'Ville', render: d => d.ville || '—' },
    { key: 'nb_stations', header: 'Nb. stations', align: 'right', render: d => d.nb_stations || '1' },
    { key: 'statut', header: 'Statut', render: d => <Badge tone={STATUT_DEMO[d.statut]?.tone || 'idle'}>{STATUT_DEMO[d.statut]?.label || d.statut}</Badge> },
    { key: 'actions', header: '', align: 'right', render: d => <Button size="sm" onClick={() => setOuverteId(d.id)}>Ouvrir</Button> },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
      {err && <AlertBanner tone="alarm" title="Erreur" onDismiss={() => setErr('')}>{err}</AlertBanner>}
      <Tabs value={filtre} onChange={setFiltre} items={[{ value: 'a_traiter', label: 'À traiter', count: aTraiter.length }, { value: 'toutes', label: 'Toutes', count: demandes.length }]} />
      <Panel flush>
        {!liste.length ? <PanelEmpty icon="inbox" label={filtre === 'a_traiter' ? 'Aucune demande à traiter.' : 'Aucune demande de démo pour le moment.'} /> : <DataTable columns={columns} rows={liste.map(d => ({ ...d, id: d.id }))} />}
      </Panel>

      <Drawer open={!!ouverte} title={ouverte?.nom} meta={ouverte ? `Reçue le ${dateHeure(ouverte.created_at)}` : ''} onClose={() => setOuverteId(null)}
        footer={ouverte && <>
          <Button onClick={() => setOuverteId(null)}>Fermer</Button>
          <Button tone="primary" disabled={busy} onClick={() => majStatut(ouverte.statut)}>Enregistrer la note</Button>
        </>}>
        {ouverte && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
            <DrawerRow label="Station" value={ouverte.station} />
            <DrawerRow label="Pays" value={ouverte.pays || '—'} />
            <DrawerRow label="Ville" value={ouverte.ville || '—'} />
            <DrawerRow label="Nombre de stations" value={ouverte.nb_stations || '1'} />
            <DrawerRow label="E-mail" value={ouverte.email || '—'} />
            <DrawerRow label="Téléphone" value={ouverte.telephone} />
            <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
              <Button size="sm" onClick={() => window.open(lienTel(ouverte.telephone))}>Appeler</Button>
              <Button size="sm" onClick={() => window.open(lienWhatsApp(ouverte.telephone), '_blank')}>WhatsApp</Button>
              {ouverte.email && <Button size="sm" onClick={() => window.open(`mailto:${ouverte.email}`)}>E-mail</Button>}
            </div>
            <Field label="Statut">
              <Select value={ouverte.statut} onChange={e => majStatut(e.target.value)} options={STATUT_OPTIONS} style={{ width: '100%' }} />
            </Field>
            <Field label="Note">
              <Input value={note} onChange={e => setNote(e.target.value)} placeholder="ex. rappelé le 04/12, pas disponible avant lundi…" />
            </Field>
            {ouverte.traite_at && <p style={{ font: '400 13px/1.3 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>Dernière mise à jour : {dateHeure(ouverte.traite_at)}</p>}
          </div>
        )}
      </Drawer>
    </div>
  )
}
