import { useEffect, useState } from 'react'
import { supabase, edgeErrorMessage } from '../lib/supabase'
import { useAuth } from '../lib/auth.jsx'
import { Panel, PanelEmpty } from '../ds/pumpit/components/core/Panel.jsx'
import { Button } from '../ds/pumpit/components/core/Button.jsx'
import { Badge } from '../ds/pumpit/components/core/Badge.jsx'
import { Field } from '../ds/pumpit/components/forms/Field.jsx'
import { Input } from '../ds/pumpit/components/forms/Input.jsx'
import { Select } from '../ds/pumpit/components/forms/Select.jsx'
import { Checkbox } from '../ds/pumpit/components/forms/Checkbox.jsx'
import { AlertBanner } from '../ds/pumpit/components/feedback/AlertBanner.jsx'
import { DataTable } from '../ds/pumpit/components/data/DataTable.jsx'

const ROLE_LABEL = { partenaire_commercial: 'Commercial', partenaire_support: 'Support' }
const ROLE_OPTIONS = [{ value: 'partenaire_commercial', label: 'Commercial' }, { value: 'partenaire_support', label: 'Support' }]

// Équipe du partenaire : seul partenaire_admin voit cet écran (permission dédiée
// equipe_partenaire, Lot 5) — ne crée/liste que des comptes partenaire_commercial/
// partenaire_support, jamais un autre partenaire_admin ni un rôle PumpIT (contrôlé
// côté serveur, voir migration_v203_espace_partenaire.sql et admin-create-agent).
export default function MonEquipe() {
  const { agentPays } = useAuth()
  const [agents, setAgents] = useState([])
  const [nf, setNf] = useState({ email: '', role: 'partenaire_commercial', pays: [] })
  const [lienInvite, setLienInvite] = useState('')
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const fail = (e) => { setMsg(''); setErr(e?.message || String(e)) }

  async function load() {
    const { data, error } = await supabase.rpc('bo_agents_partenaire')
    if (error) return fail(error)
    setAgents(data || [])
  }
  useEffect(() => { load() }, [])
  useEffect(() => { if (agentPays.length === 1) setNf(f => ({ ...f, pays: [agentPays[0].code] })) }, [agentPays])

  function basculerPays(code) {
    setNf(f => ({ ...f, pays: f.pays.includes(code) ? f.pays.filter(c => c !== code) : [...f.pays, code] }))
  }

  async function creerAgent(e) {
    e.preventDefault()
    if (!nf.email.trim()) return fail('Renseignez l\'e-mail du nouvel agent.')
    if (!nf.pays.length) return fail('Choisissez au moins un pays.')
    setBusy(true); setLienInvite('')
    const { data, error } = await supabase.functions.invoke('admin-create-agent', { body: { email: nf.email.trim(), role: nf.role, pays_codes: nf.pays } })
    setBusy(false)
    if (error || data?.error) return fail(data?.error || await edgeErrorMessage(error))
    setErr(''); setMsg(data.deja_existant
      ? 'Un compte existait déjà avec cet e-mail — rattaché à votre équipe, sans toucher à son mot de passe.'
      : 'Compte créé — transmettez le lien ci-dessous au nouvel agent pour qu\'il choisisse son mot de passe.')
    setLienInvite(data.deja_existant ? '' : (data.action_link || ''))
    setNf({ email: '', role: 'partenaire_commercial', pays: agentPays.length === 1 ? [agentPays[0].code] : [] })
    load()
  }

  const cols = [
    { key: 'full_name', header: 'Agent', render: a => <b style={{ fontWeight: 600 }}>{a.full_name}</b> },
    { key: 'email', header: 'E-mail', optional: '1', muted: true },
    { key: 'plateforme_role', header: 'Rôle', render: a => <Badge tone="accent">{ROLE_LABEL[a.plateforme_role] || a.plateforme_role}</Badge> },
    { key: 'pays_codes', header: 'Pays', render: a => (a.pays_codes || []).join(', ') || '—' },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
      {err && <AlertBanner tone="alarm" title="Action impossible" onDismiss={() => setErr('')}>{err}</AlertBanner>}
      {msg && <AlertBanner tone="ok" title="Fait" onDismiss={() => { setMsg(''); setLienInvite('') }}>
        {msg}
        {lienInvite && <div style={{ marginTop: 'var(--sp-2)', wordBreak: 'break-all', font: '400 13px/1.4 var(--font-ui)' }}>{lienInvite}</div>}
      </AlertBanner>}

      <Panel title="Ajouter un agent">
        <form onSubmit={creerAgent} style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label="E-mail" style={{ flex: '2 1 220px' }}>
            <Input type="email" value={nf.email} onChange={e => setNf({ ...nf, email: e.target.value })} placeholder="agent@exemple.com" />
          </Field>
          <Field label="Rôle" style={{ flex: '1 1 160px' }}>
            <Select value={nf.role} options={ROLE_OPTIONS} onChange={e => setNf({ ...nf, role: e.target.value })} />
          </Field>
          {agentPays.length > 1 && (
            <Field label="Pays" style={{ flex: '2 1 220px' }}>
              <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
                {agentPays.map(p => (
                  <Checkbox key={p.code} checked={nf.pays.includes(p.code)} onChange={() => basculerPays(p.code)} label={p.nom} />
                ))}
              </div>
            </Field>
          )}
          <Button type="submit" tone="dark" disabled={busy}>Ajouter</Button>
        </form>
      </Panel>

      <Panel title="Mon équipe" meta={`${agents.length}`} flush>
        {!agents.length ? <PanelEmpty icon="users" label="Aucun agent pour l'instant." /> : <DataTable columns={cols} rows={agents} />}
      </Panel>
    </div>
  )
}
