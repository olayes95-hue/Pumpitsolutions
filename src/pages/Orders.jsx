import { useEffect, useState } from 'react'
import { supabase, BORDEREAUX_BUCKET } from '../lib/supabase'
import { useOffre } from '../lib/offre.jsx'
import { PhotoLink } from '../lib/photos.jsx'
import { uploadEvidence } from '../lib/image'
import { useAuth } from '../lib/auth.jsx'
import { useStation } from '../lib/station.jsx'
import { fcfa, frDate, numFR, today } from '../lib/format'
import { ORDER_STATUS_TONES } from '../lib/tones'
import { N, receptionner as receptionnerCommande, cumulStatus, packagingSplit, recomputeDailyStock } from '../lib/orderReception'
import { Panel, PanelEmpty } from '../ds/pumpit/components/core/Panel.jsx'
import { Button } from '../ds/pumpit/components/core/Button.jsx'
import { Badge } from '../ds/pumpit/components/core/Badge.jsx'
import { Tag } from '../ds/pumpit/components/core/Tag.jsx'
import { Field } from '../ds/pumpit/components/forms/Field.jsx'
import { Input } from '../ds/pumpit/components/forms/Input.jsx'
import { Select } from '../ds/pumpit/components/forms/Select.jsx'
import { Checkbox } from '../ds/pumpit/components/forms/Checkbox.jsx'
import { PeriodPicker } from '../ds/pumpit/components/forms/PeriodPicker.jsx'
import { AlertBanner } from '../ds/pumpit/components/feedback/AlertBanner.jsx'
import { Drawer, DrawerRow } from '../ds/pumpit/components/feedback/Drawer.jsx'
import { IconButton } from '../ds/pumpit/components/core/IconButton.jsx'
import { DataTable } from '../ds/pumpit/components/data/DataTable.jsx'
import { Pagination } from '../ds/pumpit/components/data/Pagination.jsx'
import { EvidenceUpload } from '../ds/pumpit/components/evidence/EvidenceUpload.jsx'
import { Tabs } from '../ds/pumpit/components/navigation/Tabs.jsx'
import { Kpi } from '../lib/Kpi.jsx'
import { resolveProductsForStation, orStationOuPartage } from '../lib/products'
import GazPromoReceptions from '../components/GazPromoReceptions.jsx'
const CATS = [['carburant', 'Carburant'], ['gaz', 'Gaz'], ['lubrifiant', 'Lubrifiant'], ['superette', 'Supérette']]
// Lignes carburant par défaut (essence + gasoil commandés simultanément).
const carbRows = () => [{ produit: 'essence', qte: '', bons: '', cheque: '', ref: '' }, { produit: 'gasoil', qte: '', bons: '', cheque: '', ref: '' }]
const blankNf = () => ({ categorie: 'carburant', mode_paiement: 'cheque', rows: carbRows(), lignes: [{ article: '', mode: 'detail', qte: '' }], montant_paiement: '', date_proposition: today(), note: '' })

export default function Orders() {
  const { session, isAdmin, isPompiste, can } = useAuth()
  const { stationId } = useStation()
  const { activite, has } = useOffre()
  // Catégories proposées : celles des activités de l'offre de la station. L'affichage des
  // commandes passées, lui, garde tous les libellés (CATS).
  const cats = CATS.filter(([k]) => activite(k))
  const [orders, setOrders] = useState([])
  const [products, setProducts] = useState([])
  const [settings, setSettings] = useState({ essence_pa: 705, gasoil_pa: 730, taux_perte_acceptable: 5 })
  const [nf, setNf] = useState(blankNf())
  const [showPropose, setShowPropose] = useState(false)
  const [launch, setLaunch] = useState({})
  const [recv, setRecv] = useState({})
  const [recvTotals, setRecvTotals] = useState({})
  const [livreReel, setLivreReel] = useState({})   // {order_id: somme des (cuve_après−cuve_avant) PAR réception}
  // Par défaut : commandes en cours (tous statuts actifs), peu importe le mois — une commande
  // proposée/lancée un mois donné peut n'être reçue que le mois suivant, et ne doit jamais se
  // retrouver cachée par le filtre de période par défaut. « Tous statuts » (historique complet,
  // filtré par mois) reste disponible dans le sélecteur pour qui veut consulter l'historique.
  const [fStatut, setFStatut] = useState('en_cours'); const [fCat, setFCat] = useState('tous')
  // Filtre par défaut : mois en cours (plus lisible qu'un historique complet non filtré).
  // Tableau vide = pas de filtre (tous) ; plusieurs valeurs possibles (plusieurs mois/années).
  const now = new Date()
  const [years, setYears] = useState([String(now.getFullYear())])
  const [months, setMonths] = useState([String(now.getMonth() + 1).padStart(2, '0')])
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('')
  const [matinWarn, setMatinWarn] = useState('')
  const [bonsRestant, setBonsRestant] = useState(0)
  const [openCombos, setOpenCombos] = useState(false)
  const [detailId, setDetailId] = useState(null)   // id de la commande ouverte dans le panneau de détail
  // Correction par le validateur (directeur/validate_orders) avant d'approuver une commande
  // proposée — signalement réel (bons saisis à 4 655 967 F au lieu de 3 650 000 F pour 5000 L) :
  // jusqu'ici Valider/Refuser ne portait aucun motif ni correction, obligeant à tout refaire.
  // L'édition se fait DANS l'appel qui valide (statut -> 'validee') : la policy RLS
  // validate_orders n'autorise une écriture sur une commande proposée que si le nouveau statut
  // est validee/annulee — pas de "sauvegarder sans valider" possible pour ce rôle.
  const [editProposee, setEditProposee] = useState({})   // {orderId: {quantite_commandee, bons_base, cheque_montant, montant_paiement}}
  const [showMotif, setShowMotif] = useState(null)       // id de la commande dont le formulaire de refus est ouvert
  const [motifRefus, setMotifRefus] = useState({})       // {orderId: texte}
  const [receptions, setReceptions] = useState([])   // historique des réceptions PARTIELLES de la commande ouverte
  const [editRecId, setEditRecId] = useState(null)   // id de la réception en cours de correction (admin)
  const [editRecForm, setEditRecForm] = useState({})
  const [page, setPage] = useState(1); const [pageSize, setPageSize] = useState(25)
  const [allReceptions, setAllReceptions] = useState([])   // toutes les réceptions, toutes catégories/commandes confondues — voir "Réceptions récentes"
  const [recProduit, setRecProduit] = useState('essence')
  const [mainTab, setMainTab] = useState('historique')   // onglet actif : historique des commandes / réceptions récentes / gaz promo
  const [showGazPromoForm, setShowGazPromoForm] = useState(false)
  const [priceRequests, setPriceRequests] = useState([])   // product_price_requests en attente (cette station)
  const [priceReqOpenFor, setPriceReqOpenFor] = useState(null)   // product_id dont le mini-formulaire de demande est ouvert
  const [priceReqValue, setPriceReqValue] = useState({ prix: '', motif: '' })
  const [priceReqBusy, setPriceReqBusy] = useState(false)

  // Historique des réceptions (order_receptions) de la commande ouverte — jusqu'ici invisible dans
  // l'app une fois la commande soldée : seul le cumul (v_order_reception) et le dernier cuve_avant/
  // après (stampés sur fuel_orders) restaient consultables, les réceptions PARTIELLES individuelles
  // (dates, quantités, photos de chaque passage du camion) disparaissaient de la vue.
  useEffect(() => {
    if (!detailId) { setReceptions([]); return }
    supabase.from('order_receptions').select('*').eq('order_id', detailId).order('report_date')
      .then(({ data }) => setReceptions(data || []))
  }, [detailId])

  async function load() {
    if (!stationId) return
    const [o, rt, lv, ar, ppr] = await Promise.all([
      supabase.from('fuel_orders').select('*').eq('station_id', stationId).order('created_at', { ascending: false }),
      supabase.from('v_order_reception').select('*').eq('station_id', stationId),
      // Livraison réelle = somme des (cuve_après−cuve_avant) PAR réception (v40), insensible aux ventes
      // survenues entre deux réceptions partielles d'une même commande. Repli silencieux si v40 pas encore exécutée.
      supabase.from('v_order_livraison').select('*').eq('station_id', stationId),
      // Toutes les réceptions carburant, toutes commandes confondues — pour repérer d'un coup
      // d'œil si deux commandes du même produit se chevauchent (cause d'un vrai bug repéré :
      // une réception mal attribuée créait un doublon de plage de cuve, invisible commande par
      // commande). fuel_orders(...) : embedding PostgREST via la FK order_receptions.order_id.
      supabase.from('order_receptions').select('*, fuel_orders(produit,categorie,statut,date_proposition,quantite_commandee)').eq('station_id', stationId).order('report_date', { ascending: false }).order('id', { ascending: false }).limit(200),
      supabase.from('product_price_requests').select('*, products(nom, categorie, unite)').eq('station_id', stationId).eq('statut', 'en_attente').order('demande_at', { ascending: false }),
    ])
    setOrders(o.data || [])
    const m = {}; for (const x of (rt.data || [])) m[x.order_id] = x; setRecvTotals(m)
    const lm = {}; for (const x of (lv.data || [])) lm[x.order_id] = N(x.livre_reel); setLivreReel(lm)
    // Avant : ne gardait que le carburant (c'était sa seule utilisation à l'origine) — gardait
    // donc invisibles les réceptions gaz/lubrifiant/supérette une fois leurs onglets ajoutés
    // ci-dessous (signalé par l'utilisateur : onglet Gaz toujours vide malgré des données réelles).
    setAllReceptions(ar.data || [])
    setPriceRequests(ppr.data || [])
  }

  // Le montant proposé par le gérant se calcule depuis le prix d'achat catalogue — s'il le
  // trouve faux, il demande une correction (validée par le directeur ou l'admin) plutôt que de
  // truquer le montant de sa commande. Le trigger apply_price_request applique le nouveau prix
  // au catalogue dès que la demande passe à "validee" (voir migration_v94.sql).
  async function submitPriceRequest(productId, prixActuel) {
    if (!priceReqValue.prix || N(priceReqValue.prix) <= 0) { setErr('Indiquez le prix d\'achat correct.'); return }
    setPriceReqBusy(true); setErr('')
    try {
      const { error } = await supabase.from('product_price_requests').insert({
        product_id: productId, station_id: stationId, prix_actuel: prixActuel,
        prix_demande: numFR(priceReqValue.prix), motif: priceReqValue.motif || null, demande_par: session.user.id })
      if (error) throw error
      setPriceReqOpenFor(null); setPriceReqValue({ prix: '', motif: '' })
      flash('Demande envoyée — en attente de validation.')
      load()
    } catch (e) { setErr(e.message || String(e)) } finally { setPriceReqBusy(false) }
  }
  async function traiterPriceRequest(req, statut) {
    setPriceReqBusy(true); setErr('')
    try {
      const { error } = await supabase.from('product_price_requests').update({
        statut, traite_par: session.user.id, traite_at: new Date().toISOString() }).eq('id', req.id)
      if (error) throw error
      flash(statut === 'validee' ? 'Prix mis à jour dans le catalogue.' : 'Demande refusée.')
      load()
    } catch (e) { setErr(e.message || String(e)) } finally { setPriceReqBusy(false) }
  }
  useEffect(() => { load() }, [stationId])
  useEffect(() => { supabase.from('settings').select('*').maybeSingle().then(({ data }) => data && setSettings(data)) }, [])
  // Un produit peut avoir un prix propre à cette station (migration_v230) — récupère la ligne
  // partagée ET celle de la station, réduites à une seule ligne par produit (lib/products.js).
  useEffect(() => {
    if (!stationId) return
    orStationOuPartage(supabase.from('products').select('*').eq('actif', true), stationId).order('ordre')
      .then(({ data }) => setProducts(resolveProductsForStation(data, stationId)))
  }, [stationId])
  useEffect(() => { if (!stationId) return; supabase.from('v_latest_stock').select('bons_restant').eq('station_id', stationId).maybeSingle().then(({ data }) => setBonsRestant(N(data?.bons_restant))) }, [stationId])
  const pa = (produit) => produit === 'gasoil' ? N(settings.gasoil_pa) : N(settings.essence_pa)
  const flash = (m) => { setMsg(m); setTimeout(() => setMsg(''), 2500) }
  const prodOf = (cat) => products.filter(p => p.categorie === cat)
  const bonsOn = settings.bons_utilisables_commande !== false   // interrupteur admin (v43)
  const MIN_CARBURANT = 5000   // litres minimum par produit, exigence fournisseur
  const COMBOS = [5000, 6000, 7000, 8000, 10000, 12000, 15000]

  // Applique une combinaison choisie dans le tableau : préremplit qté + bons + chèque de CE produit.
  function chooseCombo(produit, q) {
    const idx = nf.rows.findIndex(r => r.produit === produit)
    if (idx < 0) return
    const cost = q * pa(produit)
    const bons = bonsOn ? Math.min(bonsRestant, cost) : 0
    const cheque = cost - bons
    setRow(idx, 'qte', String(q))
    setRow(idx, 'bons', bons > 0 ? String(Math.round(bons)) : '')
    setRow(idx, 'cheque', String(Math.round(cheque)))
  }

  // Répartit les bons disponibles sur les lignes carburant (essence d'abord, puis gasoil).
  function applyBonsAuto() {
    let dispo = bonsRestant
    setNf(p => ({ ...p, rows: p.rows.map(r => {
      const cost = N(r.qte) * pa(r.produit)
      if (cost <= 0) return { ...r, bons: '', cheque: '' }
      const bons = Math.min(dispo, cost)
      dispo -= bons
      return { ...r, bons: bons > 0 ? String(Math.round(bons)) : '', cheque: String(Math.round(cost - bons)) }
    }) }))
  }

  // Changement de catégorie : prépare les lignes selon la catégorie choisie.
  function changeCat(cat) {
    let rows = []
    if (cat === 'carburant') rows = carbRows()
    else if (cat === 'gaz' || cat === 'lubrifiant') rows = prodOf(cat).map(p => ({ produit: p.nom, product_id: p.id, qte: '', montant: '', qteCartons: '', qteUnites: '', consigneMode: 'aucune' }))
    setNf({ ...blankNf(), categorie: cat, rows })
  }
  const setRow = (i, k, v) => setNf(p => ({ ...p, rows: p.rows.map((r, j) => j === i ? { ...r, [k]: v } : r) }))
  // Prix d'achat catalogue courant pour gaz/lubrifiant — le montant de la commande en découle,
  // il ne se tape plus à la main (voir setQte) : s'il est faux, on corrige le catalogue via une
  // demande validée par le directeur/admin (product_price_requests), pas la commande elle-même.
  // Gaz — 3 modes de commande (migration_v155 + v157) :
  // - 'aucune' (recharge seule, défaut) : échange, coût = prix_achat.
  // - 'avec' (recharge + consigne, bouteilles neuves) : coût additionné, même logique
  //   que côté vente (prix_vente + consigne perçue si pas de vide rendu).
  // - 'seule' (consigne seule) : reconstituer un stock de bouteilles vides, sans
  //   remplissage — coût = consigne_prix_achat seul, pas de prix_achat.
  const pxAchat = (cat, produit, consigneMode) => {
    const pr = prodOf(cat).find(p => p.nom === produit) || {}
    if (consigneMode === 'seule') return N(pr.consigne_prix_achat)
    return N(pr.prix_achat) + (consigneMode === 'avec' ? N(pr.consigne_prix_achat) : 0)
  }
  const setQte = (i, cat, v) => setNf(p => ({ ...p, rows: p.rows.map((r, j) => j === i ? { ...r, qte: v, montant: N(v) > 0 ? String(N(v) * pxAchat(cat, r.produit, r.consigneMode)) : '' } : r) }))
  const setConsigneMode = (i, cat, v) => setNf(p => ({ ...p, rows: p.rows.map((r, j) => j === i ? { ...r, consigneMode: v, montant: N(r.qte) > 0 ? String(N(r.qte) * pxAchat(cat, r.produit, v)) : '' } : r) }))
  // Lubrifiant : on commande au fournisseur en cartons, mais le stock et les ventes se suivent à
  // l'unité (même logique qu'à la réception, via packagingSplit) — la quantité commandée se déduit
  // du détail carton + unité plutôt que d'être tapée directement.
  const setRowPackaging = (i, cat, patch) => setNf(p => ({ ...p, rows: p.rows.map((r, j) => {
    if (j !== i) return r
    const next = { ...r, ...patch }
    const pr = prodOf(cat).find(x => x.nom === r.produit)
    const { quantite_recue } = packagingSplit({ pr, qteCartons: next.qteCartons, qteUnites: next.qteUnites })
    const qte = quantite_recue || ''
    return { ...next, qte, montant: N(qte) > 0 ? String(N(qte) * pxAchat(cat, r.produit, r.consigneMode)) : '' }
  }) }))
  const setLigne = (i, patch) => setNf(p => ({ ...p, lignes: p.lignes.map((l, j) => j === i ? { ...l, ...patch } : l) }))
  // Prix d'achat supérette au détail (unité) ou au gros (carton), selon le choix de la ligne.
  const puLigne = (l) => { const pr = prodOf('superette').find(p => p.nom === l.article); return l.mode === 'gros' ? N(pr?.prix_achat_gros) : N(pr?.prix_achat) }

  async function propose(e) {
    e.preventDefault(); setErr('')
    const c = nf.categorie
    const base = { station_id: stationId, categorie: c, note: nf.note || null, date_proposition: nf.date_proposition || today(), statut: 'proposee', proposed_by: session.user.id }
    let toInsert = []
    if (c === 'carburant') {
      const withQte = nf.rows.filter(r => N(r.qte) > 0)
      const sousMin = withQte.find(r => N(r.qte) < MIN_CARBURANT)
      if (sousMin) { setErr(`Quantité minimum ${MIN_CARBURANT.toLocaleString('fr-FR')} L par produit (exigence fournisseur) — ${sousMin.produit} : ${N(sousMin.qte).toLocaleString('fr-FR')} L.`); return }
      toInsert = withQte.map(r => ({
        ...base, produit: r.produit, quantite_commandee: numFR(r.qte),
        bons_base: bonsOn && r.bons ? numFR(r.bons) : null, cheque_montant: r.cheque ? numFR(r.cheque) : null,
        cheque_ref: r.ref || null, mode_paiement: 'bons' }))
      if (!toInsert.length) { setErr('Renseignez au moins une quantité (essence et/ou gasoil).'); return }
    } else if (c === 'gaz' || c === 'lubrifiant') {
      toInsert = nf.rows.filter(r => N(r.qte) > 0).map(r => ({
        ...base, produit: r.produit, quantite_commandee: numFR(r.qte),
        avec_consigne: c === 'gaz' ? r.consigneMode === 'avec' : false,
        consigne_seule: c === 'gaz' ? r.consigneMode === 'seule' : false,
        mode_paiement: bonsOn ? nf.mode_paiement : (nf.mode_paiement === 'bons' ? 'cheque' : nf.mode_paiement),
        montant_paiement: r.montant ? numFR(r.montant) : null }))
      if (!toInsert.length) { setErr('Renseignez au moins une quantité.'); return }
    } else { // superette : une seule commande, plusieurs articles — prix au détail ou au gros, calculé depuis le catalogue
      const lignes = nf.lignes.filter(l => l.article && N(l.qte) > 0).map(l => {
        const pr = prodOf('superette').find(p => p.nom === l.article)
        const qte = numFR(l.qte)
        const unite = l.mode === 'gros' ? (pr?.conditionnement_nom || 'carton') : (pr?.unite || 'unité')
        return { article: l.article, product_id: pr?.id || null, mode: l.mode, qte, unite, detail: `${qte} ${unite}${qte > 1 ? 's' : ''}`, montant: qte * puLigne(l) }
      })
      if (!lignes.length) { setErr('Ajoutez au moins un article avec sa quantité.'); return }
      const montantTotal = lignes.reduce((s, l) => s + N(l.montant), 0)
      toInsert = [{ ...base, produit: 'supérette', lignes, mode_paiement: nf.mode_paiement, montant_paiement: montantTotal || null }]
    }
    const { error } = await supabase.from('fuel_orders').insert(toInsert)
    if (error) setErr(error.message); else { setNf(blankNf()); setShowPropose(false); flash(toInsert.length > 1 ? `${toInsert.length} commandes proposées` : 'Commande proposée'); load() }
  }
  async function setStatut(o, patch) { const { error } = await supabase.from('fuel_orders').update(patch).eq('id', o.id); error ? setErr(error.message) : load() }
  function valider(o) {
    const e = editProposee[o.id] || {}
    const cat = o.categorie || 'carburant'
    const patch = { statut: 'validee', validated_by: session.user.id, validated_at: new Date().toISOString() }
    if (e.quantite_commandee !== undefined) patch.quantite_commandee = numFR(e.quantite_commandee)
    if (cat === 'carburant') {
      if (e.bons_base !== undefined) patch.bons_base = e.bons_base === '' ? null : numFR(e.bons_base)
      if (e.cheque_montant !== undefined) patch.cheque_montant = e.cheque_montant === '' ? null : numFR(e.cheque_montant)
    } else if (e.montant_paiement !== undefined) {
      patch.montant_paiement = e.montant_paiement === '' ? null : numFR(e.montant_paiement)
    }
    setStatut(o, patch)
  }
  function refuser(o) {
    const motif = (motifRefus[o.id] || '').trim()
    if (!motif) { setErr('Indiquez un motif de refus.'); return }
    setStatut(o, { statut: 'annulee', motif_refus: motif })
  }
  const lancer = (o) => setStatut(o, { statut: 'lancee', lancee_at: new Date().toISOString(), date_lancement: launch[o.id] || today() })

  // Réception — logique partagée avec « Saisie du jour » (OrderReception.jsx) via lib/orderReception.js,
  // pour n'avoir qu'un seul endroit à maintenir pour le garde-fou d'écart et les écritures en base.
  const [recSubmitting, setRecSubmitting] = useState({})   // { [order_id]: true } — anti double-clic (cf. doublon en base repéré via une fausse alerte anti-coulage)
  const [recPhotoBusy, setRecPhotoBusy] = useState({})     // { [order_id]: true } pendant l'envoi immédiat de la photo (bon de livraison)
  async function handleReceptionPhoto(o, file) {
    if (!file || !stationId) return
    setRecPhotoBusy(p => ({ ...p, [o.id]: true }))
    try {
      const day = recv[o.id]?.date || today()
      const path = await uploadEvidence(supabase, BORDEREAUX_BUCKET, `${stationId}/reception/${day}/${o.id}`, file)
      setRecv(p => ({ ...p, [o.id]: { ...(p[o.id] || {}), photo_path: path } }))
    } catch (e) { setErr(`Échec de l'envoi de la photo : ${e.message || e}. Vérifiez votre connexion et réessayez.`) }
    finally { setRecPhotoBusy(p => { const c = { ...p }; delete c[o.id]; return c }) }
  }
  async function receptionner(o) {
    if (recSubmitting[o.id]) return
    setRecSubmitting(p => ({ ...p, [o.id]: true }))
    const r = recv[o.id] || {}
    setErr(''); setMatinWarn('')
    try {
      const deja = N(recvTotals[o.id]?.quantite_recue_total)
      const result = await receptionnerCommande({ supabase, bucket: BORDEREAUX_BUCKET, stationId, session, order: o, recv: r, settings, deja })
      if (result.warnEcart) { setRecv(p => ({ ...p, [o.id]: { ...r, warnEcart: result.warnEcart } })); return }
      setRecv(p => ({ ...p, [o.id]: undefined }))
      flash(result.complet ? 'Commande soldée — stock mis à jour' : `Réception partielle (${result.total.toLocaleString('fr-FR')}/${N(o.quantite_commandee).toLocaleString('fr-FR')})`)
      if (result.matinManquant) setMatinWarn("Le relevé du matin de ce jour n'est pas encore saisi — fais-le dès que possible : sans ça, il risque de capter le niveau APRÈS cette livraison au lieu d'avant, et de fausser le contrôle anti-coulage.")
      load()
    } catch (e) { setErr(e.message || String(e)) }
    finally { setRecSubmitting(p => ({ ...p, [o.id]: false })) }
  }
  // Bug réel constaté : aucune gestion d'erreur ici avant — une suppression bloquée (droits,
  // contrainte...) ne prévenait jamais l'admin, qui croyait la commande supprimée alors qu'elle
  // restait active (cas réel : commande carburant "supprimée" toujours présente et réceptionnée
  // le lendemain). Retourne maintenant explicitement si ça a marché, pour ne jamais fermer le
  // tiroir sur un échec silencieux.
  async function delOrder(o) {
    setErr('')
    const { error, count } = await supabase.from('fuel_orders').delete({ count: 'exact' }).eq('id', o.id)
    if (error) { setErr(`Échec de la suppression : ${error.message}`); return false }
    if (!count) { setErr("La commande n'a pas été supprimée (droits insuffisants ou déjà modifiée) — vérifiez avant de continuer."); return false }
    await load()
    return true
  }

  // Recalcule les champs stampés sur fuel_orders (statut, cuve_avant/après, montant, report_date)
  // à partir des réceptions restantes — nécessaire après une correction/suppression admin, sinon
  // ces champs (écrits une seule fois par receptionner(), cf. lib/orderReception.js) restent
  // périmés par rapport aux order_receptions réellement en base. Même seuil de "complet" que
  // receptionner() (marge = taux de perte acceptable), pour rester cohérent avec une saisie normale.
  async function resyncOrderFromReceptions(o) {
    const { data } = await supabase.from('order_receptions').select('*').eq('order_id', o.id).order('report_date')
    const list = data || []
    const cat = o.categorie || 'carburant'
    if (!list.length) {
      await supabase.from('fuel_orders').update({ statut: 'lancee', cuve_avant: null, cuve_apres: null, montant: null, report_date: null, recu_by: null, recu_at: null }).eq('id', o.id)
    } else {
      const total = list.reduce((s, r) => s + N(r.quantite_recue), 0)
      const marge = N(o.quantite_commandee) * (N(settings.taux_perte_acceptable) || 5) / 100
      const complet = total >= N(o.quantite_commandee) - marge
      const last = list[list.length - 1]
      const patch = { statut: complet ? 'recue' : 'partielle', report_date: last.report_date }
      if (cat === 'carburant') {
        const withCuve = list.filter(r => r.cuve_avant != null && r.cuve_apres != null)
        patch.cuve_avant = withCuve.length ? withCuve[0].cuve_avant : null
        patch.cuve_apres = withCuve.length ? withCuve[withCuve.length - 1].cuve_apres : null
        patch.prix_achat = last.prix_achat ?? o.prix_achat
        patch.montant = total * N(patch.prix_achat)
      }
      await supabase.from('fuel_orders').update(patch).eq('id', o.id)
    }
    setReceptions(list)
    load()
  }

  function startEditRec(r) {
    setEditRecId(r.id)
    setEditRecForm({ quantite_recue: String(N(r.quantite_recue)), cuve_avant: r.cuve_avant != null ? String(N(r.cuve_avant)) : '', cuve_apres: r.cuve_apres != null ? String(N(r.cuve_apres)) : '', date: r.report_date })
  }
  async function saveEditRec(o, r) {
    const f = editRecForm
    const patch = { quantite_recue: N(f.quantite_recue), report_date: f.date }
    if ((o.categorie || 'carburant') === 'carburant') {
      patch.cuve_avant = N(f.cuve_avant); patch.cuve_apres = N(f.cuve_apres)
      patch.montant = N(f.quantite_recue) * N(r.prix_achat)
    }
    const { error } = await supabase.from('order_receptions').update(patch).eq('id', r.id)
    if (error) { setErr(error.message); return }
    setEditRecId(null)
    await resyncOrderFromReceptions(o)
    // Recalcule le stock cuve pour l'ancien ET le nouveau jour (si la date a changé) — une
    // correction admin ne doit pas laisser le stock d'un jour périmé par rapport aux réceptions
    // réellement associées désormais à ce jour.
    if ((o.categorie || 'carburant') === 'carburant') {
      for (const day of new Set([r.report_date, f.date])) {
        await recomputeDailyStock({ supabase, stationId, produit: o.produit, day })
      }
    }
    flash('Réception corrigée')
  }
  async function deleteRec(o, r) {
    const { error } = await supabase.from('order_receptions').delete().eq('id', r.id)
    if (error) { setErr(error.message); return }
    await resyncOrderFromReceptions(o)
    // Après suppression, le MAX peut redescendre à une réception restante plus basse — mais
    // recomputeDailyStock ne fait jamais baisser une valeur déjà stockée (par design, pour ne
    // jamais écraser une déclaration manuelle plus précise). Une suppression qui doit VRAIMENT
    // faire baisser le stock reste une correction manuelle directe côté admin, hors de ce flux.
    if ((o.categorie || 'carburant') === 'carburant') {
      await recomputeDailyStock({ supabase, stationId, produit: o.produit, day: r.report_date })
    }
    flash('Réception supprimée')
  }

  // Réception réelle (écritures en base) déléguée au composant partagé OrderReception,
  // identique dans « Saisie du jour » et ici. Le tableau ci-dessous est un historique
  // en LECTURE (+ actions de workflow valider/refuser/lancer), pas un formulaire de réception.
  const orderMontant = (o) => o.categorie === 'carburant'
    ? (o.montant != null ? N(o.montant) : N(o.quantite_commandee) * pa(o.produit))
    : N(o.montant_paiement)
  const dateOf = (o) => o.date_proposition || (o.proposed_at || '').slice(0, 10) || ''
  // Délai (jours) entre le LANCEMENT et la RÉCEPTION (report_date = dernière réception connue).
  const delaiJours = (o) => (o.date_lancement && o.report_date)
    ? Math.round((new Date(o.report_date) - new Date(o.date_lancement)) / 86400000) : null
  const count = (s) => orders.filter(o => o.statut === s).length
  const orderYears = [...new Set([...orders.map(o => dateOf(o).slice(0, 4)).filter(Boolean), String(now.getFullYear())])].sort()

  const inPeriod = (d) => {
    if (!d) return true
    if (years.length && !years.includes(d.slice(0, 4))) return false
    if (months.length && !months.includes(d.slice(5, 7))) return false
    return true
  }
  const resetFilters = () => { setYears([]); setMonths([]); setFCat('tous'); setFStatut('tous') }
  const filtersActive = years.length > 0 || months.length > 0 || fCat !== 'tous' || fStatut !== 'tous'

  // Statuts d'une commande pas encore soldée ni refusée — définis ici (pas plus bas) car « en
  // cours », comme « à réceptionner », doit ignorer le filtre de période.
  const EN_COURS_STATUTS = ['proposee', 'validee', 'lancee', 'partielle']

  // « À réceptionner » / « En cours » : liste toujours complète, peu importe le mois de lancement
  // ou la catégorie — une commande lancée peut être livrée bien après le mois où elle a été
  // proposée/lancée, et il ne faut jamais la perdre de vue derrière un filtre de période.
  const shown = fStatut === 'a_receptionner'
    ? orders.filter(o => o.statut === 'lancee' || o.statut === 'partielle')
    : fStatut === 'en_cours'
    ? orders.filter(o => EN_COURS_STATUTS.includes(o.statut) && (fCat === 'tous' || (o.categorie || 'carburant') === fCat))
    : orders.filter(o =>
        inPeriod(dateOf(o)) &&
        (fStatut === 'tous' || o.statut === fStatut) &&
        (fCat === 'tous' || (o.categorie || 'carburant') === fCat))
  const totalMontant = shown.reduce((s, o) => s + orderMontant(o), 0)
  const pageCount = Math.max(1, Math.ceil(shown.length / pageSize))
  const pageClamped = Math.min(page, pageCount)
  const pageRows = shown.slice((pageClamped - 1) * pageSize, pageClamped * pageSize)
  useEffect(() => { setPage(1) }, [fStatut, fCat, years, months])

  // Compte des commandes qui attendent une action, tous statuts confondus — résumé en haut de page.
  const nbAValider = count('proposee')
  const nbALancer = count('validee')
  const nbAReceptionner = count('lancee') + count('partielle')

  // Montant total des commandes en cours (pas encore soldées ni refusées), par pôle — détaillé
  // par étape (à valider / à lancer / à réceptionner) plutôt qu'un simple compteur, pour voir
  // tout de suite combien reste bloqué à valider vs déjà engagé en livraison.
  const ETAPE_LABEL = { proposee: 'à valider', validee: 'à lancer', lancee: 'à réceptionner', partielle: 'à réceptionner' }
  const commandesEnCoursParPole = cats.map(([key, label]) => {
    const os = orders.filter(o => (o.categorie || 'carburant') === key && EN_COURS_STATUTS.includes(o.statut))
    const parEtape = {}
    for (const o of os) parEtape[ETAPE_LABEL[o.statut]] = (parEtape[ETAPE_LABEL[o.statut]] || 0) + orderMontant(o)
    const detail = Object.entries(parEtape).map(([etape, v]) => `${fcfa(v)} ${etape}`).join(' · ')
    return { key, label, value: os.reduce((s, o) => s + orderMontant(o), 0), nb: os.length, detail }
  })
  // Litres en cours de livraison vs déjà livrés — essence et gasoil séparément (un litre
  // d'essence et un litre de gasoil ne se mélangent pas), carburant uniquement (seul pôle
  // compté en litres avec une notion physique de cuve avant/après).
  const litresParProduit = ['essence', 'gasoil'].map(produit => {
    const os = orders.filter(o => (o.categorie || 'carburant') === 'carburant' && o.produit === produit && EN_COURS_STATUTS.includes(o.statut))
    const deja = (o) => N(recvTotals[o.id]?.quantite_recue_total)
    const livres = os.reduce((s, o) => s + deja(o), 0)
    const restant = os.reduce((s, o) => s + Math.max(0, N(o.quantite_commandee) - deja(o)), 0)
    return { produit, label: produit === 'essence' ? 'Essence' : 'Gasoil', livres, restant, nb: os.length }
  })

  const columns = [
    { key: 'date_proposee', header: 'Proposée', render: o => <span style={{ whiteSpace: 'nowrap' }}>{frDate(dateOf(o))}</span> },
    { key: 'date_etape', header: 'Lancée / Reçue', render: o => (
      <span style={{ whiteSpace: 'nowrap' }}>
        {o.statut === 'recue' && o.report_date ? frDate(o.report_date) : o.date_lancement ? frDate(o.date_lancement) : '—'}
      </span>
    ) },
    { key: 'categorie', header: 'Catégorie', render: o => (CATS.find(c => c[0] === (o.categorie || 'carburant')) || [, o.categorie])[1] },
    { key: 'produit', header: 'Produit / détail', render: o => (o.categorie || 'carburant') === 'superette'
      ? <span title={(o.lignes || []).map(l => `${l.article} ${l.detail ? '('+l.detail+')' : '×'+l.qte}`).join(' · ')}>{(o.lignes || []).length} article(s)</span>
      : <>{o.produit}{(o.avec_consigne || o.consigne_seule) && <span style={{ marginLeft: 6, color: 'var(--text-muted)', font: '400 12px/1.25 var(--font-ui)' }}>({o.consigne_seule ? 'consigne seule' : 'avec consigne'})</span>}</> },
    { key: 'qte', header: 'Qté', numeric: true, align: 'right', render: o => (o.categorie || 'carburant') !== 'superette' && N(o.quantite_commandee) ? N(o.quantite_commandee).toLocaleString('fr-FR') : '—' },
    { key: 'statut', header: 'Statut', render: o => { const st = ORDER_STATUS_TONES[o.statut] || { label: o.statut, tone: 'idle' }; return <Badge tone={st.tone}>{st.label}</Badge> } },
    { key: 'actions', header: '', align: 'right', render: o => {
      // Le libellé doit refléter ce qui se passe réellement au clic, pas juste le statut de
      // la commande : un directeur (validate_orders sans manage_orders) ouvre le même tiroir
      // mais n'y voit aucun formulaire de réception (cf. plus bas, gardé par can('manage_orders'))
      // — lui afficher "Réceptionner" serait trompeur, "Détail" reflète ce qu'il peut vraiment faire.
      const peutReceptionner = (o.statut === 'lancee' || o.statut === 'partielle') && can('manage_orders')
      return (
      <div onClick={e => e.stopPropagation()}>
        <Button size="sm" tone={['proposee', 'validee', 'lancee', 'partielle'].includes(o.statut) ? 'dark' : 'neutral'} onClick={() => setDetailId(o.id)}>
          {peutReceptionner ? 'Réceptionner' : 'Détail'}
        </Button>
      </div>
      )
    } },
  ]

  // Délai, paiement, avancement et note : déplacés du tableau (trop dense) vers le panneau de
  // détail, ouvert au clic sur une ligne ou sur le bouton Détail/Réceptionner.
  const detailOrder = orders.find(o => o.id === detailId) || null
  function avancementInfo(o) {
    const cat = o.categorie || 'carburant'
    const livre = cat !== 'carburant' ? null
      : livreReel[o.id] != null ? livreReel[o.id]
      : (o.cuve_apres != null && o.cuve_avant != null) ? N(o.cuve_apres) - N(o.cuve_avant) : null
    const perte = livre != null ? Math.max(0, N(o.quantite_commandee) - livre) : null
    const seuil = N(o.quantite_commandee) * N(settings.taux_perte_acceptable) / 100
    const perteNA = perte != null ? Math.max(0, perte - seuil) : null
    const t = recvTotals[o.id] || {}; const deja = N(t.quantite_recue_total)
    const reste = Math.max(N(o.quantite_commandee) - deja, 0)
    return { cat, livre, perte, perteNA, deja, reste }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-6)' }}>
      {msg && <AlertBanner tone="ok" title="Succès">{msg}</AlertBanner>}
      {err && <AlertBanner tone="alarm" title="Erreur">{err}</AlertBanner>}
      {matinWarn && <AlertBanner tone="warn" title="Pense au relevé du matin">{matinWarn}</AlertBanner>}

      {/* ===== DEMANDES DE CORRECTION DE PRIX D'ACHAT — directeur (validate_orders) ou admin ===== */}
      {(isAdmin || can('validate_orders')) && priceRequests.length > 0 && (
        <Panel title="Demandes de correction de prix d'achat" meta={`${priceRequests.length}`} flush>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', padding: 'var(--gutter-panel)' }}>
            {priceRequests.map(req => (
              <div key={req.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--sp-3)', flexWrap: 'wrap', padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', border: '1px solid var(--border-hairline)' }}>
                <div>
                  <b style={{ font: 'var(--fw-semibold) 15px/1.2 var(--font-ui)', color: 'var(--text-primary)' }}>
                    {req.products?.nom || 'Produit'} ({req.products?.categorie})
                  </b>
                  <div style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 'var(--sp-1)' }}>
                    {req.prix_actuel ? fcfa(req.prix_actuel) : 'non renseigné'} → <b style={{ color: 'var(--state-alarm)' }}>{fcfa(req.prix_demande)}</b>
                    {req.motif ? ` — ${req.motif}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 'var(--sp-2)' }}>
                  <Button size="sm" tone="dark" disabled={priceReqBusy} onClick={() => traiterPriceRequest(req, 'validee')}>Valider</Button>
                  <Button size="sm" tone="danger" disabled={priceReqBusy} onClick={() => traiterPriceRequest(req, 'refusee')}>Refuser</Button>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {/* ===== À TRAITER + COMMANDES EN COURS PAR PÔLE — une seule ligne de métriques, cliquables =====
          Dynamique : une carte n'apparaît que si elle a quelque chose à montrer. */}
      {(nbAValider > 0 || nbALancer > 0 || nbAReceptionner > 0 || commandesEnCoursParPole.some(p => p.nb > 0)) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 'var(--sp-4)' }}>
          {nbAValider > 0 && <div onClick={() => setFStatut('proposee')} style={{ cursor: 'pointer' }}><Kpi label="À valider" value={nbAValider} status="warn" /></div>}
          {nbALancer > 0 && <div onClick={() => setFStatut('validee')} style={{ cursor: 'pointer' }}><Kpi label="À lancer" value={nbALancer} status="info" /></div>}
          {nbAReceptionner > 0 && <div onClick={() => setFStatut('a_receptionner')} style={{ cursor: 'pointer' }}><Kpi label="À réceptionner" value={nbAReceptionner} status="alarm" /></div>}
          {commandesEnCoursParPole.map(p => p.nb > 0 && (
            <div key={p.key} onClick={() => { setFCat(p.key); setFStatut('tous') }} style={{ cursor: 'pointer' }}>
              <Kpi label={p.label} value={fcfa(p.value)} sub={p.detail} status="info" />
            </div>
          ))}
          {litresParProduit.map(l => (l.restant > 0 || l.livres > 0) && (
            <div key={l.produit} onClick={() => { setFCat('carburant'); setFStatut('tous') }} style={{ cursor: 'pointer' }}>
              <Kpi label={`Litres ${l.label} en cours`} value={`${Math.round(l.restant).toLocaleString('fr-FR')} L`}
                sub={`${Math.round(l.livres).toLocaleString('fr-FR')} L déjà livrés`} status="info" />
            </div>
          ))}
        </div>
      )}

      {/* Proposer une commande + déclarer une réception gaz promo (dépôt-vente, mécanique
          distincte : NCE fournisseur, pas une commande classique) sur la même ligne, la
          commande en premier — demande explicite de l'utilisateur. Le tableau des réceptions
          gaz promo vit dans son propre onglet ci-dessous, plus bas sur cette page. */}
      {(can('manage_orders') || has('gaz_promo')) && (
        <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
          {can('manage_orders') && !showPropose && (
            <Button tone="primary" onClick={() => setShowPropose(true)}>+ Proposer une nouvelle commande</Button>
          )}
          {has('gaz_promo') && !showGazPromoForm && (
            <Button tone={mainTab === 'gazpromo' ? 'primary' : 'dark'} icon="plus"
              onClick={() => { setMainTab('gazpromo'); setShowGazPromoForm(true) }}>Réception gaz promo (dépôt-vente)</Button>
          )}
        </div>
      )}

      {can('manage_orders') && showPropose && (
        <Panel title="Proposer une commande" actions={<Button size="sm" onClick={() => setShowPropose(false)}>Fermer</Button>}>
          <form onSubmit={propose} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
            <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
              <Field label="Catégorie" style={{ flex: '1 1 180px' }}>
                <Select value={nf.categorie} onChange={e => changeCat(e.target.value)} options={cats.map(([k, l]) => ({ value: k, label: l }))} style={{ width: '100%' }} />
              </Field>
              <Field label="Date de proposition" style={{ flex: '1 1 180px' }}>
                <Input type="date" value={nf.date_proposition} max={today()} onChange={e => setNf({ ...nf, date_proposition: e.target.value })} />
              </Field>
            </div>

            {nf.categorie === 'carburant' && <>
              <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>
                Commande simultanée essence + gasoil : renseignez la quantité de chaque produit (laissez à 0 ce que vous ne commandez pas). Une commande sera créée par produit. Minimum {MIN_CARBURANT.toLocaleString('fr-FR')} L par produit (exigence fournisseur).
              </p>

              {(pa('essence') === 0 || pa('gasoil') === 0) && (
                <AlertBanner tone="alarm" title="Prix manquant">
                  Prix d'achat manquant pour {[pa('essence') === 0 && 'essence', pa('gasoil') === 0 && 'gasoil'].filter(Boolean).join(' et ')} — les coûts affichés ci-dessous seront à 0 F.
                  Renseignez-le dans <b>Stations et équipe → Prix &amp; marge → Prix d'achat</b> avant de proposer cette commande.
                </AlertBanner>
              )}

              {!bonsOn && <AlertBanner tone="info" title="Info">Les bons sont désormais virés directement en banque : les commandes se règlent à 100 % par chèque.</AlertBanner>}

              {bonsOn && (
                <Panel title="Combinaisons possibles" meta={`bons disponibles : ${fcfa(bonsRestant)}`} flush
                  bodyStyle={openCombos ? undefined : { display: 'none' }}
                  actions={<IconButton icon="chevron-down" size="sm" title={openCombos ? 'Masquer' : 'Afficher'}
                    onClick={() => setOpenCombos(v => !v)} style={{ transform: openCombos ? 'rotate(180deg)' : 'none' }} />}>
                  <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 'var(--sp-4) var(--gutter-panel) 0' }}>
                    Pour une quantité donnée, part payée en bons (dans la limite du disponible) vs complément en chèque — calculé indépendamment pour chaque produit.
                  </p>
                  <div style={{ marginTop: 'var(--sp-4)' }}>
                    <DataTable columns={[
                      { key: 'litres', header: 'Litres', numeric: true, align: 'right', render: row => row.litres.toLocaleString('fr-FR') },
                      { key: 'ce', header: 'Coût essence', numeric: true, align: 'right', render: row => fcfa(row.litres * pa('essence')) },
                      { key: 'be', header: 'Bons', numeric: true, align: 'right', render: row => fcfa(Math.min(bonsRestant, row.litres * pa('essence'))) },
                      { key: 'che', header: 'Chèque', numeric: true, align: 'right', render: row => fcfa(row.litres * pa('essence') - Math.min(bonsRestant, row.litres * pa('essence'))) },
                      { key: 'choose_e', header: '', render: row => <Button size="sm" onClick={() => chooseCombo('essence', row.litres)}>Choisir</Button> },
                      { key: 'cg', header: 'Coût gasoil', numeric: true, align: 'right', render: row => fcfa(row.litres * pa('gasoil')) },
                      { key: 'bg', header: 'Bons', numeric: true, align: 'right', render: row => fcfa(Math.min(bonsRestant, row.litres * pa('gasoil'))) },
                      { key: 'chg', header: 'Chèque', numeric: true, align: 'right', render: row => fcfa(row.litres * pa('gasoil') - Math.min(bonsRestant, row.litres * pa('gasoil'))) },
                      { key: 'choose_g', header: '', render: row => <Button size="sm" onClick={() => chooseCombo('gasoil', row.litres)}>Choisir</Button> },
                    ]} rows={COMBOS.map(q => ({ id: q, litres: q }))} />
                  </div>
                  <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 'var(--sp-4) var(--gutter-panel) 0' }}>
                    Si vous choisissez essence et gasoil, cliquez ensuite « Utiliser les bons disponibles » pour répartir correctement le pool de bons partagé entre les deux.
                  </p>
                  <div style={{ padding: '0 var(--gutter-panel) var(--gutter-panel)', marginTop: 'var(--sp-3)' }}>
                    <Button size="sm" onClick={applyBonsAuto}>Utiliser les bons disponibles (répartir sur les quantités saisies)</Button>
                  </div>
                </Panel>
              )}

              {nf.rows.map((r, i) => (
                <div key={r.produit} style={{ padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', border: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
                  <b style={{ textTransform: 'capitalize', font: 'var(--fw-semibold) 15px/1.2 var(--font-ui)', color: 'var(--text-primary)' }}>{r.produit}</b>
                  <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
                    <Field label="Quantité (L)" style={{ flex: '1 1 140px' }}><Input type="text" inputMode="decimal" numeric value={r.qte} onChange={e => setRow(i, 'qte', e.target.value)} /></Field>
                    {bonsOn && <Field label="Bons (base, F)" style={{ flex: '1 1 140px' }}><Input type="text" inputMode="decimal" numeric value={r.bons} onChange={e => setRow(i, 'bons', e.target.value)} /></Field>}
                    <Field label={bonsOn ? 'Complément chèque (F)' : 'Chèque (F)'} style={{ flex: '1 1 140px' }}><Input type="text" inputMode="decimal" numeric value={r.cheque} onChange={e => setRow(i, 'cheque', e.target.value)} /></Field>
                  </div>
                  <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap', alignItems: 'end' }}>
                    <Field label="Réf. chèque" style={{ flex: '1 1 160px' }}><Input value={r.ref} onChange={e => setRow(i, 'ref', e.target.value)} /></Field>
                    {N(r.qte) > 0 && <span style={{ color: 'var(--state-ok)', font: '400 14px/1.3 var(--font-ui)' }}>Coût estimé <b>{fcfa(N(r.qte) * pa(r.produit))}</b> · financement {fcfa(N(r.bons) + N(r.cheque))}</span>}
                  </div>
                  {N(r.qte) > 0 && N(r.qte) < MIN_CARBURANT && <AlertBanner tone="alarm" title="Quantité insuffisante">Minimum {MIN_CARBURANT.toLocaleString('fr-FR')} L exigé par le fournisseur.</AlertBanner>}
                </div>
              ))}
              {(() => { const t = nf.rows.reduce((s, r) => s + N(r.qte) * pa(r.produit), 0); return t > 0 ? <div style={{ color: 'var(--state-ok)', font: '400 15px/1.3 var(--font-ui)' }}>Total commande : <b>{fcfa(t)}</b></div> : null })()}
            </>}

            {(nf.categorie === 'gaz' || nf.categorie === 'lubrifiant') && <>
              <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>Renseignez les quantités pour tous les types voulus en une seule fois. Une commande sera créée par produit avec une quantité &gt; 0.</p>
              {!nf.rows.length && <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>Aucun produit « {nf.categorie} » dans le catalogue. Ajoutez-les d'abord dans « Produits et prix ».</p>}
              <Field label="Paiement" style={{ maxWidth: 220 }}>
                <Select value={nf.mode_paiement} onChange={e => setNf({ ...nf, mode_paiement: e.target.value })}
                  options={[{ value: 'cheque', label: 'Chèque' }, { value: 'especes', label: 'Espèces' }, ...(bonsOn ? [{ value: 'bons', label: 'Bons' }] : [])]} style={{ width: '100%' }} />
              </Field>
              {nf.rows.length > 0 && (
                <DataTable columns={[
                  { key: 'produit', header: 'Produit' },
                  ...(nf.categorie === 'gaz' ? [{ key: 'consigne', header: 'Type de commande', render: r => (
                    <Select size="sm" value={r.consigneMode || 'aucune'} onChange={e => setConsigneMode(r.id, nf.categorie, e.target.value)} style={{ minWidth: 170 }}
                      options={[
                        { value: 'aucune', label: 'Recharge seule' },
                        { value: 'avec', label: 'Recharge + consigne (neuves)' },
                        { value: 'seule', label: 'Consigne seule' },
                      ]} />
                  ) }] : []),
                  { key: 'pa', header: 'Prix d\'achat', numeric: true, align: 'right', render: r => {
                    const pa = pxAchat(nf.categorie, r.produit, r.consigneMode)
                    return <span style={{ color: pa ? 'var(--text-muted)' : 'var(--state-alarm)' }}>{pa ? fcfa(pa) : 'manquant'}</span>
                  } },
                  { key: 'qte', header: 'Quantité', numeric: true, align: 'right', render: r => {
                    const pr = prodOf(nf.categorie).find(x => x.nom === r.produit)
                    const hasCondit = pr && N(pr.conditionnement_qte) > 0
                    if (!hasCondit) return <Input size="sm" type="text" inputMode="decimal" numeric value={r.qte} onChange={e => setQte(r.id, nf.categorie, e.target.value)} style={{ width: 90 }} />
                    return (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-1)', justifyContent: 'flex-end' }}>
                        <Input size="sm" type="text" inputMode="numeric" numeric value={r.qteCartons || ''} placeholder="0" style={{ width: 50 }} onChange={e => setRowPackaging(r.id, nf.categorie, { qteCartons: e.target.value })} />
                        <span style={{ font: '400 12px/1 var(--font-ui)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{pr.conditionnement_nom || 'carton'}+</span>
                        <Input size="sm" type="text" inputMode="numeric" numeric value={r.qteUnites || ''} placeholder="0" style={{ width: 50 }} onChange={e => setRowPackaging(r.id, nf.categorie, { qteUnites: e.target.value })} />
                        <span style={{ font: '400 12px/1 var(--font-ui)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{pr.unite || 'u'} = {r.qte || 0}</span>
                      </div>
                    )
                  } },
                  { key: 'montant', header: 'Montant (F)', numeric: true, align: 'right', render: r => <b>{r.montant ? fcfa(N(r.montant)) : '—'}</b> },
                  { key: 'actions', header: '', render: r => (
                    <Button size="sm" onClick={() => { setPriceReqOpenFor(priceReqOpenFor === r.product_id ? null : r.product_id); setPriceReqValue({ prix: '', motif: '' }) }}>
                      Prix incorrect ?
                    </Button>
                  ) },
                ]} rows={nf.rows.map((r, i) => ({ ...r, id: i }))} />
              )}
              {priceReqOpenFor != null && (() => {
                const row = nf.rows.find(r => r.product_id === priceReqOpenFor)
                if (!row) return null
                const pa = pxAchat(nf.categorie, row.produit)
                return (
                  <Panel title={`Demander la correction du prix d'achat — ${row.produit}`} flush>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', padding: 'var(--gutter-panel)' }}>
                      <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>
                        Prix catalogue actuel : <b>{pa ? fcfa(pa) : 'non renseigné'}</b>. Votre demande sera examinée par le directeur ou l'admin avant d'être appliquée.
                      </p>
                      <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
                        <Field label="Prix d'achat correct (F)" style={{ flex: '1 1 160px' }}>
                          <Input type="text" inputMode="decimal" numeric value={priceReqValue.prix} onChange={e => setPriceReqValue(p => ({ ...p, prix: e.target.value }))} />
                        </Field>
                        <Field label="Motif (optionnel)" style={{ flex: '2 1 220px' }}>
                          <Input value={priceReqValue.motif} onChange={e => setPriceReqValue(p => ({ ...p, motif: e.target.value }))} placeholder="ex : fournisseur a augmenté ses tarifs" />
                        </Field>
                      </div>
                      <Button type="button" tone="primary" disabled={priceReqBusy} style={{ alignSelf: 'flex-start' }}
                        onClick={() => submitPriceRequest(priceReqOpenFor, pa)}>
                        {priceReqBusy ? 'Envoi…' : 'Envoyer la demande'}
                      </Button>
                    </div>
                  </Panel>
                )
              })()}
              {(() => { const t = nf.rows.reduce((s, r) => s + N(r.montant), 0); return t > 0 ? <div style={{ color: 'var(--state-ok)', font: '400 15px/1.3 var(--font-ui)' }}>Total à payer : <b>{fcfa(t)}</b></div> : null })()}
            </>}

            {nf.categorie === 'superette' && <>
              <div style={{ font: 'var(--fw-semibold) 13px/1.25 var(--font-ui)', color: 'var(--text-muted)' }}>Articles</div>
              {!prodOf('superette').length && <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>Aucun produit « supérette » dans le catalogue. Ajoutez-les d'abord dans « Produits et prix ».</p>}
              {nf.lignes.map((l, i) => {
                const pr = prodOf('superette').find(p => p.nom === l.article)
                const hasGros = pr && N(pr.conditionnement_qte) > 0 && N(pr.prix_achat_gros) > 0
                const pu = puLigne(l)
                return (
                  <div key={i} style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'end' }}>
                    <Field label="Article" style={{ flex: '2 1 180px' }}>
                      <Select value={l.article} onChange={e => setLigne(i, { article: e.target.value, mode: 'detail' })}
                        options={[{ value: '', label: 'Choisir…' }, ...prodOf('superette').map(p => ({ value: p.nom, label: p.nom }))]} style={{ width: '100%' }} />
                    </Field>
                    {hasGros && <Field label="Prix" style={{ flex: '1 1 160px' }}>
                      <Select value={l.mode} onChange={e => setLigne(i, { mode: e.target.value })}
                        options={[{ value: 'detail', label: `Détail (${fcfa(N(pr.prix_achat))})` }, { value: 'gros', label: `${pr.conditionnement_nom || 'Carton'} (${fcfa(N(pr.prix_achat_gros))})` }]} style={{ width: '100%' }} />
                    </Field>}
                    <Field label={l.mode === 'gros' ? `Qté (${pr?.conditionnement_nom || 'carton'})` : 'Quantité'} style={{ flex: '1 1 90px' }}>
                      <Input type="text" inputMode="decimal" numeric value={l.qte} placeholder="qté" onChange={e => setLigne(i, { qte: e.target.value })} />
                    </Field>
                    {N(l.qte) > 0 && (pu > 0
                      ? <span style={{ color: 'var(--state-ok)', font: '400 14px/1.3 var(--font-ui)' }}>{fcfa(N(l.qte) * pu)}</span>
                      : <span style={{ color: 'var(--state-alarm)', font: '400 13px/1.3 var(--font-ui)' }}>prix manquant</span>)}
                    {nf.lignes.length > 1 && <Button type="button" size="sm" tone="ghost" onClick={() => setNf({ ...nf, lignes: nf.lignes.filter((_, j) => j !== i) })}>✕</Button>}
                  </div>
                )
              })}
              <Button type="button" onClick={() => setNf({ ...nf, lignes: [...nf.lignes, { article: '', mode: 'detail', qte: '' }] })} style={{ alignSelf: 'flex-start' }}>+ Article</Button>
              <Field label="Paiement" style={{ maxWidth: 220 }}>
                <Select value={nf.mode_paiement} onChange={e => setNf({ ...nf, mode_paiement: e.target.value })} options={[{ value: 'cheque', label: 'Chèque' }, { value: 'especes', label: 'Espèces' }]} style={{ width: '100%' }} />
              </Field>
              {(() => { const t = nf.lignes.reduce((s, l) => s + N(l.qte) * puLigne(l), 0); return t > 0 ? <div style={{ color: 'var(--state-ok)', font: '400 15px/1.3 var(--font-ui)' }}>Total à payer : <b>{fcfa(t)}</b></div> : null })()}
            </>}

            <Field label="Note"><Input value={nf.note} onChange={e => setNf({ ...nf, note: e.target.value })} /></Field>
            <Button type="submit" tone="primary" style={{ alignSelf: 'flex-start' }}>Proposer la commande</Button>
          </form>
        </Panel>
      )}

      {/* ===== HISTORIQUE DES COMMANDES + RÉCEPTIONS RÉCENTES — un seul panneau à onglets =====
          Réceptions récentes : quand deux commandes du même produit sont en cours en même temps,
          chaque tiroir de détail ne montre que SES propres réceptions — impossible de voir si
          deux commandes se chevauchent (bug réel repéré : une réception mal attribuée dupliquait
          une plage de cuve déjà couverte par une autre commande, invisible commande par commande).
          Cette vue rassemble tout, dans l'ordre, pour repérer ça d'un coup d'œil. La commande est
          identifiée par sa date de proposition + quantité (un simple "#24" ne veut rien dire),
          pas par son id technique. */}
      <Panel flush>
        <Tabs items={[
          { value: 'historique', label: 'Historique des commandes' },
          ...(!isPompiste ? [{ value: 'receptions', label: 'Réceptions récentes' }] : []),
          ...(has('gaz_promo') ? [{ value: 'gazpromo', label: 'Gaz promo' }] : []),
        ]} value={(mainTab === 'receptions' && isPompiste) || (mainTab === 'gazpromo' && !has('gaz_promo')) ? 'historique' : mainTab} onChange={setMainTab} />

        {mainTab === 'historique' && (<>
          <div style={{ padding: 'var(--gutter-panel)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
            <div style={{ font: '400 14px/1.25 var(--font-ui)', color: 'var(--text-muted)' }}>{shown.length} commande(s) · total {fcfa(totalMontant)}</div>
            <div style={{ display: 'flex', gap: 'var(--sp-2)', flexWrap: 'wrap', alignItems: 'center' }}>
              <PeriodPicker years={years} months={months} setYears={setYears} setMonths={setMonths} availableYears={orderYears} />
              <Select size="sm" value={fCat} onChange={e => setFCat(e.target.value)}
                options={[{ value: 'tous', label: 'Toutes catégories' }, ...cats.map(([k, l]) => ({ value: k, label: l }))]} />
              <Select size="sm" value={fStatut} onChange={e => setFStatut(e.target.value)}
                options={[['en_cours', `En cours, tous mois — pas encore reçues (${nbAValider + nbALancer + nbAReceptionner})`], ['recue', `Reçues (${count('recue')}, mois sélectionné)`], ['tous', 'Tous statuts (mois sélectionné)'], ['proposee', `Proposées (${count('proposee')})`], ['validee', `Validées (${count('validee')})`], ['a_receptionner', `À réceptionner (${nbAReceptionner})`], ['lancee', `Lancées (${count('lancee')})`], ['partielle', `Partielles (${count('partielle')})`], ['annulee', `Refusées (${count('annulee')})`]].map(([k, l]) => ({ value: k, label: l }))} />
              {filtersActive && <Button size="sm" onClick={resetFilters}>Réinitialiser</Button>}
            </div>
            {fStatut === 'en_cours' && (() => {
              // Le filtre par défaut exclut volontairement les commandes déjà reçues (pour rester
              // concentré sur ce qui reste à traiter) — mais ça peut donner l'impression trompeuse
              // qu'une catégorie entière (gaz, lubrifiant...) n'a jamais eu de commande du tout.
              // Bandeau explicite plutôt que de laisser deviner, signalé après un vrai cas où
              // l'utilisateur a cru à une perte de données alors que les 32 commandes existaient,
              // juste cachées par ce filtre.
              const recuesCachees = orders.filter(o => o.statut === 'recue' && (fCat === 'tous' || (o.categorie || 'carburant') === fCat))
              if (!recuesCachees.length) return null
              return (
                <AlertBanner tone="info" title="Commandes déjà reçues non affichées ici"
                  action={<Button size="sm" onClick={() => setFStatut('recue')}>Afficher les reçues</Button>}>
                  {recuesCachees.length} commande{recuesCachees.length > 1 ? 's' : ''} {fCat === 'tous' ? 'toutes catégories confondues' : 'de cette catégorie'} déjà reçue{recuesCachees.length > 1 ? 's' : ''} {recuesCachees.length > 1 ? 'ne sont pas affichées' : "n'est pas affichée"} ici — le filtre « En cours » les exclut volontairement.
                </AlertBanner>
              )
            })()}
          </div>
          <DataTable columns={columns} rows={pageRows} onRowClick={o => setDetailId(o.id)} />
          <Pagination page={pageClamped} pageCount={pageCount} total={shown.length} pageSize={pageSize}
            onPage={setPage} onPageSize={s => { setPageSize(s); setPage(1) }} />
        </>)}

        {mainTab === 'receptions' && !isPompiste && (() => {
          // Carburant filtré par produit (essence/gasoil sont LE produit) ; gaz/lubrifiant/
          // supérette filtrés par catégorie (plusieurs produits possibles chacun) — manquaient
          // ici alors que leurs réceptions sont bien dans order_receptions (signalé par l'utilisateur).
          const RECEPTION_FILTERS = [
            { value: 'essence', label: 'Essence', match: r => r.fuel_orders?.produit === 'essence' },
            { value: 'gasoil', label: 'Gasoil', match: r => r.fuel_orders?.produit === 'gasoil' },
            { value: 'gaz', label: 'Gaz', match: r => r.fuel_orders?.categorie === 'gaz' },
            { value: 'lubrifiant', label: 'Lubrifiant', match: r => r.fuel_orders?.categorie === 'lubrifiant' },
            { value: 'superette', label: 'Supérette', match: r => r.fuel_orders?.categorie === 'superette' },
          ].filter(f => activite(f.value === 'essence' || f.value === 'gasoil' ? 'carburant' : f.value))
          const filtreActif = RECEPTION_FILTERS.find(f => f.value === recProduit) || RECEPTION_FILTERS[0]
          const rows = allReceptions.filter(r => filtreActif?.match(r)).slice(0, 20)
          const uniteDe = (r) => r.fuel_orders?.categorie === 'carburant' || !r.fuel_orders?.categorie ? ' L'
            : ' ' + (products.find(p => p.categorie === r.fuel_orders.categorie && p.nom === r.fuel_orders.produit)?.unite || 'unité')
          const recColumns = [
            { key: 'report_date', header: 'Date', render: r => frDate(r.report_date) },
            { key: 'produit', header: 'Produit', render: r => r.fuel_orders?.produit || '—' },
            { key: 'order_id', header: 'Commande', render: r => r.fuel_orders?.date_proposition
              ? <span title={`id ${r.order_id}`}>{frDate(r.fuel_orders.date_proposition)} · {N(r.fuel_orders.quantite_commandee).toLocaleString('fr-FR')}{uniteDe(r)}</span>
              : <Tag>#{r.order_id}</Tag> },
            { key: 'cuve', header: 'Cuve avant → après', render: r => r.cuve_avant != null && r.cuve_apres != null
              ? `${N(r.cuve_avant).toLocaleString('fr-FR')} → ${N(r.cuve_apres).toLocaleString('fr-FR')} L` : '—' },
            { key: 'quantite_recue', header: 'Quantité', numeric: true, align: 'right', render: r => N(r.quantite_recue).toLocaleString('fr-FR') + uniteDe(r) },
            { key: 'statut', header: 'Statut commande', render: r => { const st = ORDER_STATUS_TONES[r.fuel_orders?.statut] || {}; return <Badge tone={st.tone || 'idle'}>{st.label || r.fuel_orders?.statut}</Badge> } },
          ]
          return (<>
            <div style={{ padding: 'var(--gutter-panel)', paddingBottom: 0 }}>
              <Tabs items={RECEPTION_FILTERS.map(({ value, label }) => ({ value, label }))} value={filtreActif?.value} onChange={setRecProduit} />
            </div>
            <div style={{ marginTop: 'var(--sp-4)' }}>
              {rows.length ? <DataTable columns={recColumns} rows={rows} /> : <PanelEmpty icon="fuel" label="Aucune réception récente pour ce produit" />}
            </div>
          </>)
        })()}

        {mainTab === 'gazpromo' && has('gaz_promo') && (
          <div style={{ padding: 'var(--gutter-panel)' }}>
            <GazPromoReceptions showForm={showGazPromoForm} onCloseForm={() => setShowGazPromoForm(false)} />
          </div>
        )}
      </Panel>

      {/* ===== PANNEAU DE DÉTAIL — délai/paiement/avancement/note + actions contextuelles ===== */}
      <Drawer open={!!detailOrder} onClose={() => setDetailId(null)}
        title={detailOrder ? `${(CATS.find(c => c[0] === (detailOrder.categorie || 'carburant')) || [, detailOrder.categorie])[1]}${detailOrder.produit ? ' — ' + detailOrder.produit : ''}` : ''}
        meta={detailOrder && (ORDER_STATUS_TONES[detailOrder.statut] || {}).label}>
        {detailOrder && (() => {
          const o = detailOrder
          const cat = o.categorie || 'carburant'
          const { livre, perte, perteNA, deja, reste } = avancementInfo(o)
          const r = recv[o.id]
          const peutValiderCette = o.statut === 'proposee' && (can('validate_orders') || can('manage_orders'))
          const e = editProposee[o.id] || {}
          const setE = (patch) => setEditProposee(p => ({ ...p, [o.id]: { ...p[o.id], ...patch } }))
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
              <div>
                <DrawerRow label="Proposée le" value={frDate(dateOf(o))} />
                {o.date_lancement && <DrawerRow label="Lancée le" value={frDate(o.date_lancement)} />}
                {o.statut === 'recue' && o.report_date && <DrawerRow label="Reçue le" value={frDate(o.report_date)} />}
                <DrawerRow label="Délai lancement→réception" value={delaiJours(o) != null ? `${delaiJours(o)} j` : '—'} />
                {peutValiderCette ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', padding: 'var(--sp-3)', margin: 'var(--sp-2) 0', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)' }}>
                    <p style={{ font: '600 13px/1.3 var(--font-ui)', color: 'var(--text-muted)', margin: 0, textTransform: 'uppercase', letterSpacing: '.02em' }}>Vérifier avant de valider — corrigez si besoin</p>
                    <Field label="Quantité commandée"><Input type="text" inputMode="decimal" numeric value={e.quantite_commandee ?? String(o.quantite_commandee ?? '')} onChange={ev => setE({ quantite_commandee: ev.target.value })} /></Field>
                    {cat === 'carburant' ? (
                      <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
                        <Field label="Bons" style={{ flex: 1 }}><Input type="text" inputMode="decimal" numeric value={e.bons_base ?? String(o.bons_base ?? '')} onChange={ev => setE({ bons_base: ev.target.value })} /></Field>
                        <Field label="Chèque" style={{ flex: 1 }}><Input type="text" inputMode="decimal" numeric value={e.cheque_montant ?? String(o.cheque_montant ?? '')} onChange={ev => setE({ cheque_montant: ev.target.value })} /></Field>
                      </div>
                    ) : (
                      <Field label={`Montant (${o.mode_paiement || 'paiement'})`}><Input type="text" inputMode="decimal" numeric value={e.montant_paiement ?? String(o.montant_paiement ?? '')} onChange={ev => setE({ montant_paiement: ev.target.value })} /></Field>
                    )}
                  </div>
                ) : (
                  <>
                    <DrawerRow label="Quantité commandée" value={`${N(o.quantite_commandee).toLocaleString('fr-FR')}${cat === 'carburant' ? ' L' : ''}`} />
                    <DrawerRow label="Paiement" mono={false} value={cat === 'carburant'
                      ? <>{fcfa(orderMontant(o))}{o.bons_base ? ` · bons ${fcfa(o.bons_base)}` : ''}{o.cheque_montant ? ` · chèque ${fcfa(o.cheque_montant)}` : ''}</>
                      : <>{o.mode_paiement || '—'} · {fcfa(o.montant_paiement)}</>} />
                  </>
                )}
                {o.statut === 'annulee' && o.motif_refus && <DrawerRow label="Motif du refus" mono={false} status="alarm" value={o.motif_refus} />}
                {(o.statut === 'lancee' || o.statut === 'partielle') && <DrawerRow label="Avancement" value={`reçu ${deja.toLocaleString('fr-FR')}/${N(o.quantite_commandee).toLocaleString('fr-FR')} · reste ${reste.toLocaleString('fr-FR')}`} />}
                {o.statut === 'recue' && cat === 'carburant' && livre != null && (
                  <DrawerRow label="Avancement" status={perteNA > 0 ? 'alarm' : 'ok'}
                    value={`livré ${livre.toLocaleString('fr-FR')} · perte ${perte.toLocaleString('fr-FR')}${perteNA > 0 ? ` (${Math.round(perteNA).toLocaleString('fr-FR')} hors seuil)` : ' ✓'}`} />
                )}
                {o.statut === 'recue' && cat !== 'carburant' && <DrawerRow label="Avancement" value={`reçu ${deja.toLocaleString('fr-FR')}/${N(o.quantite_commandee).toLocaleString('fr-FR')}`} />}
                {o.note && <DrawerRow label="Note" mono={false} value={o.note} />}
                {cat === 'superette' && o.lignes && <DrawerRow label="Articles" mono={false} value={o.lignes.map(l => `${l.article} ${l.detail ? '('+l.detail+')' : '×'+l.qte}`).join(' · ')} />}
              </div>

              {receptions.length > 0 && (
                <div>
                  <div style={{ font: 'var(--fw-semibold) 13px/1.25 var(--font-ui)', color: 'var(--text-muted)', marginBottom: 'var(--sp-3)' }}>
                    Réceptions{receptions.length > 1 ? ` (${receptions.length} passages)` : ''}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                    {receptions.map(r => editRecId === r.id ? (
                      <div key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', padding: 'var(--sp-3)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)' }}>
                        <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
                          <Field label="Qté reçue (L)" style={{ flex: '1 1 120px' }}><Input type="text" inputMode="decimal" numeric value={editRecForm.quantite_recue} onChange={e => setEditRecForm(p => ({ ...p, quantite_recue: e.target.value }))} /></Field>
                          {cat === 'carburant' && <>
                            <Field label="Cuve avant" style={{ flex: '1 1 120px' }}><Input type="text" inputMode="decimal" numeric value={editRecForm.cuve_avant} onChange={e => setEditRecForm(p => ({ ...p, cuve_avant: e.target.value }))} /></Field>
                            <Field label="Cuve après" style={{ flex: '1 1 120px' }}><Input type="text" inputMode="decimal" numeric value={editRecForm.cuve_apres} onChange={e => setEditRecForm(p => ({ ...p, cuve_apres: e.target.value }))} /></Field>
                          </>}
                          <Field label="Date" style={{ flex: '1 1 140px' }}><Input type="date" value={editRecForm.date} max={today()} onChange={e => setEditRecForm(p => ({ ...p, date: e.target.value }))} /></Field>
                        </div>
                        <div style={{ display: 'flex', gap: 'var(--sp-2)' }}>
                          <Button size="sm" tone="dark" onClick={() => saveEditRec(o, r)}>Enregistrer</Button>
                          <Button size="sm" onClick={() => setEditRecId(null)}>Annuler</Button>
                        </div>
                      </div>
                    ) : (
                      <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--sp-3)', padding: 'var(--sp-3)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', font: '400 14px/1.4 var(--font-ui)' }}>
                        <span style={{ color: 'var(--text-body)' }}>
                          {frDate(r.report_date)} — {N(r.quantite_recue).toLocaleString('fr-FR')} L
                          {cat === 'carburant' && r.cuve_avant != null && r.cuve_apres != null && ` (cuve ${N(r.cuve_avant).toLocaleString('fr-FR')} → ${N(r.cuve_apres).toLocaleString('fr-FR')})`}
                        </span>
                        <div style={{ display: 'flex', gap: 'var(--sp-3)', alignItems: 'center' }}>
                          {r.photo_path && <PhotoLink path={r.photo_path}>Photo</PhotoLink>}
                          {isAdmin && <>
                            <Button size="sm" onClick={() => startEditRec(r)}>Modifier</Button>
                            <Button size="sm" tone="danger" onClick={() => deleteRec(o, r)}>Supprimer</Button>
                          </>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {peutValiderCette && showMotif !== o.id && (
                <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
                  <Button tone="primary" onClick={() => { valider(o); setDetailId(null) }}>Valider</Button>
                  <Button tone="danger" onClick={() => setShowMotif(o.id)}>Refuser</Button>
                </div>
              )}
              {peutValiderCette && showMotif === o.id && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
                  <Field label="Motif du refus (visible par le chef de piste)" required>
                    <Input value={motifRefus[o.id] || ''} onChange={ev => setMotifRefus(p => ({ ...p, [o.id]: ev.target.value }))} placeholder="ex : quantité incohérente, bons mal calculés…" />
                  </Field>
                  <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
                    <Button tone="danger" onClick={() => { refuser(o); setShowMotif(null); setDetailId(null) }}>Confirmer le refus</Button>
                    <Button onClick={() => setShowMotif(null)}>Annuler</Button>
                  </div>
                </div>
              )}
              {o.statut === 'proposee' && !can('validate_orders') && !can('manage_orders') && <AlertBanner tone="info" title="En attente">En attente de validation par l'administrateur.</AlertBanner>}

              {o.statut === 'validee' && can('manage_orders') && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
                  <Field label="Date de lancement"><Input type="date" value={launch[o.id] || today()} max={today()} onChange={e => setLaunch(p => ({ ...p, [o.id]: e.target.value }))} /></Field>
                  <Button tone="primary" onClick={() => { lancer(o); setDetailId(null) }} style={{ alignSelf: 'flex-start' }}>Lancer la commande</Button>
                </div>
              )}

              {(o.statut === 'lancee' || o.statut === 'partielle') && can('manage_orders') && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
                  <div style={{ font: 'var(--fw-semibold) 13px/1.25 var(--font-ui)', color: 'var(--text-muted)' }}>Réceptionner</div>
                  {(() => {
                    const pr = products.find(p => p.categorie === cat && p.nom === o.produit)
                    const hasCondit = pr && N(pr.conditionnement_qte) > 0
                    if (!hasCondit) return (
                      <Field label="Qté reçue *"><Input type="text" inputMode="decimal" numeric value={r?.quantite_recue ?? (reste ? String(reste) : '')} onChange={e => setRecv(p => ({ ...p, [o.id]: { ...(p[o.id] || { cuve_avant: '', cuve_apres: '', date: today() }), quantite_recue: e.target.value } }))} /></Field>
                    )
                    const updateSplit = (patch) => {
                      const base = r || { cuve_avant: '', cuve_apres: '', date: today() }
                      const next = { ...base, ...patch }
                      setRecv(p => ({ ...p, [o.id]: { ...next, ...packagingSplit({ pr, qteCartons: next.qteCartons, qteUnites: next.qteUnites }) } }))
                    }
                    return (
                      <Field label="Qté reçue *">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-2)' }}>
                          <Input size="sm" type="text" inputMode="numeric" numeric value={r?.qteCartons || ''} placeholder="0" style={{ width: 60 }} onChange={e => updateSplit({ qteCartons: e.target.value })} />
                          <span style={{ font: '400 13px/1.25 var(--font-ui)', color: 'var(--text-muted)' }}>{pr.conditionnement_nom || 'carton'}(s) +</span>
                          <Input size="sm" type="text" inputMode="numeric" numeric value={r?.qteUnites || ''} placeholder="0" style={{ width: 60 }} onChange={e => updateSplit({ qteUnites: e.target.value })} />
                          <span style={{ font: '400 13px/1.25 var(--font-ui)', color: 'var(--text-muted)' }}>{pr.unite || 'unité'}(s) = {r?.quantite_recue || 0}</span>
                        </div>
                      </Field>
                    )
                  })()}
                  {cat === 'carburant' && <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
                    <Field label="Cuve avant"><Input type="text" inputMode="decimal" numeric value={r?.cuve_avant ?? ''} onChange={e => setRecv(p => ({ ...p, [o.id]: { ...(p[o.id] || {}), cuve_avant: e.target.value } }))} /></Field>
                    <Field label="Cuve après"><Input type="text" inputMode="decimal" numeric value={r?.cuve_apres ?? ''} onChange={e => setRecv(p => ({ ...p, [o.id]: { ...(p[o.id] || {}), cuve_apres: e.target.value } }))} /></Field>
                  </div>}
                  {cat === 'carburant' && (() => {
                    const s = cumulStatus({ quantiteCommandee: o.quantite_commandee, deja, recuSaisi: r?.quantite_recue, tauxPerteAcceptable: settings.taux_perte_acceptable })
                    return (
                      <p style={{ font: '400 13px/1.4 var(--font-ui)', color: s.dansLaNorme ? 'var(--state-ok)' : 'var(--state-alarm)', margin: 0 }}>
                        Cumul avec cette réception : {Math.round(s.cumul).toLocaleString('fr-FR')} / {Math.round(s.commande).toLocaleString('fr-FR')} L —
                        {s.dansLaNorme ? ' dans la norme' : ` hors norme (${Math.round(s.perteNa).toLocaleString('fr-FR')} L au-delà du seuil toléré)`}
                      </p>
                    )
                  })()}
                  <Field label="Date"><Input type="date" value={r?.date || today()} max={today()} onChange={e => setRecv(p => ({ ...p, [o.id]: { ...(p[o.id] || {}), date: e.target.value } }))} /></Field>
                  {r?.warnEcart && (
                    <AlertBanner tone="warn" title="Écart détecté">
                      {r.warnEcart}
                      <Checkbox label="Forcer (c'est correct malgré tout)" checked={!!r.forceEcart} onChange={v => setRecv(p => ({ ...p, [o.id]: { ...r, forceEcart: v, warnEcart: v ? '' : r.warnEcart } }))} style={{ marginTop: 'var(--sp-3)' }} />
                    </AlertBanner>
                  )}
                  <EvidenceUpload disabled={!!recPhotoBusy[o.id]}
                    label={recPhotoBusy[o.id] ? 'Envoi…' : r?.photo_path ? 'Photo ✓ (reprendre)' : 'Photo (bon de livraison) — facultatif'}
                    multiple={false} onFiles={files => files[0] && handleReceptionPhoto(o, files[0])} />
                  <Button tone="primary" disabled={!!recSubmitting[o.id]} onClick={() => receptionner(o)} style={{ alignSelf: 'flex-start' }}>{recSubmitting[o.id] ? 'Enregistrement…' : 'Valider la réception'}</Button>
                </div>
              )}

              {isAdmin && <Button tone="danger" onClick={async () => { if (await delOrder(o)) setDetailId(null) }} style={{ alignSelf: 'flex-start' }}>Supprimer la commande</Button>}
            </div>
          )
        })()}
      </Drawer>
    </div>
  )
}

