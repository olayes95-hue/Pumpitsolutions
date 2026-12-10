import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Panel, PanelEmpty } from '../ds/pumpit/components/core/Panel.jsx'
import { Button } from '../ds/pumpit/components/core/Button.jsx'
import { Badge } from '../ds/pumpit/components/core/Badge.jsx'
import { Field } from '../ds/pumpit/components/forms/Field.jsx'
import { Input } from '../ds/pumpit/components/forms/Input.jsx'
import { Select } from '../ds/pumpit/components/forms/Select.jsx'
import { AlertBanner } from '../ds/pumpit/components/feedback/AlertBanner.jsx'
import { Drawer } from '../ds/pumpit/components/feedback/Drawer.jsx'
import { compressImage, uploadEvidence } from '../lib/image'

const nombre = (v) => { const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return String(v ?? '').trim() === '' || isNaN(n) ? null : n }
const STATUT_TONE = { actif: 'ok', en_preparation: 'warn', inactif: 'idle' }
const STATUT_LABEL = { actif: 'Actif', en_preparation: 'En préparation', inactif: 'Inactif' }

// Référentiel pays (Lot 1 du chantier multi-pays) : chaque pays où PumpIT opère aura sa
// propre ligne (devise, fiscalité, support, contenu légal). Un seul pays existe aujourd'hui
// (BJ, Bénin) — les autres lots (prix, cloisonnement, espace partenaire) s'appuient sur ce
// référentiel sans y revenir.
export default function Pays() {
  const [liste, setListe] = useState([])
  const [formules, setFormules] = useState([])
  const [partenaires, setPartenaires] = useState([])
  const [fiche, setFiche] = useState(null)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [logoBusy, setLogoBusy] = useState(null)

  const fail = (e) => { setMsg(''); setErr(e?.message || String(e)) }
  const ok = (m) => { setErr(''); setMsg(m) }

  async function load() {
    const [p, f, pt] = await Promise.all([
      supabase.from('pays').select('*').order('nom'),
      supabase.from('formules').select('key,label').order('ordre'),
      supabase.from('profiles').select('id, full_name').eq('plateforme_role', 'partenaire_admin').order('full_name'),
    ])
    setListe(p.data || []); setFormules(f.data || []); setPartenaires(pt.data || [])
  }
  useEffect(() => { load() }, [])

  function ouvrirFiche(p) {
    setErr('')
    setFiche(p ? {
      ...p,
      support_telephone: p.support?.telephone || '', support_whatsapp: p.support?.whatsapp || '',
      support_email: p.support?.email || '', support_horaires: p.support?.horaires || '',
      legal_raison_sociale: p.legal?.raison_sociale || '', legal_rccm: p.legal?.rccm || '',
      legal_ifu: p.legal?.ifu || '', legal_adresse: p.legal?.adresse || '', legal_cgu_url: p.legal?.cgu_url || '',
      paiement_texte: (p.paiement || []).join(', '),
    } : {
      nouveau: true, code: '', nom: '', statut: 'en_preparation', devise_symbole: 'F',
      taux_tva: 0, taux_impot_resultat_defaut: 0.001, essai_jours: 30, frais_mise_en_service: 0, redevance_station_mensuelle: 0,
      couleur_primaire: '#00C26A', couleur_sombre: '#0B1F17',
    })
  }

  async function enregistrer(e) {
    e.preventDefault()
    const code = String(fiche.code || '').trim().toUpperCase()
    if (!/^[A-Z]{2}$/.test(code)) return fail('Le code pays doit avoir exactement 2 lettres (ex : BJ, BF, NE).')
    if (!String(fiche.nom || '').trim()) return fail('Donnez un nom au pays.')
    const champs = {
      nom: fiche.nom.trim(), statut: fiche.statut, fuseau_horaire: fiche.fuseau_horaire || null,
      indicatif_telephonique: fiche.indicatif_telephonique || null, devise_symbole: fiche.devise_symbole || 'F',
      taux_tva: nombre(fiche.taux_tva) ?? 0, taux_impot_resultat_defaut: nombre(fiche.taux_impot_resultat_defaut) ?? 0.001,
      essai_jours: nombre(fiche.essai_jours) ?? 30, essai_formule: fiche.essai_formule || null,
      frais_mise_en_service: nombre(fiche.frais_mise_en_service) ?? 0,
      redevance_station_mensuelle: nombre(fiche.redevance_station_mensuelle) ?? 0,
      organisme_controle: String(fiche.organisme_controle || '').trim() || null,
      partenaire_id: fiche.partenaire_id || null,
      couleur_primaire: fiche.couleur_primaire || '#00C26A', couleur_sombre: fiche.couleur_sombre || '#0B1F17',
      support: { telephone: fiche.support_telephone || '', whatsapp: fiche.support_whatsapp || '', email: fiche.support_email || '', horaires: fiche.support_horaires || '' },
      legal: { raison_sociale: fiche.legal_raison_sociale || '', rccm: fiche.legal_rccm || '', ifu: fiche.legal_ifu || '', adresse: fiche.legal_adresse || '', cgu_url: fiche.legal_cgu_url || '' },
      paiement: String(fiche.paiement_texte || '').split(',').map(s => s.trim()).filter(Boolean),
    }
    if (fiche.nouveau) {
      if (liste.some(p => p.code === code)) return fail('Un pays avec ce code existe déjà.')
      const { error } = await supabase.from('pays').insert({ code, ...champs })
      if (error) return fail(error)
      ok('Pays créé.')
    } else {
      const { error } = await supabase.from('pays').update(champs).eq('code', fiche.code)
      if (error) return fail(error)
      ok('Pays modifié.')
    }
    setFiche(null); load()
  }

  // Logo du pays (Lot 9) : même patron que les photos de vitrine_contenu
  // (Reglages.jsx) — bucket "vitrine" déjà public, chemin stocké, URL dérivée à l'affichage.
  async function uploadLogo(colonne, file) {
    if (!file || fiche.nouveau) return
    setErr(''); setMsg(''); setLogoBusy(colonne)
    try {
      const compressed = await compressImage(file)
      const path = await uploadEvidence(supabase, 'vitrine', `marque/${fiche.code}`, compressed)
      const { error } = await supabase.from('pays').update({ [colonne]: path }).eq('code', fiche.code)
      if (error) throw error
      setFiche(f => ({ ...f, [colonne]: path }))
      setMsg('Logo mis à jour.'); load()
    } catch (e) { setErr(e.message || String(e)) }
    finally { setLogoBusy(null) }
  }
  const logoUrl = (path) => path ? supabase.storage.from('vitrine').getPublicUrl(path).data.publicUrl : null

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
      {!fiche && err && <AlertBanner tone="alarm" title="Action impossible" onDismiss={() => setErr('')}>{err}</AlertBanner>}
      {msg && <AlertBanner tone="ok" title="Enregistré" onDismiss={() => setMsg('')}>{msg}</AlertBanner>}

      <Panel title="Pays" meta={`${liste.length}`} actions={<Button size="sm" tone="dark" icon="plus" onClick={() => ouvrirFiche(null)}>Nouveau pays</Button>}>
        {!liste.length ? <PanelEmpty icon="map-pin" label="Aucun pays." /> : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 'var(--sp-4)' }}>
            {liste.map(p => (
              <div key={p.code} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', padding: 'var(--sp-5)', background: 'var(--brume)', borderRadius: 'var(--radius-2)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)' }}>
                  <span style={{ font: '700 18px/1.2 var(--font-display)' }}>{p.nom}</span>
                  <Badge tone={STATUT_TONE[p.statut] || 'idle'}>{STATUT_LABEL[p.statut] || p.statut}</Badge>
                </div>
                <span style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)' }}>
                  {p.code} · devise {p.devise_symbole} · TVA {p.taux_tva}% · essai {p.essai_jours} j
                  {' · '}{p.partenaire_id ? (partenaires.find(pt => pt.id === p.partenaire_id)?.full_name || 'partenaire') : 'direct PumpIT'}
                </span>
                <Button size="sm" style={{ alignSelf: 'flex-start', marginTop: 'auto' }} onClick={() => ouvrirFiche(p)}>Modifier</Button>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Drawer open={!!fiche} title={fiche?.nouveau ? 'Nouveau pays' : fiche?.nom} onClose={() => { setFiche(null); setErr('') }}>
        {fiche && (
          <form onSubmit={enregistrer} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
            {err && <AlertBanner tone="alarm" title="Action impossible" onDismiss={() => setErr('')}>{err}</AlertBanner>}

            <div style={{ font: 'var(--fw-semibold) 14px/1.3 var(--font-ui)' }}>Identité</div>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="Code (2 lettres)" required style={{ flex: '1 1 100px' }}>
                <Input value={fiche.code || ''} disabled={!fiche.nouveau} maxLength={2} onChange={e => setFiche({ ...fiche, code: e.target.value.toUpperCase() })} placeholder="BJ" />
              </Field>
              <Field label="Nom" required style={{ flex: '2 1 200px' }}><Input value={fiche.nom || ''} onChange={e => setFiche({ ...fiche, nom: e.target.value })} placeholder="Bénin" /></Field>
              <Field label="Statut" style={{ flex: '1 1 160px' }}>
                <Select value={fiche.statut} onChange={e => setFiche({ ...fiche, statut: e.target.value })}
                  options={[{ value: 'en_preparation', label: 'En préparation' }, { value: 'actif', label: 'Actif' }, { value: 'inactif', label: 'Inactif' }]} />
              </Field>
            </div>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="Fuseau horaire" style={{ flex: '1 1 180px' }}><Input value={fiche.fuseau_horaire || ''} onChange={e => setFiche({ ...fiche, fuseau_horaire: e.target.value })} placeholder="Africa/Porto-Novo" /></Field>
              <Field label="Indicatif téléphonique" style={{ flex: '1 1 140px' }}><Input value={fiche.indicatif_telephonique || ''} onChange={e => setFiche({ ...fiche, indicatif_telephonique: e.target.value })} placeholder="+229" /></Field>
              <Field label="Devise (symbole)" style={{ flex: '1 1 100px' }}><Input value={fiche.devise_symbole || ''} onChange={e => setFiche({ ...fiche, devise_symbole: e.target.value })} /></Field>
            </div>

            <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: 'var(--sp-4)', font: 'var(--fw-semibold) 14px/1.3 var(--font-ui)' }}>Fiscalité et essai gratuit</div>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="Taux de TVA (%)" style={{ flex: '1 1 120px' }}><Input numeric inputMode="decimal" value={fiche.taux_tva ?? ''} onChange={e => setFiche({ ...fiche, taux_tva: e.target.value })} /></Field>
              <Field label="Taux d'impôt sur le résultat (défaut)" style={{ flex: '1 1 160px' }}><Input numeric inputMode="decimal" value={fiche.taux_impot_resultat_defaut ?? ''} onChange={e => setFiche({ ...fiche, taux_impot_resultat_defaut: e.target.value })} /></Field>
            </div>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="Durée de l'essai gratuit (jours)" style={{ flex: '1 1 140px' }}><Input numeric inputMode="numeric" value={fiche.essai_jours ?? ''} onChange={e => setFiche({ ...fiche, essai_jours: e.target.value })} /></Field>
              <Field label="Offre de l'essai" style={{ flex: '1 1 180px' }}>
                <Select value={fiche.essai_formule || ''} onChange={e => setFiche({ ...fiche, essai_formule: e.target.value })}
                  options={[{ value: '', label: '— aucune —' }, ...formules.map(f => ({ value: f.key, label: f.label }))]} />
              </Field>
              <Field label="Frais de mise en service" style={{ flex: '1 1 160px' }}><Input numeric inputMode="numeric" suffix={fiche.devise_symbole || 'F'} value={fiche.frais_mise_en_service ?? ''} onChange={e => setFiche({ ...fiche, frais_mise_en_service: e.target.value })} /></Field>
            </div>

            <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: 'var(--sp-4)', font: 'var(--fw-semibold) 14px/1.3 var(--font-ui)' }}>Support et légal</div>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="Téléphone assistance" style={{ flex: '1 1 160px' }}><Input value={fiche.support_telephone || ''} onChange={e => setFiche({ ...fiche, support_telephone: e.target.value })} /></Field>
              <Field label="WhatsApp assistance" style={{ flex: '1 1 160px' }}><Input value={fiche.support_whatsapp || ''} onChange={e => setFiche({ ...fiche, support_whatsapp: e.target.value })} /></Field>
            </div>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="Email assistance" style={{ flex: '1 1 200px' }}><Input value={fiche.support_email || ''} onChange={e => setFiche({ ...fiche, support_email: e.target.value })} /></Field>
              <Field label="Horaires assistance" style={{ flex: '1 1 200px' }}><Input value={fiche.support_horaires || ''} onChange={e => setFiche({ ...fiche, support_horaires: e.target.value })} /></Field>
            </div>
            <Field label="Organisme de contrôle" hint="ex : ANM — remplace ce qui est codé en dur aujourd'hui, câblage dans un lot suivant.">
              <Input value={fiche.organisme_controle || ''} onChange={e => setFiche({ ...fiche, organisme_controle: e.target.value })} />
            </Field>
            <Field label="Partenaire responsable" hint="Attribuer un partenaire lui donne automatiquement accès à ce pays (agent_pays).">
              <Select value={fiche.partenaire_id || ''} onChange={e => setFiche({ ...fiche, partenaire_id: e.target.value || null })}
                options={[{ value: '', label: '— Direct PumpIT —' }, ...partenaires.map(pt => ({ value: pt.id, label: pt.full_name }))]} />
            </Field>
            <Field label="Moyens de paiement acceptés" hint="Séparés par des virgules."><Input value={fiche.paiement_texte || ''} onChange={e => setFiche({ ...fiche, paiement_texte: e.target.value })} placeholder="Mobile Money, espèces, virement" /></Field>

            <div style={{ borderTop: '1px solid var(--border-hairline)', paddingTop: 'var(--sp-4)', font: 'var(--fw-semibold) 14px/1.3 var(--font-ui)' }}>Image de marque</div>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="Couleur principale" hint="Vert PumpIT par défaut." style={{ flex: '1 1 160px' }}>
                <input type="color" value={fiche.couleur_primaire || '#00C26A'} onChange={e => setFiche({ ...fiche, couleur_primaire: e.target.value })} style={{ width: 56, height: 36, border: '1px solid var(--border-default)', borderRadius: 'var(--radius-1)', cursor: 'pointer' }} />
              </Field>
              <Field label="Couleur sombre" hint="Fond foncé / navigation." style={{ flex: '1 1 160px' }}>
                <input type="color" value={fiche.couleur_sombre || '#0B1F17'} onChange={e => setFiche({ ...fiche, couleur_sombre: e.target.value })} style={{ width: 56, height: 36, border: '1px solid var(--border-default)', borderRadius: 'var(--radius-1)', cursor: 'pointer' }} />
              </Field>
            </div>
            {fiche.nouveau ? (
              <span style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)' }}>Enregistrez d'abord le pays pour pouvoir y téléverser un logo.</span>
            ) : (
              <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
                <Field label="Logo principal (foncé sur fond clair)" style={{ flex: '1 1 220px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)' }}>
                    {logoUrl(fiche.logo_principal) && <img src={logoUrl(fiche.logo_principal)} alt="" style={{ height: 32, background: 'var(--brume)', borderRadius: 'var(--radius-1)', padding: 4 }} />}
                    <Input type="file" accept="image/*" disabled={logoBusy === 'logo_principal'} onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) uploadLogo('logo_principal', f) }} />
                  </div>
                </Field>
                <Field label="Logo inverse (clair sur fond foncé)" style={{ flex: '1 1 220px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)' }}>
                    {logoUrl(fiche.logo_inverse) && <img src={logoUrl(fiche.logo_inverse)} alt="" style={{ height: 32, background: 'var(--nuit)', borderRadius: 'var(--radius-1)', padding: 4 }} />}
                    <Input type="file" accept="image/*" disabled={logoBusy === 'logo_inverse'} onChange={e => { const f = e.target.files[0]; e.target.value = ''; if (f) uploadLogo('logo_inverse', f) }} />
                  </div>
                </Field>
              </div>
            )}
            <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
              <Field label="Raison sociale (mentions légales)" style={{ flex: '2 1 220px' }}><Input value={fiche.legal_raison_sociale || ''} onChange={e => setFiche({ ...fiche, legal_raison_sociale: e.target.value })} /></Field>
              <Field label="RCCM" style={{ flex: '1 1 140px' }}><Input value={fiche.legal_rccm || ''} onChange={e => setFiche({ ...fiche, legal_rccm: e.target.value })} /></Field>
              <Field label="IFU" style={{ flex: '1 1 140px' }}><Input value={fiche.legal_ifu || ''} onChange={e => setFiche({ ...fiche, legal_ifu: e.target.value })} /></Field>
            </div>
            <Field label="Adresse (mentions légales)"><Input value={fiche.legal_adresse || ''} onChange={e => setFiche({ ...fiche, legal_adresse: e.target.value })} /></Field>
            <Field label="Redevance par station et par mois (partenaire)" hint="Sans objet tant qu'aucun partenaire n'est rattaché à ce pays."><Input numeric inputMode="numeric" suffix={fiche.devise_symbole || 'F'} value={fiche.redevance_station_mensuelle ?? ''} onChange={e => setFiche({ ...fiche, redevance_station_mensuelle: e.target.value })} /></Field>

            <Button type="submit" tone="primary" style={{ alignSelf: 'flex-start' }}>{fiche.nouveau ? 'Créer le pays' : 'Enregistrer'}</Button>
          </form>
        )}
      </Drawer>
    </div>
  )
}
