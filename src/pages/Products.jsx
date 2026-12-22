import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth.jsx'
import { useStation } from '../lib/station.jsx'
import { useOffre } from '../lib/offre.jsx'
import { fcfa } from '../lib/format'
import { Badge } from '../ds/pumpit/components/core/Badge.jsx'
import { numFR } from '../lib/format'
import { Panel, PanelEmpty } from '../ds/pumpit/components/core/Panel.jsx'
import { Button } from '../ds/pumpit/components/core/Button.jsx'
import { Input } from '../ds/pumpit/components/forms/Input.jsx'
import { Select } from '../ds/pumpit/components/forms/Select.jsx'
import { Checkbox } from '../ds/pumpit/components/forms/Checkbox.jsx'
import { Field } from '../ds/pumpit/components/forms/Field.jsx'
import { AlertBanner } from '../ds/pumpit/components/feedback/AlertBanner.jsx'
import { DataTable } from '../ds/pumpit/components/data/DataTable.jsx'
import { Pagination } from '../ds/pumpit/components/data/Pagination.jsx'
import { Tabs } from '../ds/pumpit/components/navigation/Tabs.jsx'
import PriceHistory from './PriceHistory.jsx'
import { resolveProductsForStation, orStationOuPartage } from '../lib/products'
import { exportRowsToCsv } from '../lib/csv'
import { readCsvFile, parseCsv } from '../lib/bankImport'

const CATS = ['gaz', 'lubrifiant', 'superette', 'autre']
const UNITES = ['bouteille', 'bidon', 'carton', 'fût', 'unité', 'litre', 'valeur']
const UNITE_OPTIONS = UNITES.map(u => ({ value: u, label: u }))
const CAT_OPTIONS = CATS.map(c => ({ value: c, label: c }))
// « Carburant » est un bouton d'onglet en plus, pas une catégorie de la table `products` :
// un seul essence + un seul gasoil par station (table `settings`), jamais un catalogue.
// « gaz_promo » (dépôt-vente, migration_v149) rejoint la liste seulement si l'offre l'inclut.
const CAT_LABEL = { gaz_promo: 'Gaz promo' }

// Export/import Excel (CSV) du catalogue — demande explicite : le tableau à l'écran devient
// illisible avec autant de colonnes, remplir en masse (ex : les prix d'achat manquants) est
// bien plus pratique dans un tableur. Mêmes colonnes dans les deux sens pour que le fichier
// réexporté après modification se réimporte sans y retoucher. "Nom" sert de clé (jamais
// modifiable à l'import — un nom changé crée une ligne "introuvable", pas un renommage).
function colonnesCsv(cat) {
  const base = [['Nom', 'nom'], ['Unité', 'unite']]
  const condit = (cat === 'lubrifiant' || cat === 'superette') ? [['Conditionnement', 'conditionnement_nom'], ['Qté/condit.', 'conditionnement_qte'], ['Prix du gros (achat)', 'prix_achat_gros']] : []
  const prix = [['Prix achat', 'prix_achat'], ['Prix vente', 'prix_vente']]
  const gros = cat === 'superette' ? [['Prix vente (gros)', 'prix_vente_gros']] : []
  const consigne = cat === 'gaz' ? [['Consigne (achat)', 'consigne_prix_achat'], ['Consigne (vente)', 'consigne_prix']] : []
  const fin = [['Seuil', 'seuil'], ['Actif', 'actif']]
  return [...base, ...condit, ...prix, ...gros, ...consigne, ...fin]
}

function FormSection({ title, children }) {
  return (
    <div style={{ padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', border: '1px solid var(--border-hairline)' }}>
      <div style={{ font: 'var(--fw-semibold) 13px/1.25 var(--font-ui)', color: 'var(--text-muted)', marginBottom: 'var(--sp-3)' }}>{title}</div>
      {children}
    </div>
  )
}

export default function Products() {
  const { isAdmin, can, session } = useAuth()
  const { stationId } = useStation()
  const { has } = useOffre()
  const DISPLAY_CATS = ['carburant', ...CATS, ...(has('gaz_promo') ? ['gaz_promo'] : [])]
  // peutEditerDirect : écrit directement products.prix_* (admin). peutProposer : accès en
  // mode "proposition" (chef de piste, voir migration_v139) — toute modification de prix
  // passe par product_price_requests, jamais d'écriture directe sur products pour ce profil.
  const peutEditerDirect = isAdmin || can('manage_products')
  const peutProposer = !peutEditerDirect && can('propose_prices')
  // view_price_history seul (ex. directeur) : le catalogue au complet, en pure lecture — ni
  // édition directe, ni proposition (cette permission ne donne que la consultation de
  // l'historique, voir migration_v101 ; étendu ici à la vue du catalogue lui-même).
  const peutVoirSeul = !peutEditerDirect && !peutProposer && (isAdmin || can('view_price_history'))
  // Catalogue : réservé à qui gère les produits, qui peut proposer un prix, ou qui peut au
  // moins consulter (view_price_history). Historique des prix : même permission, autre onglet.
  const TABS = [
    (peutEditerDirect || peutProposer || peutVoirSeul) && { value: 'catalogue', label: 'Catalogue' },
    (isAdmin || can('view_price_history')) && { value: 'prix', label: 'Historique des prix' },
  ].filter(Boolean)
  const [tab, setTab] = useState(() => TABS[0]?.value || 'catalogue')
  const [list, setList] = useState([])
  const [cat, setCat] = useState('gaz')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(50)
  const [dirty, setDirty] = useState(() => new Set())
  const [saving, setSaving] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [nf, setNf] = useState({ nom: '', unite: 'unité', prix_achat: '', prix_vente: '', seuil: '', consigne_prix: '', consigne_prix_achat: '' })
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('')
  const [settings, setSettings] = useState(null)
  // Mode "proposition" : valeur d'origine (pour calculer prix_actuel) + mes demandes en
  // cours, pour ne pas en reproposer une deuxième tant que la première n'est pas traitée.
  const [original, setOriginal] = useState({})
  const [mesDemandes, setMesDemandes] = useState([])
  const [pendingSel, setPendingSel] = useState(() => new Set())
  const [pendingBusy, setPendingBusy] = useState(false)
  // Prix d'achat par fournisseur (liste de référence, demande explicite : "les prix sont
  // associés à des fournisseurs, je peux avoir différents prix") — indépendant de prix_achat
  // (le coût retenu pour la valorisation du stock) : juste une liste à consulter avant de
  // commander, par (categorie, nom, fournisseur), jamais spécifique à une station.
  const [suppliers, setSuppliers] = useState([])
  const [supplierPrices, setSupplierPrices] = useState([])
  const [fournisseurFor, setFournisseurFor] = useState(null)   // null | {categorie, nom}
  const [fournisseurDraft, setFournisseurDraft] = useState({ supplier_id: '', prix_achat: '' })
  const [fournisseurBusy, setFournisseurBusy] = useState(false)
  async function loadFournisseurs() {
    const [s, sp] = await Promise.all([
      supabase.from('suppliers').select('*').order('nom'),
      supabase.from('product_supplier_prices').select('*, suppliers(nom)'),
    ])
    setSuppliers(s.data || []); setSupplierPrices(sp.data || [])
  }
  function ouvrirFournisseurs(p) { setFournisseurFor({ categorie: p.categorie, nom: p.nom }); setFournisseurDraft({ supplier_id: '', prix_achat: '' }); setErr('') }
  async function ajouterPrixFournisseur() {
    if (!fournisseurFor || !fournisseurDraft.supplier_id || !numFR(fournisseurDraft.prix_achat)) return
    setFournisseurBusy(true); setErr('')
    const { error } = await supabase.from('product_supplier_prices').upsert({
      categorie: fournisseurFor.categorie, nom: fournisseurFor.nom,
      supplier_id: Number(fournisseurDraft.supplier_id), prix_achat: numFR(fournisseurDraft.prix_achat),
      updated_by: session.user.id,
    }, { onConflict: 'organisation_id,categorie,nom,supplier_id' })
    setFournisseurBusy(false)
    if (error) { setErr(error.message); return }
    setFournisseurDraft({ supplier_id: '', prix_achat: '' }); loadFournisseurs()
  }
  async function supprimerPrixFournisseur(id) { await supabase.from('product_supplier_prices').delete().eq('id', id); loadFournisseurs() }

  async function load() {
    // Catalogue effectif de LA STATION ACTIVE (station picker global) : la ligne propre à la
    // station prévaut sur la ligne partagée si elle existe (migration_v230 — "on peut ne pas
    // avoir les mêmes prix pour les deux stations"). Changer de station dans le picker montre
    // donc le catalogue de cette station-là.
    const { data } = await orStationOuPartage(supabase.from('products').select('*'), stationId).order('categorie').order('ordre')
    const resolved = resolveProductsForStation(data, stationId)
    setList(resolved)
    setOriginal(Object.fromEntries(resolved.map(p => [p.id, { nom: p.nom, categorie: p.categorie, prix_achat: p.prix_achat, prix_vente: p.prix_vente, consigne_prix: p.consigne_prix, consigne_prix_achat: p.consigne_prix_achat }])))
  }
  async function loadMesDemandes() {
    if (!peutProposer || !session?.user?.id) return
    const { data } = await supabase.from('product_price_requests').select('*, products(nom, categorie)').eq('demande_par', session.user.id).order('demande_at', { ascending: false })
    setMesDemandes(data || [])
  }
  useEffect(() => { load() }, [stationId])
  useEffect(() => { loadMesDemandes() }, [peutProposer, session?.user?.id])
  useEffect(() => { loadFournisseurs() }, [])
  useEffect(() => { supabase.from('settings').select('*').maybeSingle().then(({ data }) => setSettings(data || {})) }, [])
  // Marge = prix de vente − prix d'achat : ce n'est pas une donnée saisie indépendamment,
  // juste l'écart entre deux prix déjà renseignés ci-dessus — jamais modifiable à la main.
  // L'essence sert de référence pour marge_unitaire (colonne unique côté base, voir
  // commission_carburant dans v_ventes_mensuelles — même marge appliquée aux deux
  // carburants) ; le gasoil est affiché à côté pour repérer un écart éventuel.
  const margeEssence = (numFR(settings?.essence_pv) != null && numFR(settings?.essence_pa) != null) ? numFR(settings.essence_pv) - numFR(settings.essence_pa) : null
  const margeGasoil = (numFR(settings?.gasoil_pv) != null && numFR(settings?.gasoil_pa) != null) ? numFR(settings.gasoil_pv) - numFR(settings.gasoil_pa) : null
  async function saveCarburant(e) {
    e.preventDefault(); setErr('')
    const { error } = await supabase.from('settings').update({
      essence_pv: numFR(settings.essence_pv), gasoil_pv: numFR(settings.gasoil_pv),
      marge_unitaire: margeEssence ?? margeGasoil ?? 0,
      essence_pa: numFR(settings.essence_pa), gasoil_pa: numFR(settings.gasoil_pa),
    }).eq('organisation_id', settings.organisation_id)
    error ? setErr(error.message) : flash('Prix carburant enregistrés')
  }
  useEffect(() => { setPage(1) }, [cat, search])
  const flash = (m) => { setMsg(m); setErr(''); setTimeout(() => setMsg(''), 2000) }
  // Prix du gros (carton) renseigné + conditionnement connu => le prix d'achat unité se déduit
  // (gros ÷ qté/condit.) au lieu d'être tapé à la main ; reste modifiable ensuite si besoin.
  const up = (id, k, v) => {
    setDirty(d => new Set(d).add(id))
    setList(p => p.map(x => {
      if (x.id !== id) return x
      const next = { ...x, [k]: v }
      if (k === 'prix_achat_gros' || k === 'conditionnement_qte') {
        const gros = numFR(k === 'prix_achat_gros' ? v : next.prix_achat_gros)
        const qte = numFR(k === 'conditionnement_qte' ? v : next.conditionnement_qte)
        if (gros && qte) next.prix_achat = String(Math.round(gros / qte))
      }
      return next
    }))
  }

  async function add(e) {
    e.preventDefault(); setErr(''); if (!nf.nom) return
    const { error } = await supabase.from('products').insert({
      categorie: cat, nom: nf.nom, unite: nf.unite,
      prix_achat: numFR(nf.prix_achat), prix_vente: numFR(nf.prix_vente), seuil: numFR(nf.seuil) ?? 0,
      consigne_prix: cat === 'gaz' ? numFR(nf.consigne_prix) : null,
      consigne_prix_achat: cat === 'gaz' ? numFR(nf.consigne_prix_achat) : null,
      ordre: (list.filter(p => p.categorie === cat).length + 1) * 10 })
    if (error) setErr(error.message); else { setNf({ nom: '', unite: 'unité', prix_achat: '', prix_vente: '', seuil: '', consigne_prix: '', consigne_prix_achat: '' }); flash('Produit ajouté'); load() }
  }
  const productPayload = (p) => ({
    nom: p.nom, unite: p.unite, prix_achat: numFR(p.prix_achat), prix_vente: numFR(p.prix_vente),
    seuil: numFR(p.seuil) ?? 0, actif: p.actif, ordre: numFR(p.ordre),
    unite_stock: p.unite_stock || null, conditionnement_nom: p.conditionnement_nom || null,
    conditionnement_qte: numFR(p.conditionnement_qte), prix_achat_gros: numFR(p.prix_achat_gros),
    prix_vente_gros: numFR(p.prix_vente_gros),
    consigne_prix: numFR(p.consigne_prix), consigne_prix_achat: numFR(p.consigne_prix_achat) })
  // nom/categorie restent une identité de catalogue, jamais station-spécifique (renommer ne
  // doit pas "forker" le produit) — mise à jour directe sur la ligne visible si elles changent.
  // Tout le reste (prix, seuil, unité, conditionnement, actif, ordre...) passe par la RPC
  // station-aware : p.id peut être la ligne PARTAGÉE, l'écrire directement changerait la valeur
  // pour toutes les stations qui n'ont pas encore leur propre dérogation (migration_v230/v232).
  async function save(p) {
    const orig = original[p.id] || {}
    if (p.nom !== orig.nom || p.categorie !== orig.categorie) {
      const { error } = await supabase.from('products').update({ nom: p.nom, categorie: p.categorie }).eq('id', p.id)
      if (error) { setErr(error.message); return false }
    }
    const { error } = await supabase.rpc('definir_infos_produit_station', {
      p_categorie: orig.categorie || p.categorie, p_nom: orig.nom || p.nom, p_station_id: stationId,
      p_seuil: numFR(p.seuil) ?? 0, p_unite: p.unite, p_actif: p.actif, p_ordre: numFR(p.ordre),
      p_unite_stock: p.unite_stock || null, p_conditionnement_nom: p.conditionnement_nom || null,
      p_conditionnement_qte: numFR(p.conditionnement_qte), p_prix_achat_gros: numFR(p.prix_achat_gros),
      p_prix_achat: numFR(p.prix_achat), p_prix_vente: numFR(p.prix_vente),
      p_prix_vente_gros: numFR(p.prix_vente_gros),
      p_consigne_prix: numFR(p.consigne_prix), p_consigne_prix_achat: numFR(p.consigne_prix_achat),
    })
    if (error) { setErr(error.message); return false }
    setDirty(d => { const n = new Set(d); n.delete(p.id); return n })
    return true
  }
  async function saveOne(p) { (await save(p)) ? flash('Enregistré') : null; load() }
  async function saveAll() {
    const toSave = list.filter(p => dirty.has(p.id))
    if (!toSave.length) return
    setSaving(true)
    const results = await Promise.all(toSave.map(save))
    setSaving(false)
    const failed = results.includes(false)
    if (failed) setErr('Échec de l\'enregistrement de certains produits')
    else { setDirty(new Set()); flash(`${toSave.length} produit(s) enregistré(s)`); load() }
  }
  async function del(id) { await supabase.from('products').delete().eq('id', id); load() }

  // Export/import CSV (Excel) du catalogue de la catégorie affichée — demande explicite de
  // l'utilisateur, le tableau à l'écran devenant trop chargé pour remplir en masse.
  const [importBusy, setImportBusy] = useState(false)
  const importFileRef = useRef(null)
  function exportCsv() {
    const cols = colonnesCsv(cat)
    const rows = list.filter(p => p.categorie === cat).map(p => ({ ...p, actif: p.actif ? 'Oui' : 'Non' }))
    exportRowsToCsv(`produits_${cat}.csv`, cols, rows)
  }
  async function importCsv(file) {
    setImportBusy(true); setErr(''); setMsg('')
    const text = await readCsvFile(file)
    const { headers, rows } = parseCsv(text)
    const cols = colonnesCsv(cat)
    const idx = cols.map(([header]) => headers.findIndex(h => h.trim().toLowerCase() === header.toLowerCase()))
    const nomIdx = idx[0]
    if (nomIdx < 0) { setImportBusy(false); setErr('Colonne "Nom" introuvable dans le fichier — a-t-il été exporté depuis cet écran ?'); return }
    let ok = 0; const echecs = []
    for (const row of rows) {
      const nom = (row[nomIdx] || '').trim()
      if (!nom) continue
      const existant = list.find(p => p.categorie === cat && p.nom === nom)
      if (!existant) { echecs.push(`${nom} (introuvable)`); continue }
      const patch = { ...existant }
      cols.forEach(([, key], i) => {
        if (key === 'nom' || idx[i] < 0) return
        const v = row[idx[i]]
        patch[key] = key === 'actif' ? /^(oui|1|true|vrai)$/i.test((v || '').trim()) : v
      })
      if (!(await save(patch))) echecs.push(`${nom} (échec)`)
      else ok++
    }
    setImportBusy(false)
    if (echecs.length) setErr(`${ok} produit(s) mis à jour, ${echecs.length} échec(s) : ${echecs.join(', ')}`)
    else flash(`${ok} produit(s) mis à jour depuis le fichier`)
    load()
  }

  // Mode "proposition" (chef de piste) : jamais d'écriture directe sur products — une ligne
  // par champ de prix réellement changé dans product_price_requests (migration_v139), que la
  // hiérarchie devra valider. prix_actuel vient de `original` (valeur au chargement), pas de
  // la valeur en cours de saisie dans `list`, pour rester correct même après plusieurs frappes.
  const PRICE_FIELDS = ['prix_achat', 'prix_vente', 'consigne_prix', 'consigne_prix_achat']
  function pendingDemande(productId, champ) {
    return mesDemandes.find(d => d.product_id === productId && d.champ === champ && d.statut === 'en_attente')
  }
  async function proposer(p) {
    const rows = PRICE_FIELDS
      .filter(champ => numFR(p[champ]) !== numFR(original[p.id]?.[champ]) && !pendingDemande(p.id, champ))
      .map(champ => ({ product_id: p.id, station_id: stationId, champ, prix_actuel: numFR(original[p.id]?.[champ]), prix_demande: numFR(p[champ]), demande_par: session.user.id }))
    if (!rows.length) return
    const { error } = await supabase.from('product_price_requests').insert(rows)
    if (error) setErr(error.message)
    else { setDirty(d => { const n = new Set(d); n.delete(p.id); return n }); flash(`${rows.length} proposition(s) envoyée(s) à votre hiérarchie`); load(); loadMesDemandes() }
  }

  async function validate(p) {
    const { error } = await supabase.from('products').update({
      categorie: p.categorie, nom: p.nom, unite: p.unite,
      prix_achat: numFR(p.prix_achat), prix_vente: numFR(p.prix_vente), seuil: numFR(p.seuil) ?? 0,
      statut: 'valide', actif: true }).eq('id', p.id)
    return !error
  }
  async function reject(id) { await supabase.from('products').delete().eq('id', id) }
  async function validateOne(p) { (await validate(p)) ? (flash('Produit validé'), load()) : setErr('Échec de la validation') }
  async function rejectOne(id) { await reject(id); load() }
  function togglePendingSel(id, v) { setPendingSel(s => { const n = new Set(s); v ? n.add(id) : n.delete(id); return n }) }
  async function validateSelection() {
    setPendingBusy(true)
    const toValidate = pending.filter(p => pendingSel.has(p.id))
    await Promise.all(toValidate.map(validate))
    setPendingBusy(false); setPendingSel(new Set()); flash(`${toValidate.length} produit(s) validé(s)`); load()
  }
  async function rejectSelection() {
    setPendingBusy(true)
    await Promise.all([...pendingSel].map(reject))
    setPendingBusy(false); setPendingSel(new Set()); flash(`${pendingSel.size} produit(s) rejeté(s)`); load()
  }

  const pending = list.filter(p => p.statut === 'en_attente')
  // Essence/Gasoil restent gérés par les deux champs dédiés ci-dessous (settings.essence_*/
  // gasoil_*) — le catalogue carburant générique n'affiche que les types supplémentaires
  // (ex. Super 95), pour ne jamais montrer deux endroits différents pour la même chose.
  const shownAll = list.filter(p => p.categorie === cat && p.statut !== 'en_attente'
    && (cat !== 'carburant' || !['Essence', 'Gasoil'].includes(p.nom))
    && (!search || (p.nom || '').toLowerCase().includes(search.toLowerCase())))
  const pageCount = Math.max(1, Math.ceil(shownAll.length / pageSize))
  const shown = shownAll.slice((page - 1) * pageSize, page * pageSize)

  const pendingColumns = [
    { key: 'sel', header: '', width: 32, render: p => <Checkbox checked={pendingSel.has(p.id)} onChange={v => togglePendingSel(p.id, v)} /> },
    { key: 'nom', header: 'Nom', width: 240, render: p => <Input size="sm" value={p.nom || ''} onChange={e => up(p.id, 'nom', e.target.value)} style={{ width: '100%' }} /> },
    { key: 'categorie', header: 'Catégorie', render: p => <Select size="sm" value={p.categorie || 'superette'} onChange={e => up(p.id, 'categorie', e.target.value)} options={CAT_OPTIONS} style={{ width: '100%' }} /> },
    { key: 'unite', header: 'Unité', render: p => <Select size="sm" value={p.unite || 'unité'} onChange={e => up(p.id, 'unite', e.target.value)} options={UNITE_OPTIONS} style={{ width: '100%' }} /> },
    { key: 'prix_achat', header: 'Prix achat', align: 'right', render: p => <Input size="sm" numeric value={p.prix_achat ?? ''} onChange={e => up(p.id, 'prix_achat', e.target.value)} style={{ width: 90 }} /> },
    { key: 'prix_vente', header: 'Prix vente', align: 'right', render: p => <Input size="sm" numeric value={p.prix_vente ?? ''} onChange={e => up(p.id, 'prix_vente', e.target.value)} style={{ width: 90 }} /> },
    { key: 'seuil', header: 'Seuil', align: 'right', render: p => <Input size="sm" numeric value={p.seuil ?? ''} onChange={e => up(p.id, 'seuil', e.target.value)} style={{ width: 70 }} /> },
    { key: 'actions', header: '', align: 'right', render: p => (
      <div style={{ display: 'flex', gap: 'var(--sp-2)', justifyContent: 'flex-end' }}>
        <Button size="sm" tone="dark" onClick={() => validateOne(p)}>Valider</Button>
        <Button size="sm" onClick={() => rejectOne(p.id)}>Rejeter</Button>
      </div>
    ) },
  ]

  // Champ de prix en mode "proposition" : badge si une demande est déjà en attente sur ce
  // champ pour ce produit (évite les doublons), sinon un Input normal (passe par up(), lu
  // ensuite par proposer() au clic — jamais d'écriture directe sur products).
  function champPrix(p, champ, placeholder) {
    if (peutVoirSeul) return texte(p[champ] ?? '—')
    const en_attente = peutProposer && pendingDemande(p.id, champ)
    if (en_attente) return <Badge tone="warn" title={`Proposé : ${fcfa(en_attente.prix_demande)}`}>En attente</Badge>
    return <Input size="sm" numeric value={p[champ] ?? ''} onChange={e => up(p.id, champ, e.target.value)} placeholder={placeholder} style={{ width: 90 }} />
  }
  const texte = (v) => <span style={{ font: '400 14px/1.3 var(--font-ui)', color: 'var(--text-body)' }}>{v}</span>
  const lectureSeule = peutProposer || peutVoirSeul
  // Largeurs explicites sur chaque colonne — demande explicite : "maximum 6 champs affichés
  // sinon on scroll". Le nombre de colonnes a grossi (prix de gros, fournisseurs...) ; sans
  // largeur fixée, le tableau comprimait tout pour tenir à l'écran, illisible. Chaque colonne
  // garde une largeur confortable, le défilement horizontal du conteneur (ci-dessous) prend le
  // relais au-delà de ce qui tient à l'écran plutôt que de rétrécir les colonnes.
  const columns = [
    { key: 'nom', header: 'Nom', width: 220, render: p => lectureSeule ? texte(p.nom) : <Input size="sm" value={p.nom || ''} onChange={e => up(p.id, 'nom', e.target.value)} style={{ width: '100%' }} /> },
    { key: 'unite', header: 'Unité', width: 130, render: p => lectureSeule ? texte(p.unite) : <Select size="sm" value={p.unite || 'unité'} onChange={e => up(p.id, 'unite', e.target.value)} options={UNITE_OPTIONS} style={{ width: '100%' }} /> },
    ...(cat === 'lubrifiant' || cat === 'superette' ? [
      { key: 'conditionnement_nom', header: 'Conditionnement', width: 170, render: p => lectureSeule ? texte(p.conditionnement_nom || '—') : <Input size="sm" value={p.conditionnement_nom || ''} onChange={e => up(p.id, 'conditionnement_nom', e.target.value)} placeholder="ex : carton" style={{ width: 100 }} /> },
      { key: 'conditionnement_qte', header: 'Qté/condit.', align: 'right', width: 130, render: p => lectureSeule ? texte(p.conditionnement_qte ?? '—') : <Input size="sm" numeric value={p.conditionnement_qte ?? ''} onChange={e => up(p.id, 'conditionnement_qte', e.target.value)} placeholder="ex : 12" style={{ width: 70 }} /> },
      { key: 'prix_achat_gros', header: 'Prix du gros', align: 'right', width: 150, render: p => lectureSeule ? texte(p.prix_achat_gros ?? '—') : <Input size="sm" numeric value={p.prix_achat_gros ?? ''} onChange={e => up(p.id, 'prix_achat_gros', e.target.value)} placeholder="carton" style={{ width: 90 }} /> },
    ] : []),
    { key: 'prix_achat', header: 'Prix achat (unité)', align: 'right', width: 160, render: p => champPrix(p, 'prix_achat') },
    { key: 'prix_vente', header: 'Prix vente', align: 'right', width: 150, render: p => champPrix(p, 'prix_vente') },
    ...(cat === 'superette' ? [
      { key: 'prix_vente_gros', header: 'Prix vente (gros)', align: 'right', width: 170, render: p => champPrix(p, 'prix_vente_gros', '—') },
    ] : []),
    ...(cat === 'gaz' ? [
      { key: 'consigne_prix_achat', header: 'Consigne (achat)', align: 'right', width: 170, render: p => champPrix(p, 'consigne_prix_achat', '—') },
      { key: 'consigne_prix', header: 'Consigne (vente)', align: 'right', width: 170, render: p => champPrix(p, 'consigne_prix', '—') },
    ] : []),
    { key: 'seuil', header: 'Seuil', align: 'right', width: 110, render: p => lectureSeule ? texte(p.seuil ?? 0) : <Input size="sm" numeric value={p.seuil ?? ''} onChange={e => up(p.id, 'seuil', e.target.value)} style={{ width: 70 }} /> },
    { key: 'actif', header: 'Actif', width: 100, render: p => lectureSeule ? texte(p.actif ? 'Oui' : 'Non') : <Checkbox checked={!!p.actif} onChange={v => up(p.id, 'actif', v)} /> },
    ...(cat === 'superette' ? [
      { key: 'fournisseurs', header: 'Fournisseurs', width: 150, render: p => {
        const n = supplierPrices.filter(sp => sp.categorie === p.categorie && sp.nom === p.nom).length
        return <Button size="sm" onClick={() => ouvrirFournisseurs(p)}>{n ? `${n} prix` : 'Ajouter'}</Button>
      } },
    ] : []),
    { key: 'actions', header: '', align: 'right', width: 150, render: p => peutVoirSeul ? null : peutProposer ? (
      dirty.has(p.id) && <Button size="sm" tone="dark" onClick={() => proposer(p)}>Proposer</Button>
    ) : (
      <div style={{ display: 'flex', gap: 'var(--sp-2)', justifyContent: 'flex-end' }}>
        <Button size="sm" tone="dark" onClick={() => saveOne(p)}>OK</Button>
        <Button size="sm" tone="danger" onClick={() => del(p.id)}>✕</Button>
      </div>
    ) },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-6)' }}>
      {msg && <AlertBanner tone="ok" title="Succès">{msg}</AlertBanner>}
      {err && <AlertBanner tone="alarm" title="Erreur">{err}</AlertBanner>}

      <Tabs items={TABS} value={tab} onChange={setTab} />

      {tab === 'catalogue' && (<>
      <Panel title="Produits & prix">
        <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
          {cat === 'carburant'
            ? "Prix de vente (pré-remplis dans la saisie), prix d'achat (coût des commandes) et marge, en FCFA/L."
            : peutProposer
            ? "Catalogue en lecture. Proposez un nouveau prix d'achat, de vente ou de consigne : il ne s'applique qu'après validation de votre hiérarchie."
            : peutVoirSeul
            ? "Catalogue en lecture seule."
            : "Catalogue par catégorie avec prix d'achat, prix de vente et seuil d'alerte."}
        </p>
        <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
            {((peutEditerDirect || peutProposer || peutVoirSeul) ? DISPLAY_CATS : CATS).map(c => <Button key={c} size="sm" tone={cat === c ? 'dark' : 'neutral'} onClick={() => setCat(c)} style={{ textTransform: CAT_LABEL[c] ? 'none' : 'capitalize' }}>{CAT_LABEL[c] || c}</Button>)}
          </div>
          <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
            {cat !== 'carburant' && (peutEditerDirect || peutProposer || peutVoirSeul) && <Button size="sm" onClick={exportCsv}>Exporter (Excel)</Button>}
            {cat !== 'carburant' && peutEditerDirect && (<>
              <input ref={importFileRef} type="file" accept=".csv" style={{ display: 'none' }}
                onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importCsv(f) }} />
              <Button size="sm" disabled={importBusy} onClick={() => importFileRef.current?.click()}>{importBusy ? 'Import…' : 'Importer (Excel)'}</Button>
            </>)}
            {peutEditerDirect && <Button size="sm" tone="primary" onClick={() => setShowAddForm(s => !s)}>{showAddForm ? 'Annuler' : (cat === 'carburant' ? '+ Autre type de carburant' : '+ Nouveau produit')}</Button>}
          </div>
        </div>
        {peutEditerDirect && showAddForm && (
          <form onSubmit={add} style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap', alignItems: 'end', marginTop: 'var(--sp-4)', padding: 'var(--sp-4)', background: 'var(--brume)', borderRadius: 'var(--radius-1)' }}>
            <Field label="Nouveau produit" style={{ flex: '2 1 200px' }}>
              <Input value={nf.nom} onChange={e => setNf({ ...nf, nom: e.target.value })} placeholder={cat === 'superette' ? 'ex : Eau 1,5L' : cat === 'carburant' ? 'ex : Super 95' : 'nom'} />
            </Field>
            <Field label="Prix achat" style={{ flex: '1 1 100px' }}>
              <Input numeric value={nf.prix_achat} onChange={e => setNf({ ...nf, prix_achat: e.target.value })} />
            </Field>
            <Field label="Prix vente" style={{ flex: '1 1 100px' }}>
              <Input numeric value={nf.prix_vente} onChange={e => setNf({ ...nf, prix_vente: e.target.value })} />
            </Field>
            {cat === 'gaz' && <Field label="Consigne (achat)" style={{ flex: '1 1 100px' }}>
              <Input numeric value={nf.consigne_prix_achat} onChange={e => setNf({ ...nf, consigne_prix_achat: e.target.value })} />
            </Field>}
            {cat === 'gaz' && <Field label="Consigne (vente)" style={{ flex: '1 1 100px' }}>
              <Input numeric value={nf.consigne_prix} onChange={e => setNf({ ...nf, consigne_prix: e.target.value })} />
            </Field>}
            <Button type="submit" tone="primary">+ Ajouter à « {cat} »</Button>
          </form>
        )}
      </Panel>

      {cat === 'carburant' && (
        settings && <Panel title="Carburant">
          {lectureSeule && (
            <AlertBanner tone="info" title="Lecture seule" style={{ marginBottom: 'var(--sp-4)' }}>
              Les prix carburant ne passent pas par le même circuit de proposition que les autres pôles — contactez votre hiérarchie pour un changement.
            </AlertBanner>
          )}
          <form onSubmit={saveCarburant} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
            <FormSection title="Prix de vente">
              <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
                <Field label="Essence" style={{ flex: '1 1 140px' }}><Input type="number" numeric disabled={lectureSeule} value={settings.essence_pv ?? ''} onChange={e => setSettings({ ...settings, essence_pv: e.target.value })} /></Field>
                <Field label="Gasoil" style={{ flex: '1 1 140px' }}><Input type="number" numeric disabled={lectureSeule} value={settings.gasoil_pv ?? ''} onChange={e => setSettings({ ...settings, gasoil_pv: e.target.value })} /></Field>
              </div>
            </FormSection>
            <FormSection title="Prix d'achat">
              <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
                <Field label="Essence" style={{ flex: '1 1 140px' }}><Input type="number" numeric disabled={lectureSeule} value={settings.essence_pa ?? ''} onChange={e => setSettings({ ...settings, essence_pa: e.target.value })} /></Field>
                <Field label="Gasoil" style={{ flex: '1 1 140px' }}><Input type="number" numeric disabled={lectureSeule} value={settings.gasoil_pa ?? ''} onChange={e => setSettings({ ...settings, gasoil_pa: e.target.value })} /></Field>
              </div>
            </FormSection>
            <FormSection title="Marge (calculée automatiquement)">
              <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
                <Field label="Essence (F/L)" style={{ flex: '1 1 140px' }}><Input type="text" numeric disabled value={margeEssence ?? '—'} /></Field>
                <Field label="Gasoil (F/L)" style={{ flex: '1 1 140px' }}><Input type="text" numeric disabled value={margeGasoil ?? '—'} /></Field>
              </div>
              <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 'var(--sp-3) 0 0' }}>
                Prix de vente − prix d'achat : jamais saisie à la main. {margeEssence != null && margeGasoil != null && margeEssence !== margeGasoil
                  ? `Les deux diffèrent — c'est la marge essence (${margeEssence} F/L) qui est utilisée pour la commission carburant.`
                  : "Utilisée pour la commission carburant et le seuil de rentabilité."}
              </p>
            </FormSection>
            {!lectureSeule && <Button type="submit" tone="primary" style={{ alignSelf: 'flex-start' }}>Enregistrer</Button>}
          </form>
        </Panel>
      )}
      {(<>
      {peutEditerDirect && pending.length > 0 && (
        <Panel title="Produits à valider" meta={`${pending.length}`} status="warn" flush>
          <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 'var(--sp-4) var(--gutter-panel) 0' }}>
            Ajoutés pendant la vente ou un inventaire. Corrigez la catégorie ou les prix si besoin, puis <b>Valider</b> (ou rejeter) — un par un ou par lot.
          </p>
          {pendingSel.size > 0 && (
            <div style={{ display: 'flex', gap: 'var(--sp-3)', margin: 'var(--sp-4) var(--gutter-panel) 0' }}>
              <Button size="sm" tone="dark" disabled={pendingBusy} onClick={validateSelection}>Valider la sélection ({pendingSel.size})</Button>
              <Button size="sm" disabled={pendingBusy} onClick={rejectSelection}>Rejeter la sélection ({pendingSel.size})</Button>
            </div>
          )}
          <div style={{ marginTop: 'var(--sp-4)' }}>
            <DataTable columns={pendingColumns} rows={pending} />
          </div>
        </Panel>
      )}

      <Panel title={cat === 'carburant' ? 'Autres types de carburant' : cat} meta={`${shownAll.length}`} flush>
        <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'center', padding: 'var(--gutter-panel)', paddingBottom: 0 }}>
          <Input size="sm" value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher un produit…" style={{ flex: '1 1 220px' }} />
          {peutEditerDirect && dirty.size > 0 && <Button size="sm" tone="dark" disabled={saving} onClick={saveAll}>{saving ? 'Enregistrement…' : `Enregistrer tout (${dirty.size})`}</Button>}
        </div>
        {shown.length
          // Le catalogue a gagné des colonnes (prix de gros, fournisseurs) — demande explicite :
          // "maximum 6 champs affichés sinon on scroll". Chaque colonne a désormais une largeur
          // fixée (ci-dessus) ; minWidth force le tableau à sa taille naturelle (somme des
          // colonnes) au lieu de se comprimer pour tenir dans l'écran, pour que ce soit bien le
          // conteneur qui défile horizontalement au-delà de ce qui tient à l'écran.
          ? <div style={{ maxWidth: '100%', maxHeight: 640, overflow: 'auto', border: '1px solid var(--border-hairline)', borderRadius: 'var(--radius-1)' }}>
              <DataTable columns={columns} rows={shown} minWidth={columns.reduce((s, c) => s + (c.width || 120), 0)} />
            </div>
          : <PanelEmpty icon="book-open" label={search ? 'Aucun produit ne correspond à la recherche.' : 'Aucun produit.'} />}
        {shownAll.length > pageSize && (
          <Pagination page={page} pageCount={pageCount} total={shownAll.length} pageSize={pageSize}
            onPage={setPage} onPageSize={s => { setPageSize(s); setPage(1) }} />
        )}
      </Panel>

      {fournisseurFor && (
        <Panel title={`Fournisseurs — ${fournisseurFor.nom}`} actions={<Button size="sm" onClick={() => setFournisseurFor(null)}>Fermer</Button>}>
          {(() => {
            const rows = supplierPrices.filter(sp => sp.categorie === fournisseurFor.categorie && sp.nom === fournisseurFor.nom)
            const dejaUtilises = new Set(rows.map(r => r.supplier_id))
            const options = suppliers.filter(s => !dejaUtilises.has(s.id)).map(s => ({ value: String(s.id), label: s.nom }))
            return (<>
              {rows.length ? (
                <DataTable columns={[
                  { key: 'fournisseur', header: 'Fournisseur', render: r => r.suppliers?.nom || '—' },
                  { key: 'prix_achat', header: 'Prix d\'achat', align: 'right', render: r => fcfa(r.prix_achat) },
                  { key: 'actions', header: '', align: 'right', render: r => peutEditerDirect && <Button size="sm" tone="danger" onClick={() => supprimerPrixFournisseur(r.id)}>✕</Button> },
                ]} rows={rows} />
              ) : <PanelEmpty icon="truck" label="Aucun prix fournisseur renseigné pour ce produit." />}
              {peutEditerDirect && (
                <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'end', marginTop: 'var(--sp-4)' }}>
                  <Field label="Fournisseur" style={{ flex: '1 1 200px' }}>
                    {options.length
                      ? <Select value={fournisseurDraft.supplier_id} onChange={e => setFournisseurDraft(d => ({ ...d, supplier_id: e.target.value }))} options={[{ value: '', label: '—' }, ...options]} style={{ width: '100%' }} />
                      : <p style={{ font: '400 13px/1.3 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>Tous les fournisseurs ont déjà un prix pour ce produit, ou aucun fournisseur créé (page Fournisseurs).</p>}
                  </Field>
                  <Field label="Prix d'achat" style={{ flex: '1 1 120px' }}>
                    <Input numeric value={fournisseurDraft.prix_achat} onChange={e => setFournisseurDraft(d => ({ ...d, prix_achat: e.target.value }))} />
                  </Field>
                  <Button tone="primary" disabled={fournisseurBusy || !fournisseurDraft.supplier_id || !numFR(fournisseurDraft.prix_achat)} onClick={ajouterPrixFournisseur}>
                    {fournisseurBusy ? 'Ajout…' : 'Ajouter'}
                  </Button>
                </div>
              )}
            </>)
          })()}
        </Panel>
      )}

      {peutProposer && (
        <Panel title="Mes propositions de prix" meta={`${mesDemandes.length}`} flush>
          {mesDemandes.length
            ? <DataTable columns={[
                { key: 'produit', header: 'Produit', render: d => d.products?.nom || '—' },
                { key: 'champ', header: 'Champ', render: d => ({ prix_achat: "Prix d'achat", prix_vente: 'Prix de vente', consigne_prix: 'Consigne (vente)', consigne_prix_achat: 'Consigne (achat)' }[d.champ] || d.champ) },
                { key: 'prix_actuel', header: 'Actuel', align: 'right', render: d => d.prix_actuel != null ? fcfa(d.prix_actuel) : '—' },
                { key: 'prix_demande', header: 'Demandé', align: 'right', render: d => fcfa(d.prix_demande) },
                { key: 'statut', header: 'Statut', render: d => <Badge tone={d.statut === 'validee' ? 'ok' : d.statut === 'refusee' ? 'alarm' : 'warn'}>{d.statut === 'validee' ? 'Validée' : d.statut === 'refusee' ? 'Refusée' : 'En attente'}</Badge> },
              ]} rows={mesDemandes} />
            : <PanelEmpty icon="book-open" label="Aucune proposition de prix envoyée pour le moment." />}
        </Panel>
      )}
      </>)}
      </>)}

      {tab === 'prix' && <PriceHistory />}
    </div>
  )
}
