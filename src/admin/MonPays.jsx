import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth.jsx'
import { Panel, PanelEmpty } from '../ds/pumpit/components/core/Panel.jsx'
import { Button } from '../ds/pumpit/components/core/Button.jsx'
import { Field } from '../ds/pumpit/components/forms/Field.jsx'
import { Input } from '../ds/pumpit/components/forms/Input.jsx'
import { Select } from '../ds/pumpit/components/forms/Select.jsx'
import { AlertBanner } from '../ds/pumpit/components/feedback/AlertBanner.jsx'
import { Drawer } from '../ds/pumpit/components/feedback/Drawer.jsx'

const nombre = (v) => { const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return String(v ?? '').trim() === '' || isNaN(n) ? null : n }
const vide = (s) => { const t = String(s ?? '').trim(); return t === '' ? null : t }

// Paramètres du pays, dans les limites accordées à un partenaire (permission dédiée
// parametres_pays, Lot 5) : prix au-dessus du plancher, promotions, frais de mise en
// service, contacts, moyens de paiement, contenu vitrine (identité/contact — les photos
// et témoignages restent réglés par PumpIT pour l'instant). Jamais le plancher lui-même,
// jamais la TVA/l'essai/le préfixe de facture — voir partenaire_modifier_prix/
// partenaire_modifier_pays, qui n'écrivent que ces colonnes précises.
export default function MonPays() {
  const { agentPays, agentCan } = useAuth()
  const [paysTous, setPaysTous] = useState([])
  // PumpIT (permission 'pays') n'a pas de ligne agent_pays — il voit tous les pays actifs
  // plutôt que seulement « ses » pays, pour pouvoir régler les prix d'un pays avant ou
  // sans partenaire rattaché.
  const paysSelectionnables = agentPays.length ? agentPays : (agentCan('pays') ? paysTous : [])
  const [paysCode, setPaysCode] = useState('')
  const [offres, setOffres] = useState([])
  const [pays, setPays] = useState(null)
  const [vc, setVc] = useState(null)
  const [fiche, setFiche] = useState(null)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')

  const fail = (e) => { setMsg(''); setErr(e?.message || String(e)) }
  const ok = (m) => { setErr(''); setMsg(m) }

  useEffect(() => {
    if (agentPays.length || !agentCan('pays')) return
    supabase.from('pays').select('code, nom, devise_symbole').eq('statut', 'actif').order('nom').then(({ data }) => setPaysTous(data || []))
  }, [agentPays, agentCan])
  useEffect(() => { if (!paysCode && paysSelectionnables[0]) setPaysCode(paysSelectionnables[0].code) }, [paysSelectionnables])

  async function load() {
    if (!paysCode) return
    const [o, p, v] = await Promise.all([
      supabase.from('formules_prix_pays').select('*, formules(label, ordre)').eq('pays_code', paysCode),
      supabase.from('pays').select('*').eq('code', paysCode).maybeSingle(),
      supabase.from('vitrine_contenu').select('*').eq('pays_code', paysCode).maybeSingle(),
    ])
    setOffres((o.data || []).sort((a, b) => (a.formules?.ordre || 0) - (b.formules?.ordre || 0)))
    setPays(p.data || null)
    setVc(v.data || { pays_code: paysCode })
  }
  useEffect(() => { load() }, [paysCode])

  function ouvrirFiche(o) {
    setErr('')
    setFiche({ ...o })
  }

  async function enregistrerPrix(e) {
    e.preventDefault()
    const { error } = await supabase.rpc('partenaire_modifier_prix', {
      p_pays_code: paysCode, p_formule: fiche.formule, p_prix_mensuel: nombre(fiche.prix_mensuel) ?? 0,
      p_promo_mensuel: nombre(fiche.promo_mensuel), p_promo_annuel: nombre(fiche.promo_annuel),
      p_promo_debut: fiche.promo_debut || null, p_promo_fin: fiche.promo_fin || null, p_promo_label: vide(fiche.promo_label),
    })
    if (error) return fail(error)
    ok('Prix enregistré.'); setFiche(null); load()
  }

  async function enregistrerPaysChamps(champs, message) {
    const { error } = await supabase.rpc('partenaire_modifier_pays', {
      p_pays_code: paysCode, p_frais_mise_en_service: nombre(champs.frais_mise_en_service) ?? 0,
      p_support: champs.support, p_paiement: champs.paiement,
    })
    if (error) return fail(error)
    ok(message); load()
  }

  async function enregistrerVitrine(champs, message) {
    const { error } = await supabase.from('vitrine_contenu').upsert({ pays_code: paysCode, ...vc, ...champs }, { onConflict: 'pays_code' })
    if (error) return fail(error)
    ok(message); load()
  }

  if (!paysSelectionnables.length) return <PanelEmpty icon="map-pin" label="Aucun pays ne vous est encore rattaché." />

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
      {!fiche && err && <AlertBanner tone="alarm" title="Action impossible" onDismiss={() => setErr('')}>{err}</AlertBanner>}
      {msg && <AlertBanner tone="ok" title="Enregistré" onDismiss={() => setMsg('')}>{msg}</AlertBanner>}

      {paysSelectionnables.length > 1 && (
        <Field label="Pays" style={{ maxWidth: 260 }}>
          <Select value={paysCode} options={paysSelectionnables.map(p => ({ value: p.code, label: p.nom }))} onChange={e => setPaysCode(e.target.value)} />
        </Field>
      )}

      {pays && (
        <Panel title="Offres et prix" meta={`${offres.length}`}>
          {!offres.length ? <PanelEmpty icon="package" label="Aucune offre réglée pour ce pays." /> : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 'var(--sp-4)' }}>
              {offres.map(o => (
                <div key={o.formule} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', padding: 'var(--sp-5)', background: 'var(--brume)', borderRadius: 'var(--radius-2)' }}>
                  <span style={{ font: '700 17px/1.2 var(--font-display)' }}>{o.formules?.label || o.formule}</span>
                  <span style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)' }}>
                    {Number(o.prix_mensuel).toLocaleString('fr-FR')} {pays.devise_symbole} / mois · plancher {Number(o.plancher_mensuel).toLocaleString('fr-FR')} {pays.devise_symbole}
                  </span>
                  {o.promo_label && <span style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--vert-pump)' }}>Promo : {o.promo_label}</span>}
                  <Button size="sm" style={{ alignSelf: 'flex-start', marginTop: 'auto' }} onClick={() => ouvrirFiche(o)}>Modifier</Button>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}

      {pays && (
        <Panel title="Frais, contacts et moyens de paiement">
          <form onSubmit={e => { e.preventDefault(); enregistrerPaysChamps({
            frais_mise_en_service: pays.frais_mise_en_service,
            support: { telephone: pays.support_telephone_edit ?? pays.support?.telephone, whatsapp: pays.support_whatsapp_edit ?? pays.support?.whatsapp, email: pays.support_email_edit ?? pays.support?.email, horaires: pays.support_horaires_edit ?? pays.support?.horaires },
            paiement: pays.paiement,
          }, 'Paramètres du pays enregistrés.') }} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="Frais de mise en service" style={{ flex: '1 1 180px' }}>
                <Input numeric inputMode="numeric" suffix={pays.devise_symbole} value={pays.frais_mise_en_service ?? ''} onChange={e => setPays({ ...pays, frais_mise_en_service: e.target.value })} />
              </Field>
              <Field label="Moyens de paiement acceptés" hint="Séparés par des virgules." style={{ flex: '2 1 240px' }}>
                <Input value={(pays.paiement || []).join(', ')} onChange={e => setPays({ ...pays, paiement: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} placeholder="Mobile Money, espèces, virement" />
              </Field>
            </div>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="Téléphone assistance" style={{ flex: '1 1 160px' }}><Input value={pays.support_telephone_edit ?? pays.support?.telephone ?? ''} onChange={e => setPays({ ...pays, support_telephone_edit: e.target.value })} /></Field>
              <Field label="WhatsApp assistance" style={{ flex: '1 1 160px' }}><Input value={pays.support_whatsapp_edit ?? pays.support?.whatsapp ?? ''} onChange={e => setPays({ ...pays, support_whatsapp_edit: e.target.value })} /></Field>
              <Field label="Email assistance" style={{ flex: '1 1 200px' }}><Input value={pays.support_email_edit ?? pays.support?.email ?? ''} onChange={e => setPays({ ...pays, support_email_edit: e.target.value })} /></Field>
              <Field label="Horaires assistance" style={{ flex: '1 1 200px' }}><Input value={pays.support_horaires_edit ?? pays.support?.horaires ?? ''} onChange={e => setPays({ ...pays, support_horaires_edit: e.target.value })} /></Field>
            </div>
            <Button type="submit" tone="primary" style={{ alignSelf: 'flex-start' }}>Enregistrer</Button>
          </form>
        </Panel>
      )}

      {vc && (
        <Panel title="Contenu du site vitrine" meta="pumpits.fr">
          <form onSubmit={e => { e.preventDefault(); enregistrerVitrine({
            raison_sociale: vide(vc.raison_sociale), forme_juridique: vide(vc.forme_juridique), capital_social: vide(vc.capital_social),
            siege_social: vide(vc.siege_social), rccm_siret: vide(vc.rccm_siret), tva_intracom: vide(vc.tva_intracom),
            directeur_publication: vide(vc.directeur_publication), email_contact: vide(vc.email_contact),
            telephone_contact: vide(vc.telephone_contact), whatsapp_contact: vide(vc.whatsapp_contact),
          }, 'Contenu du site vitrine enregistré.') }} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
            <span style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)' }}>
              Affiché sur les mentions légales et le pied de page du site vitrine pour votre pays. Photos et témoignages restent réglés par PumpIT.
            </span>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="Raison sociale" style={{ flex: '1 1 220px' }}><Input value={vc.raison_sociale || ''} onChange={e => setVc({ ...vc, raison_sociale: e.target.value })} /></Field>
              <Field label="Forme juridique" style={{ flex: '1 1 160px' }}><Input value={vc.forme_juridique || ''} onChange={e => setVc({ ...vc, forme_juridique: e.target.value })} /></Field>
              <Field label="Capital social" style={{ flex: '1 1 160px' }}><Input value={vc.capital_social || ''} onChange={e => setVc({ ...vc, capital_social: e.target.value })} /></Field>
            </div>
            <Field label="Siège social"><Input value={vc.siege_social || ''} onChange={e => setVc({ ...vc, siege_social: e.target.value })} /></Field>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="RCCM / SIRET" style={{ flex: '1 1 160px' }}><Input value={vc.rccm_siret || ''} onChange={e => setVc({ ...vc, rccm_siret: e.target.value })} /></Field>
              <Field label="TVA intracommunautaire" style={{ flex: '1 1 160px' }}><Input value={vc.tva_intracom || ''} onChange={e => setVc({ ...vc, tva_intracom: e.target.value })} /></Field>
              <Field label="Directeur de la publication" style={{ flex: '1 1 200px' }}><Input value={vc.directeur_publication || ''} onChange={e => setVc({ ...vc, directeur_publication: e.target.value })} /></Field>
            </div>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="E-mail de contact (public)" style={{ flex: '1 1 200px' }}><Input type="email" value={vc.email_contact || ''} onChange={e => setVc({ ...vc, email_contact: e.target.value })} /></Field>
              <Field label="Téléphone de contact (public)" style={{ flex: '1 1 180px' }}><Input type="tel" value={vc.telephone_contact || ''} onChange={e => setVc({ ...vc, telephone_contact: e.target.value })} /></Field>
              <Field label="WhatsApp (public)" style={{ flex: '1 1 180px' }}><Input type="tel" value={vc.whatsapp_contact || ''} onChange={e => setVc({ ...vc, whatsapp_contact: e.target.value })} /></Field>
            </div>
            <Button type="submit" tone="primary" style={{ alignSelf: 'flex-start' }}>Enregistrer</Button>
          </form>
        </Panel>
      )}

      <Drawer open={!!fiche} title={fiche?.formules?.label || fiche?.formule} onClose={() => { setFiche(null); setErr('') }}>
        {fiche && (
          <form onSubmit={enregistrerPrix} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
            {err && <AlertBanner tone="alarm" title="Action impossible" onDismiss={() => setErr('')}>{err}</AlertBanner>}
            <Field label="Prix mensuel" hint={`Ne peut pas être inférieur au plancher (${Number(fiche.plancher_mensuel).toLocaleString('fr-FR')} ${pays?.devise_symbole}).`}>
              <Input numeric inputMode="numeric" suffix={pays?.devise_symbole} value={fiche.prix_mensuel ?? ''} onChange={e => setFiche({ ...fiche, prix_mensuel: e.target.value })} />
            </Field>
            <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: 'var(--sp-4)', font: 'var(--fw-semibold) 14px/1.3 var(--font-ui)' }}>Promotion (optionnelle)</div>
            <Field label="Libellé"><Input value={fiche.promo_label || ''} onChange={e => setFiche({ ...fiche, promo_label: e.target.value })} placeholder="Offre de lancement" /></Field>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="Prix mensuel promo" style={{ flex: '1 1 160px' }}><Input numeric inputMode="numeric" suffix={pays?.devise_symbole} value={fiche.promo_mensuel ?? ''} onChange={e => setFiche({ ...fiche, promo_mensuel: e.target.value })} /></Field>
              <Field label="Prix annuel promo" style={{ flex: '1 1 160px' }}><Input numeric inputMode="numeric" suffix={pays?.devise_symbole} value={fiche.promo_annuel ?? ''} onChange={e => setFiche({ ...fiche, promo_annuel: e.target.value })} /></Field>
            </div>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="Début" style={{ flex: '1 1 140px' }}><Input type="date" value={fiche.promo_debut || ''} onChange={e => setFiche({ ...fiche, promo_debut: e.target.value })} /></Field>
              <Field label="Fin" style={{ flex: '1 1 140px' }}><Input type="date" value={fiche.promo_fin || ''} onChange={e => setFiche({ ...fiche, promo_fin: e.target.value })} /></Field>
            </div>
            <Button type="submit" tone="primary" style={{ alignSelf: 'flex-start' }}>Enregistrer</Button>
          </form>
        )}
      </Drawer>
    </div>
  )
}
