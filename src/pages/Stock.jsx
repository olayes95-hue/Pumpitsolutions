import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useOffre } from '../lib/offre.jsx'
import { useAuth } from '../lib/auth.jsx'
import { useStation } from '../lib/station.jsx'
import { fcfa, frDate, numFR, today } from '../lib/format'
import { STOCK_MOVEMENT_TONES, STOCK_SOURCE_TONES } from '../lib/tones'
import { resolveProductsForStation, orStationOuPartage } from '../lib/products'
import { Panel, PanelEmpty } from '../ds/pumpit/components/core/Panel.jsx'
import { Button } from '../ds/pumpit/components/core/Button.jsx'
import { Badge } from '../ds/pumpit/components/core/Badge.jsx'
import { Tag } from '../ds/pumpit/components/core/Tag.jsx'
import { Icon } from '../ds/pumpit/components/core/Icon.jsx'
import { Field } from '../ds/pumpit/components/forms/Field.jsx'
import { Input } from '../ds/pumpit/components/forms/Input.jsx'
import { Select } from '../ds/pumpit/components/forms/Select.jsx'
import { PeriodPicker } from '../ds/pumpit/components/forms/PeriodPicker.jsx'
import { AlertBanner } from '../ds/pumpit/components/feedback/AlertBanner.jsx'
import { DataTable } from '../ds/pumpit/components/data/DataTable.jsx'
import { Tabs } from '../ds/pumpit/components/navigation/Tabs.jsx'
import { Kpi } from '../lib/Kpi.jsx'
import { KpiClicable } from '../lib/KpiClicable.jsx'

const N = (v) => (v ? (numFR(v) ?? 0) : 0)
const PAGE_SIZE = 15

// Journée supérette : 8h à 8h, pas minuit à minuit (précisé par l'utilisateur — avant 8h du
// matin, une vente appartient encore à la journée business de la veille). Local à la caisse
// supérette uniquement : ne touche pas à today() (lib/format), utilisé ailleurs dans l'app pour
// des conventions de date différentes (relevés carburant...). Heure locale du navigateur, pas
// UTC (contrairement à today()) — "8h" est une heure murale pour la vendeuse, pas UTC.
function dateMetierSuperette(d = new Date()) {
  const dt = new Date(d)
  if (dt.getHours() < 8) dt.setDate(dt.getDate() - 1)
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

// Pagination simple et fixe (15 lignes/page) pour les tableaux de journalisation
// (Journal des mouvements, Sorties déduites, Historique quotidien) — pas de sélecteur
// de taille, juste précédent/suivant, pour rester léger sur des tableaux déjà denses.
function Pager({ page, setPage, total }) {
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const clamped = Math.min(Math.max(1, page), pageCount)
  if (pageCount <= 1) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 'var(--sp-3)', marginTop: 'var(--sp-3)', font: '400 13px/1.25 var(--font-data)', color: 'var(--text-muted)' }}>
      <Button size="sm" disabled={clamped <= 1} onClick={() => setPage(clamped - 1)}>‹ Précédent</Button>
      <span>Page {clamped} / {pageCount}</span>
      <Button size="sm" disabled={clamped >= pageCount} onClick={() => setPage(clamped + 1)}>Suivant ›</Button>
    </div>
  )
}
const pageSlice = (rows, page) => { const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE)); const p = Math.min(Math.max(1, page), pageCount); return rows.slice((p - 1) * PAGE_SIZE, p * PAGE_SIZE) }
const CATS = [['gaz', 'Gaz'], ['lubrifiant', 'Lubrifiant'], ['superette', 'Supérette']]
const MOVEMENT_LABEL = { entree: 'Livraison', sortie: 'Sortie', ajustement: 'Inventaire' }

// Raisons proposées dans la tuile "Autre mouvement" — le sens (+/-) est dérivé
// automatiquement du type associé, l'utilisateur ne choisit jamais de signe.
const AUTRE_MOUVEMENT_SOURCES = [
  { source: 'casse', type: 'sortie' },
  { source: 'perte', type: 'sortie' },
  { source: 'consommation_interne', type: 'sortie' },
  { source: 'retour_fournisseur', type: 'sortie' },
  { source: 'retour_client', type: 'entree' },
  { source: 'vente', type: 'sortie' },
]

export default function Stock() {
  const { session, isAdmin, isVendeuse, isPompiste, can } = useAuth()
  const peutEditerProduits = isAdmin || can('manage_products')
  const { stationId, stations, vueConsolidee, stationIdsActifs } = useStation()
  const { activite } = useOffre()   // activités incluses dans l'offre de la station courante
  // Vue consolidée (choisie dans le sélecteur de station global, "Toutes les stations") : un
  // résumé en lecture, à côté de tout le reste de la page qui reste volontairement scopé à la
  // station active — compter un inventaire ou déclarer une livraison ne veut rien dire "pour
  // plusieurs stations à la fois", donc on n'y touche pas. État et requêtes totalement séparés de
  // `stock`/`theorique`/etc. utilisés par l'inventaire plus bas, pour ne jamais mélanger les deux.
  const [stockConsolide, setStockConsolide] = useState([])
  const [valeurConsolide, setValeurConsolide] = useState([])
  const stationIdsKey = stationIdsActifs.join(',')
  useEffect(() => {
    if (!vueConsolidee) return
    supabase.from('v_stock_produits').select('*').in('station_id', stationIdsActifs).then(({ data }) => setStockConsolide(data || []))
    supabase.from('v_stock_valeur').select('*').in('station_id', stationIdsActifs).then(({ data }) => setValeurConsolide(data || []))
  }, [vueConsolidee, stationIdsKey])
  const [stock, setStock] = useState([])
  const [valeur, setValeur] = useState([])
  const [mvts, setMvts] = useState([])
  const [sorties, setSorties] = useState([])
  const [theorique, setTheorique] = useState([])
  const [snapshots, setSnapshots] = useState([])
  const [products, setProducts] = useState([])
  // catTab doit être déclaré avant `nm` : blank('entree'), appelé juste dessous pour l'état
  // initial de `nm`, lit catTab par closure — sinon ReferenceError (TDZ) au tout premier rendu.
  const [catTab, setCatTab] = useState('gaz')   // onglet de catégorie actif (Gaz / Lubrifiant / Supérette) — regroupe toutes les infos de cette catégorie
  const [catView, setCatView] = useState('stock')   // 'stock' (état actuel, en cartes) | 'historique' (chronologie) — deux vues séparées plutôt que tout empiler
  const [action, setAction] = useState(null)   // null | 'entree' | 'ajustement'
  const [nm, setNm] = useState(blank('entree'))
  const [fYears, setFYears] = useState([String(today().slice(0, 4))])
  const [fMonths, setFMonths] = useState([today().slice(5, 7)])
  const [fProduit, setFProduit] = useState('')
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [journalPage, setJournalPage] = useState(1)   // pagine aussi l'historique unifié (journal + sorties déduites + déclarations)
  const [stockPage, setStockPage] = useState(1)
  const [stockSearch, setStockSearch] = useState('')
  // Inventaire complet (plusieurs produits à la fois) — demande utilisateur : saisir "Corriger
  // après inventaire" produit par produit n'est pas praticable pour un premier inventaire sur un
  // catalogue de 200+ articles (ex. supérette). Un seul écran de saisie en liste + un seul enregistrement en lot.
  const [inventaireOpen, setInventaireOpen] = useState(false)
  const [inventaireCat, setInventaireCat] = useState(null)
  const [inventaireSearch, setInventaireSearch] = useState('')
  const [inventaireValues, setInventaireValues] = useState({})   // {produitNom: "quantité comptée" en texte}
  const [inventaireBusy, setInventaireBusy] = useState(false)
  // Création d'un article à la volée pendant l'inventaire (demande : la supérette surtout, pour
  // que l'inventaire reflète exactement ce qu'il y a en stock même pour un article pas encore
  // au catalogue). Formulaire complet (pas juste nom/prix) pour pouvoir servir de fiche produit
  // normale une fois validé. Si le compte ne peut pas créer directement (pas manage_products),
  // l'article part en statut 'en_attente' (même convention que Submit.jsx > ajout vendeuse et
  // Products.jsx > "Produits à valider") et le directeur est notifié (table `notifications`).
  const [inventaireNouveau, setInventaireNouveau] = useState(null)   // null | objet brouillon
  const [inventaireCreateBusy, setInventaireCreateBusy] = useState(false)
  // Compléter les infos de base d'un produit EXISTANT mais incomplet, pendant l'inventaire —
  // demande explicite de l'utilisateur ("si dans produit les info de base manquent elle doit
  // pouvoir les renseigner depuis son interface"). RPC dédiée (completer_produit_manquant,
  // migration_v226) : ne comble que les trous, jamais d'écraser une valeur déjà renseignée —
  // utilisable par n'importe qui (vendeuse incluse), pas réservé à manage_products.
  const [completerDrafts, setCompleterDrafts] = useState({})   // {[productId]: {seuil,unite,prix_achat,prix_vente,conditionnement_nom,conditionnement_qte}}
  const [completerBusyId, setCompleterBusyId] = useState(null)
  // Détailler par produit une "Vente" supérette enregistrée sans produit (coût de revient estimé
  // en % du total déclaré par le chef de poste, valeur globale sans détail article) — demande
  // explicite de l'utilisateur, directement depuis "Mes dernières entrées/sorties" plutôt que
  // via Submit.jsx. Insertion directe de mouvements de stock itemisés (RLS déjà permissive pour
  // la vendeuse sur sa propre station, comme pour "Autre mouvement") — ne touche ni
  // daily_reports.superette_espece (montant déjà déclaré) ni submissions (pas une nouvelle saisie).
  const [detailVenteDate, setDetailVenteDate] = useState(null)
  const [detailVenteMontant, setDetailVenteMontant] = useState(0)   // montant exact déclaré par le chef de piste ce jour-là — le détail doit y correspondre au franc près
  const [detailVenteValues, setDetailVenteValues] = useState({})
  const [detailVenteSearch, setDetailVenteSearch] = useState('')
  const [detailVenteBusy, setDetailVenteBusy] = useState(false)
  const [detailVenteNouveau, setDetailVenteNouveau] = useState(null)   // null | {nom, prix_achat, prix_vente} — créer un produit absent du catalogue, directement depuis le détail
  const [detailVenteNouveauBusy, setDetailVenteNouveauBusy] = useState(false)
  async function creerProduitDetailVente() {
    const nom = (detailVenteNouveau.nom || '').trim()
    if (!nom) { setErr('Donnez un nom à l\'article.'); return }
    setDetailVenteNouveauBusy(true); setErr('')
    const payload = {
      categorie: 'superette', nom, unite: 'unité',
      prix_achat: numFR(detailVenteNouveau.prix_achat), prix_vente: numFR(detailVenteNouveau.prix_vente),
      station_id: stationId, created_by: session.user.id, ordre: 100,
      statut: peutEditerProduits ? 'valide' : 'en_attente', actif: true,
    }
    let { data, error } = await supabase.from('products').insert(payload).select().single()
    if (error && /duplicate|unique/i.test(error.message)) {
      const ex = await supabase.from('products').select('*').eq('categorie', 'superette').eq('nom', nom).eq('station_id', stationId).maybeSingle()
      data = ex.data
    } else if (error) { setDetailVenteNouveauBusy(false); setErr(error.message); return }
    if (!data) { setDetailVenteNouveauBusy(false); setErr('Article introuvable après création.'); return }
    setProducts(p => [...p.filter(x => x.id !== data.id), data])
    setDetailVenteValues(v => ({ ...v, [data.nom]: v[data.nom] || '1' }))
    setDetailVenteNouveau(null); setDetailVenteNouveauBusy(false); setDetailVenteSearch('')
  }

  // Caisse supérette — demande explicite de l'utilisateur ("je veux que ça agisse comme une
  // véritable caisse") : panier multi-produits avec total en direct + rendu de monnaie, intégré
  // dans Stock (pas un écran séparé). Chaque vente validée crée ses propres mouvements de stock
  // itemisés, avec un ref unique par transaction (jamais "saisie-vendeuse-${date}") pour ne
  // jamais être effacée par le delete-par-ref de Submit.jsx > saveVendeuse() sur la même date.
  const [caisseOpen, setCaisseOpen] = useState(false)
  const [caisseDate, setCaisseDate] = useState(dateMetierSuperette())   // rattrapage : champ libre, borné au mois sélectionné (superetteMois)
  const [caisseSearch, setCaisseSearch] = useState('')
  const [caissePanier, setCaissePanier] = useState([])   // [{nom, prix_vente, prix_achat, qte}]
  const [caisseRecu, setCaisseRecu] = useState('')
  const [caisseBusy, setCaisseBusy] = useState(false)
  function ouvrirCaisse() { setCaisseOpen(true); setAction(null); setInventaireOpen(false); setCaisseDate(dateMetierSuperette()); setCaisseSearch(''); setCaissePanier([]); setCaisseRecu(''); setCaisseNouveau(null); setErr('') }
  function ajouterAuPanier(p) {
    setCaissePanier(panier => {
      const i = panier.findIndex(l => l.nom === p.nom)
      if (i >= 0) return panier.map((l, j) => j === i ? { ...l, qte: l.qte + 1 } : l)
      return [...panier, { id: p.id, nom: p.nom, prix_vente: N(p.prix_vente), prix_vente_gros: N(p.prix_vente_gros), prix_achat: N(p.prix_achat), qte: 1, mode: 'detail' }]
    })
  }
  function majQtePanier(nom, qte) { setCaissePanier(panier => qte > 0 ? panier.map(l => l.nom === nom ? { ...l, qte } : l) : panier.filter(l => l.nom !== nom)) }
  // Vente en gros : bascule manuelle par la vendeuse ligne par ligne (demande explicite — pas
  // de seuil de quantité automatique), uniquement proposée si le produit a un prix de gros.
  function toggleModePanier(nom) { setCaissePanier(panier => panier.map(l => l.nom === nom ? { ...l, mode: l.mode === 'gros' ? 'detail' : 'gros' } : l)) }
  const prixEffectif = (l) => l.mode === 'gros' && l.prix_vente_gros > 0 ? l.prix_vente_gros : l.prix_vente
  const caisseTotal = caissePanier.reduce((s, l) => s + prixEffectif(l) * l.qte, 0)
  const caisseMonnaie = caisseRecu !== '' ? N(caisseRecu) - caisseTotal : null
  const [caisseNouveau, setCaisseNouveau] = useState(null)   // null | {nom, prix_achat, prix_vente} — créer un produit absent du catalogue, directement depuis la caisse
  const [caisseNouveauBusy, setCaisseNouveauBusy] = useState(false)

  // Mois supérette — "rajoute la notion de mois puisqu'il y aura des rattrapages à faire
  // parfois" (demande explicite). Pilote le panneau "Jours à rattraper" et le rappel
  // d'inventaire mensuel, et borne la date de la caisse ci-dessus.
  const [superetteMois, setSuperetteMois] = useState(dateMetierSuperette().slice(0, 7))
  const [superetteMoisData, setSuperetteMoisData] = useState({ declarees: [], joursDetailles: new Set(), inventaireFait: false })
  useEffect(() => {
    if (!stationId || !(catTab === 'superette' || isVendeuse)) return
    const debut = superetteMois + '-01'
    const fin = new Date(Number(superetteMois.slice(0, 4)), Number(superetteMois.slice(5, 7)), 0).toISOString().slice(0, 10)
    Promise.all([
      supabase.from('daily_reports').select('report_date, superette_espece').eq('station_id', stationId).gt('superette_espece', 0).gte('report_date', debut).lte('report_date', fin),
      supabase.from('stock_movements').select('date_mouvement, type, source').eq('station_id', stationId).eq('categorie', 'superette').not('produit', 'is', null).gte('date_mouvement', debut).lte('date_mouvement', fin),
    ]).then(([dr, sm]) => {
      const joursDetailles = new Set((sm.data || []).map(r => r.date_mouvement))
      const inventaireFait = (sm.data || []).some(r => r.type === 'ajustement' && r.source === 'inventaire')
      setSuperetteMoisData({ declarees: dr.data || [], joursDetailles, inventaireFait })
    })
  }, [stationId, catTab, isVendeuse, superetteMois])
  const joursARattraper = useMemo(() =>
    superetteMoisData.declarees.filter(r => !superetteMoisData.joursDetailles.has(r.report_date))
      .sort((a, b) => b.report_date.localeCompare(a.report_date)),   // plus récent au plus ancien
    [superetteMoisData])
  function moisSuivant(delta) {
    const [y, m] = superetteMois.split('-').map(Number)
    const d = new Date(y, m - 1 + delta, 1)
    setSuperetteMois(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
  }
  // Modifier un prix déjà renseigné (pas juste compléter un trou, cf. completer_produit_manquant
  // plus haut) — demande explicite de l'utilisateur, "avec historisation". Si manage_products :
  // écriture directe sur products, déjà historisée automatiquement (trigger
  // trg_log_product_price_history → price_history, visible dans Produits & prix > Historique).
  // Sinon : passe par product_price_requests (même mécanisme que Products.jsx), en attente de
  // validation par le directeur — historisée dès l'approbation (apply_price_request déclenche
  // la même mise à jour products, donc le même trigger).
  const [prixEditId, setPrixEditId] = useState(null)
  const [prixEditForm, setPrixEditForm] = useState({})
  const [prixEditBusy, setPrixEditBusy] = useState(false)
  function ouvrirPrixEdit(p) { setPrixEditId(p.id); setPrixEditForm({ prix_achat: p.prix_achat ?? '', prix_vente: p.prix_vente ?? '' }) }
  async function enregistrerPrixEdit(p) {
    const prix_achat = prixEditForm.prix_achat !== '' ? numFR(prixEditForm.prix_achat) : null
    const prix_vente = prixEditForm.prix_vente !== '' ? numFR(prixEditForm.prix_vente) : null
    setPrixEditBusy(true); setErr('')
    if (peutEditerProduits) {
      // Jamais un update direct par id : p peut être la ligne PARTAGÉE (station_id null), la
      // modifier changerait le prix pour toutes les stations. La RPC clone-sur-écriture la ligne
      // de CETTE station si besoin (migration_v230 — "on peut ne pas avoir les mêmes prix pour
      // les deux stations").
      const { data, error } = await supabase.rpc('definir_infos_produit_station', {
        p_categorie: p.categorie, p_nom: p.nom, p_station_id: stationId,
        p_seuil: null, p_unite: null, p_conditionnement_nom: null, p_conditionnement_qte: null,
        p_prix_achat: prix_achat, p_prix_vente: prix_vente,
      })
      setPrixEditBusy(false)
      if (error) { setErr(error.message); return }
      setProducts(ps => [...ps.filter(x => x.categorie !== data.categorie || x.nom !== data.nom), data])
      flash('Prix mis à jour')
    } else {
      const rows = []
      if (prix_achat != null && prix_achat !== N(p.prix_achat)) rows.push({ product_id: p.id, station_id: stationId, champ: 'prix_achat', prix_actuel: p.prix_achat, prix_demande: prix_achat, demande_par: session.user.id })
      if (prix_vente != null && prix_vente !== N(p.prix_vente)) rows.push({ product_id: p.id, station_id: stationId, champ: 'prix_vente', prix_actuel: p.prix_vente, prix_demande: prix_vente, demande_par: session.user.id })
      if (!rows.length) { setPrixEditBusy(false); setPrixEditId(null); return }
      const { error } = await supabase.from('product_price_requests').insert(rows)
      setPrixEditBusy(false)
      if (error) { setErr(error.message); return }
      flash('Demande de correction envoyée au directeur')
    }
    setPrixEditId(null)
  }
  async function creerProduitCaisse() {
    const nom = (caisseNouveau.nom || '').trim()
    if (!nom) { setErr('Donnez un nom à l\'article.'); return }
    setCaisseNouveauBusy(true); setErr('')
    const payload = {
      categorie: 'superette', nom, unite: 'unité',
      prix_achat: numFR(caisseNouveau.prix_achat), prix_vente: numFR(caisseNouveau.prix_vente),
      station_id: stationId, created_by: session.user.id, ordre: 100,
      statut: peutEditerProduits ? 'valide' : 'en_attente', actif: true,
    }
    let { data, error } = await supabase.from('products').insert(payload).select().single()
    if (error && /duplicate|unique/i.test(error.message)) {
      const ex = await supabase.from('products').select('*').eq('categorie', 'superette').eq('nom', nom).eq('station_id', stationId).maybeSingle()
      data = ex.data
    } else if (error) { setCaisseNouveauBusy(false); setErr(error.message); return }
    if (!data) { setCaisseNouveauBusy(false); setErr('Article introuvable après création.'); return }
    setProducts(p => [...p.filter(x => x.id !== data.id), data])
    ajouterAuPanier(data)
    setCaisseNouveau(null); setCaisseNouveauBusy(false); setCaisseSearch('')
  }
  async function validerCaisse() {
    if (!caissePanier.length) { setErr('Le panier est vide.'); return }
    setCaisseBusy(true); setErr('')
    const ref = `caisse-${caisseDate}-${Date.now()}`
    const rows = caissePanier.map(l => ({
      station_id: stationId, categorie: 'superette', type: 'sortie', source: 'vente',
      produit: l.nom, quantite: l.qte, valeur: l.prix_achat * l.qte,
      note: 'Vente caisse', ref, date_mouvement: caisseDate, created_by: session.user.id,
    }))
    const { error } = await supabase.from('stock_movements').insert(rows)
    if (error) { setCaisseBusy(false); setErr(error.message); return }
    // Compte comme "déjà détaillé" dans la réconciliation CA supérette de Submit.jsx — origine
    // 'caisse' pour ne jamais être effacé par sa propre sauvegarde (migration_v228).
    const ventes = caissePanier.map(l => ({
      station_id: stationId, report_date: caisseDate, product_id: l.id || null, nom: l.nom,
      quantite: l.qte, prix_vente: prixEffectif(l), montant: prixEffectif(l) * l.qte,
      created_by: session.user.id, origine: 'caisse',
    }))
    const { error: err2 } = await supabase.from('superette_sales').insert(ventes)
    setCaisseBusy(false)
    if (err2) { setErr(err2.message); return }
    flash(`Vente enregistrée — ${fcfa(caisseTotal)}`)
    setCaissePanier([]); setCaisseRecu('')
    load()
  }
  function ouvrirDetailVente(date, montant = 0) {
    setDetailVenteDate(date); setDetailVenteMontant(montant); setDetailVenteValues({}); setDetailVenteSearch(''); setDetailVenteNouveau(null); setErr('')
  }
  // Bug signalé deux fois : le panneau s'ouvre en bas de page, jamais amené à l'écran. Un
  // setTimeout à délai fixe pouvait se déclencher avant que React ait fini de monter le
  // panneau (surtout sur mobile/lent) — un effet keyé sur detailVenteDate scroll une fois le
  // DOM effectivement à jour, donc toujours après que le panneau existe réellement.
  const detailVenteRef = useRef(null)
  useEffect(() => {
    if (detailVenteDate) detailVenteRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [detailVenteDate])
  async function enregistrerDetailVente() {
    const lignes = Object.entries(detailVenteValues).filter(([, v]) => v !== '' && N(v) > 0)
    if (!lignes.length) { setErr('Indiquez au moins un produit vendu.'); return }
    const montantSaisi = lignes.reduce((s, [nom, v]) => {
      const pr = products.find(p => p.categorie === 'superette' && p.nom === nom)
      return s + N(v) * N(pr?.prix_vente)
    }, 0)
    if (montantSaisi !== detailVenteMontant) { setErr('Le total détaillé doit correspondre exactement au montant déclaré.'); return }
    setDetailVenteBusy(true); setErr('')
    const rows = lignes.map(([produit, v]) => ({
      station_id: stationId, categorie: 'superette', type: 'sortie', source: 'vente',
      produit, quantite: N(v), note: 'Détail ajouté depuis Mes dernières entrées/sorties',
      date_mouvement: detailVenteDate, created_by: session.user.id,
    }))
    const { error } = await supabase.from('stock_movements').insert(rows)
    if (error) { setDetailVenteBusy(false); setErr(error.message); return }
    // Compte comme "déjà détaillé" dans la réconciliation CA supérette (comme la caisse) —
    // origine 'rattrapage' distincte de 'caisse' pour distinguer plus tard une vraie vente en
    // temps réel d'un rattrapage fait après coup (utile pour un audit).
    const ventes = lignes.map(([produit, v]) => {
      const pr = products.find(p => p.categorie === 'superette' && p.nom === produit)
      return {
        station_id: stationId, report_date: detailVenteDate, product_id: pr?.id || null, nom: produit,
        quantite: N(v), prix_vente: N(pr?.prix_vente), montant: N(v) * N(pr?.prix_vente),
        created_by: session.user.id, origine: 'rattrapage',
      }
    })
    const { error: err2 } = await supabase.from('superette_sales').insert(ventes)
    setDetailVenteBusy(false)
    if (err2) { setErr(err2.message); return }
    flash(`${rows.length} produit(s) détaillé(s)`)
    setDetailVenteDate(null); setDetailVenteValues({})
    load()
  }
  const [metricOuvert, setMetricOuvert] = useState(null)   // null | 'seuil' | 'ecart' | 'vendeuse' — quelle métrique est dépliée
  const [voirCommeVendeuse, setVoirCommeVendeuse] = useState(false)   // admin : bascule pour voir l'écran exact de la vendeuse sur Supérette
  useEffect(() => { setJournalPage(1); setStockPage(1); setStockSearch(''); setMetricOuvert(null); setVoirCommeVendeuse(false) }, [catTab])

  function openAction(action, overrides) { setNm({ ...blank(action), ...overrides }); setAction(action); setCaisseOpen(false); setErr('') }
  function blank(action) {
    // La catégorie se choisit en premier, en haut de page — toute action lancée depuis cette
    // page porte donc sur catTab, plus de second choix redondant dans le formulaire. "J'ai reçu
    // une livraison" n'est de toute façon proposée que si catTab='superette' : gaz et
    // lubrifiant passent toujours par Commandes (réceptionner_commande écrit déjà dans
    // stock_movements à la réception) — une entrée manuelle ici ferait doublon avec une vraie réception.
    const categorie = isVendeuse ? 'superette' : catTab
    const base = { categorie, produit: '', quantite: '', qteCartons: '', qteUnites: '', valeur: '', note: '', date_mouvement: today() }
    if (action === 'sortie') return { ...base, type: 'sortie', source: 'casse' }
    if (action === 'ajustement') return { ...base, type: 'ajustement', source: 'inventaire' }
    if (action === 'correction') return { ...base, type: 'ajustement', source: 'correction_inventaire' }
    return { ...base, type: 'entree', source: 'achat' }
  }

  async function load() {
    if (!stationId) return
    const [sp, sv, mv, so, pr, th, sn] = await Promise.all([
      supabase.from('v_stock_produits').select('*').eq('station_id', stationId),
      supabase.from('v_stock_valeur').select('*').eq('station_id', stationId),
      supabase.from('stock_movements').select('*').eq('station_id', stationId).order('date_mouvement', { ascending: false }).limit(400),
      supabase.from('v_sorties_deduites').select('*').eq('station_id', stationId).order('report_date', { ascending: false }).limit(400),
      orStationOuPartage(supabase.from('products').select('*').eq('actif', true).order('ordre'), stationId),
      supabase.from('v_stock_theorique').select('*').eq('station_id', stationId),
      supabase.from('stock_declarations_snapshot').select('*').eq('station_id', stationId).order('report_date', { ascending: false }).limit(200),
    ])
    setStock(sp.data || []); setValeur(sv.data || []); setMvts(mv.data || []); setSorties(so.data || []); setProducts(resolveProductsForStation(pr.data, stationId))
    setTheorique(th.data || []); setSnapshots(sn.data || [])
  }
  useEffect(() => { load() }, [stationId])
  const flash = (m) => { setMsg(m); setErr(''); setTimeout(() => setMsg(''), 2500) }

  async function addMvt(e) {
    e.preventDefault(); setErr('')
    if (busy) return   // garde anti double-clic/double-soumission (pas de protection côté DB sur cet insert)
    if (action === 'correction' && !nm.note.trim()) { setErr("Motif obligatoire pour une correction d'inventaire."); return }
    const row = { station_id: stationId, categorie: nm.categorie, type: nm.type, source: nm.source || null, note: nm.note || null, date_mouvement: nm.date_mouvement, created_by: session.user.id }
    if (!nm.produit) { setErr('Choisissez un produit.'); return }
    const pr = products.find(p => p.categorie === nm.categorie && p.nom === nm.produit)
    const hasCondit = pr && N(pr.conditionnement_qte) > 0
    row.produit = nm.produit
    if (hasCondit) {
      const cartons = N(nm.qteCartons), unites = N(nm.qteUnites)
      const total = cartons * N(pr.conditionnement_qte) + unites
      if (!total) { setErr('Renseignez une quantité.'); return }
      row.quantite = total
      row.facteur_conversion = N(pr.conditionnement_qte)
      if (cartons && unites) {
        row.unite_saisie = 'mixte'; row.qte_saisie = total
        row.detail_saisie = `${cartons} ${pr.conditionnement_nom || 'carton'}${cartons > 1 ? 's' : ''} + ${unites} ${pr.unite || 'unité'}${unites > 1 ? 's' : ''}`
      } else if (cartons) { row.unite_saisie = pr.conditionnement_nom || 'carton'; row.qte_saisie = cartons }
      else { row.unite_saisie = pr.unite || 'unite'; row.qte_saisie = unites }
    } else {
      if (!nm.quantite) { setErr('Renseignez une quantité.'); return }
      row.quantite = numFR(nm.quantite)
      row.unite_saisie = pr?.unite || 'unite'; row.qte_saisie = row.quantite
    }
    // Supérette : suivie en valeur en plus de la quantité (valorisation existante, v_stock_valeur) —
    // le montant se déduit du prix catalogue plutôt que d'être tapé à la main.
    if (nm.categorie === 'superette') row.valeur = row.quantite * N(pr?.prix_achat)
    setBusy(true)
    const { error } = await supabase.from('stock_movements').insert(row)
    setBusy(false)
    if (error) setErr(error.message)
    else {
      setAction(null)
      flash({ entree: 'Livraison enregistrée', sortie: 'Mouvement enregistré', ajustement: 'Inventaire corrigé', correction: "Correction d'inventaire enregistrée" }[action] || 'Mouvement enregistré')
      load()
    }
  }
  async function delMvt(id) { await supabase.from('stock_movements').delete().eq('id', id); load() }

  function theoriqueDe(cat, produit) { return N((theorique.find(t => t.categorie === cat && t.produit === produit) || {}).stock_theorique) }
  function startInventaire() {
    setInventaireCat(isVendeuse ? 'superette' : catTab)
    setInventaireSearch(''); setInventaireValues({}); setInventaireNouveau(null); setCompleterDrafts({}); setCaisseOpen(false); setErr(''); setInventaireOpen(true)
    setInventaireSansPrixSeuls(false)
  }
  // Demande explicite : repérer "en un clin d'œil" les produits sans prix d'achat — filtre
  // rapide + compteur, plutôt que de devoir les retrouver un par un dans la grille.
  const [inventaireSansPrixSeuls, setInventaireSansPrixSeuls] = useState(false)
  async function enregistrerInventaire() {
    const entries = Object.entries(inventaireValues).filter(([, v]) => v !== '' && v != null)
    if (!entries.length) { setErr('Comptez au moins un article avant d\'enregistrer.'); return }
    setInventaireBusy(true); setErr('')
    const rows = entries.map(([produit, v]) => {
      const pr = products.find(p => p.categorie === inventaireCat && p.nom === produit)
      const compte = N(v)
      const ecart = compte - theoriqueDe(inventaireCat, produit)
      const row = {
        station_id: stationId, categorie: inventaireCat, produit, type: 'ajustement', source: 'inventaire',
        quantite: ecart, unite_saisie: pr?.unite || 'unite', qte_saisie: compte,
        note: `Inventaire du ${frDate(today())}`, date_mouvement: today(), created_by: session.user.id,
      }
      if (inventaireCat === 'superette') row.valeur = ecart * N(pr?.prix_achat)
      return row
    })
    const { error } = await supabase.from('stock_movements').insert(rows)
    setInventaireBusy(false)
    if (error) { setErr(error.message); return }
    flash(`Inventaire enregistré — ${rows.length} article(s) ajusté(s)`)
    setInventaireOpen(false); setInventaireValues({})
    load()
  }

  function ouvrirCreationProduit(nomPropose) {
    setInventaireNouveau({
      nom: nomPropose || '', unite: 'unité', prix_achat: '', prix_vente: '', seuil: '',
      conditionnement_nom: '', conditionnement_qte: '', prix_achat_gros: '', compte: '',
    })
  }

  const infosManquantes = (p) => p.prix_achat == null || p.prix_vente == null || !N(p.seuil)
  // Brouillon par produit (plutôt qu'un seul "produit en cours") : la grille de l'inventaire
  // supérette affiche directement un champ éditable par info manquante, comme Produits & prix,
  // plusieurs lignes à la fois plutôt qu'une bascule "Compléter" une par une.
  function draftDe(p) {
    return completerDrafts[p.id] || { seuil: '', unite: '', prix_achat: '', prix_vente: '', conditionnement_nom: '', conditionnement_qte: '' }
  }
  function setDraftChamp(p, champ, val) { setCompleterDrafts(d => ({ ...d, [p.id]: { ...draftDe(p), [champ]: val } })) }
  async function enregistrerCompletion(p) {
    const f = draftDe(p)
    setCompleterBusyId(p.id); setErr('')
    // Station-aware (migration_v230) : comble les trous sur LA LIGNE DE CETTE STATION (clonée de
    // la partagée si besoin), jamais sur la ligne partagée qui servirait sinon de référence aux
    // autres stations.
    const { data, error } = await supabase.rpc('completer_produit_manquant_station', {
      p_categorie: p.categorie, p_nom: p.nom, p_station_id: stationId,
      p_seuil: f.seuil !== '' ? numFR(f.seuil) : null,
      p_unite: f.unite || null,
      p_conditionnement_nom: f.conditionnement_nom || null,
      p_conditionnement_qte: f.conditionnement_qte !== '' ? numFR(f.conditionnement_qte) : null,
      p_prix_achat: f.prix_achat !== '' ? numFR(f.prix_achat) : null,
      p_prix_vente: f.prix_vente !== '' ? numFR(f.prix_vente) : null,
    })
    setCompleterBusyId(null)
    if (error) { setErr(error.message); return }
    setProducts(ps => [...ps.filter(x => x.categorie !== data.categorie || x.nom !== data.nom), data])
    setCompleterDrafts(d => { const n = { ...d }; delete n[p.id]; return n })
    flash('Infos produit complétées')
  }
  async function creerProduitInventaire() {
    const nf = inventaireNouveau
    const nom = (nf.nom || '').trim()
    if (!nom) { setErr('Donnez un nom à l\'article.'); return }
    setInventaireCreateBusy(true); setErr('')
    const payload = {
      categorie: inventaireCat, nom, unite: nf.unite || 'unité',
      prix_achat: numFR(nf.prix_achat), prix_vente: numFR(nf.prix_vente), seuil: numFR(nf.seuil) ?? 0,
      conditionnement_nom: nf.conditionnement_nom || null, conditionnement_qte: numFR(nf.conditionnement_qte),
      prix_achat_gros: numFR(nf.prix_achat_gros),
      station_id: stationId, created_by: session.user.id, ordre: 100,
      statut: peutEditerProduits ? 'valide' : 'en_attente', actif: true,
    }
    let { data, error } = await supabase.from('products').insert(payload).select().single()
    if (error && /duplicate|unique/i.test(error.message)) {
      const ex = await supabase.from('products').select('*').eq('categorie', inventaireCat).eq('nom', nom).eq('station_id', stationId).maybeSingle()
      data = ex.data
    } else if (error) { setInventaireCreateBusy(false); setErr(error.message); return }
    if (!data) { setInventaireCreateBusy(false); setErr('Article introuvable après création.'); return }
    const vientDetreCree = !error
    if (vientDetreCree && !peutEditerProduits) {
      const catLabel = (cats.find(([v]) => v === inventaireCat) || [])[1] || inventaireCat
      await supabase.from('notifications').insert({
        station_id: stationId, type: 'produit_propose',
        message: `${session.user.email} a créé l'article « ${nom} » (${catLabel}) pendant un inventaire — à valider dans Produits & prix.`,
      })
    }
    setProducts(p => [...p, data])
    if (nf.compte !== '') setInventaireValues(v => ({ ...v, [nom]: nf.compte }))
    flash(peutEditerProduits ? 'Article créé' : 'Article créé — en attente de validation par la hiérarchie')
    setInventaireNouveau(null); setInventaireCreateBusy(false)
  }

  const stockByCat = useMemo(() => { const o = {}; stock.forEach(s => { (o[s.categorie] = o[s.categorie] || []).push(s) }); return o }, [stock])
  // Catégories limitées aux activités de l'offre de la station.
  const cats = (isVendeuse ? [['superette', 'Supérette']] : CATS).filter(([k]) => activite(k))
  const catLabelOf = (v) => (cats.find(([k]) => k === v) || [])[1] || ''
  // Écran exact de la vendeuse — soit elle l'est vraiment, soit un admin a activé la bascule
  // "Voir comme la vendeuse" sur Supérette (demande explicite). Remplace isVendeuse dans tout
  // le rendu ci-dessous (jamais dans blank()/permissions, qui restent liés au vrai rôle).
  const vueVendeuse = isVendeuse || (isAdmin && catTab === 'superette' && voirCommeVendeuse)
  const premiereCat = cats[0]?.[0]
  useEffect(() => { if (premiereCat && !cats.some(([k]) => k === catTab)) setCatTab(premiereCat) }, [premiereCat, catTab])

  // Stock consolidé : total par produit sur toutes les stations (station_id gardé pour le détail).
  const stockConsolideParProduit = useMemo(() => {
    const byProduit = {}
    for (const s of stockConsolide) {
      if (s.categorie !== catTab) continue
      const r = byProduit[s.produit] || { produit: s.produit, stock: 0, parStation: [] }
      r.stock += N(s.stock); r.parStation.push({ station: stations.find(st => st.id === s.station_id)?.nom || s.station_id, stock: N(s.stock) })
      byProduit[s.produit] = r
    }
    return Object.values(byProduit).sort((a, b) => a.produit.localeCompare(b.produit))
  }, [stockConsolide, catTab, stations])
  const valeurConsolideParCat = useMemo(() => {
    const o = {}
    for (const v of valeurConsolide) o[v.categorie] = (o[v.categorie] || 0) + N(v.valeur)
    return o
  }, [valeurConsolide])

  // Produits sous seuil — alerte désormais remontée dans Alertes (STOCK_BAS_GAZ/LUBRIFIANT/
  // SUPERETTE), gardé ici seulement pour le Kpi "Produits sous seuil" de la catégorie active.
  const lowStockItems = useMemo(() => stock
    .map(s => ({ ...s, pr: products.find(p => p.categorie === s.categorie && p.nom === s.produit) }))
    .filter(s => s.pr && N(s.stock) < N(s.pr.seuil)), [stock, products])
  const lowStockItemsCat = useMemo(() => lowStockItems.filter(s => s.categorie === catTab), [lowStockItems, catTab])

  // Tendance = dernier écart (jour − veille) connu par produit, tiré de v_sorties_deduites
  // (déjà trié report_date desc) : le premier match par produit est donc le plus récent.
  const latestTrendByProduct = useMemo(() => {
    const o = {}
    for (const s of sorties) {
      const key = s.categorie + '|' + s.produit
      if (!(key in o)) o[key] = N(s.stock_jour) - N(s.stock_veille)
    }
    return o
  }, [sorties])

  // Théorique vs déclaré (points 7-9 du cahier des charges lubrifiant) : le stock déclaré
  // reste la référence affichée ailleurs (Stock restant) — ce panneau compare en plus au
  // stock reconstruit depuis les mouvements, pour faire apparaître un écart à justifier.
  const ecartRows = useMemo(() => theorique
    .filter(t => t.categorie === 'lubrifiant')
    .map(t => ({ ...t, ecart: N(t.stock_declare) - N(t.stock_theorique) })), [theorique])
  const ecartsAJustifierCat = useMemo(() => ecartRows.filter(r => Math.abs(r.ecart) >= 0.5), [ecartRows])

  // Mouvements + saisie vendeuse du jour de la catégorie active — levés ici (plutôt que dans le
  // panneau de détail plus bas) pour alimenter la métrique cliquable "Saisie vendeuse du jour".
  const mvtsCat = useMemo(() => mvts.filter(m => m.categorie === catTab), [mvts, catTab])
  const saisieJourCat = useMemo(() => {
    if (catTab !== 'superette') return []
    const ref = `saisie-vendeuse-${today()}`
    return mvtsCat.filter(m => m.ref === ref)
  }, [mvtsCat, catTab])

  const REGUL_SOURCES = ['casse', 'perte', 'consommation_interne', 'retour_fournisseur', 'retour_client', 'vente', 'correction_inventaire']
  const histRows = useMemo(() => snapshots
    .filter(s => s.categorie === 'lubrifiant')
    .map(s => {
      const regularisations = mvts.filter(m => m.categorie === s.categorie && m.produit === s.produit && m.date_mouvement === s.report_date && REGUL_SOURCES.includes(m.source)).length
      const cur = theorique.find(t => t.categorie === s.categorie && t.produit === s.produit)
      const isLatest = cur && cur.date_declare === s.report_date
      return { ...s, id: s.id, regularisations, ecartFinal: isLatest ? N(cur.stock_declare) - N(cur.stock_theorique) : null }
    }), [snapshots, mvts, theorique])

  const ecartColumns = [
    { key: 'produit', header: 'Produit' },
    { key: 'stock_declare', header: 'Déclaré', numeric: true, align: 'right', render: t => N(t.stock_declare) },
    { key: 'stock_theorique', header: 'Théorique', numeric: true, align: 'right', muted: true, render: t => N(t.stock_theorique) },
    { key: 'ecart', header: 'Écart', numeric: true, align: 'right', render: t => (
      <span style={{ fontWeight: 600, color: Math.abs(t.ecart) < 0.5 ? 'var(--state-ok)' : 'var(--state-alarm)' }}>{t.ecart > 0 ? '+' : ''}{t.ecart}</span>
    ) },
    { key: 'actions', header: '', align: 'right', render: t => Math.abs(t.ecart) >= 0.5 && !isVendeuse ? (
      <Button size="sm" tone="alarm" onClick={() => openAction('sortie', { categorie: 'lubrifiant', produit: t.produit })}>Expliquer l'écart</Button>
    ) : null },
  ]


  const journalColumns = [
    { key: 'date_mouvement', header: 'Date', render: m => frDate(m.date_mouvement) },
    { key: 'produit', header: 'Produit', render: m => m.produit || '—' },
    { key: 'type', header: 'Type', render: m => <Badge tone={STOCK_MOVEMENT_TONES[m.type] || 'idle'}>{m.type}</Badge> },
    { key: 'source', header: 'Source', render: m => m.source ? <Badge tone={STOCK_SOURCE_TONES[m.source]?.tone || 'idle'}>{STOCK_SOURCE_TONES[m.source]?.label || m.source}</Badge> : '—' },
    { key: 'valeur', header: 'Qté / Valeur', numeric: true, align: 'right', render: m => m.valeur != null ? fcfa(m.valeur) : N(m.quantite) },
    { key: 'actions', header: '', align: 'right', render: m => <Button size="sm" tone="danger" onClick={() => delMvt(m.id)}>✕</Button> },
  ]

  const recentColumns = [
    { key: 'date_mouvement', header: 'Date', render: m => frDate(m.date_mouvement) },
    { key: 'produit', header: 'Produit', render: m => m.produit || m.categorie },
    { key: 'type', header: 'Type', render: m => <Badge tone={STOCK_MOVEMENT_TONES[m.type] || 'idle'}>{STOCK_SOURCE_TONES[m.source]?.label || MOVEMENT_LABEL[m.type] || m.type}</Badge> },
    { key: 'valeur', header: 'Qté / Montant', numeric: true, align: 'right', render: m => m.valeur != null ? fcfa(m.valeur) : N(m.quantite) },
  ]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-6)' }}>
      {msg && <AlertBanner tone="ok" title="Succès">{msg}</AlertBanner>}
      {err && <AlertBanner tone="alarm" title="Erreur">{err}</AlertBanner>}

      {/* ===== CATÉGORIE — premier choix de la page, pilote tout le reste (actions, métriques,
          stock/historique) : plus de sélecteur de catégorie dispersé ailleurs sur la page.
          Stock bas et écart lubrifiant à justifier remontent désormais dans Alertes (demande
          explicite de l'utilisateur) plutôt que dans un panneau local ici. ===== */}
      {!vueVendeuse && cats.length > 1 && (
        <Tabs items={cats.map(([value, label]) => ({ value, label }))} value={catTab} onChange={setCatTab} />
      )}

      {isAdmin && catTab === 'superette' && voirCommeVendeuse && (
        <AlertBanner tone="info" title="Vous voyez l'écran tel que la vendeuse le voit"
          action={<Button size="sm" onClick={() => setVoirCommeVendeuse(false)}>Revenir à ma vue</Button>}>
          Actions et tableau identiques aux siens — ce que vous enregistrez ici reste associé à votre compte.
        </AlertBanner>
      )}

      {/* ===== MOIS SUPÉRETTE — sélecteur de mois, rappel d'inventaire, jours à rattraper
          (demande explicite : "rajoute la notion de mois puisqu'il y aura des rattrapages à
          faire parfois"). Visible à la fois pour la vendeuse et pour l'admin sur l'onglet
          Supérette. ===== */}
      {(catTab === 'superette' || isVendeuse) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)' }}>
            <Button size="sm" onClick={() => moisSuivant(-1)}>‹</Button>
            <span style={{ font: 'var(--fw-semibold) 15px/1.2 var(--font-ui)', color: 'var(--text-primary)', minWidth: 140, textAlign: 'center' }}>
              {new Date(Number(superetteMois.slice(0, 4)), Number(superetteMois.slice(5, 7)) - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
            </span>
            <Button size="sm" disabled={superetteMois >= dateMetierSuperette().slice(0, 7)} onClick={() => moisSuivant(1)}>›</Button>
          </div>

          {!superetteMoisData.inventaireFait && (
            <AlertBanner tone="info" title="Inventaire du mois pas encore fait"
              action={<Button size="sm" onClick={startInventaire}>Faire l'inventaire</Button>}>
              Pas bloquant pour la caisse, mais à faire au moins une fois ce mois-ci pour garder un stock fiable.
            </AlertBanner>
          )}

          {joursARattraper.length > 0 && (
            <Panel title={`Jours à rattraper — ${joursARattraper.length}`} status="alarm">
              <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
                Le chef de piste a déclaré un montant ces jours-là sans qu'aucun produit n'ait été détaillé (ni caisse, ni saisie). Cliquez pour indiquer ce qui a été vendu.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                {joursARattraper.map(r => (
                  <div key={r.report_date} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'var(--sp-3)', border: '1px solid var(--border-hairline)', borderRadius: 'var(--radius-1)' }}>
                    <span>{frDate(r.report_date)} — <b>{fcfa(r.superette_espece)}</b> déclarés</span>
                    <Button size="sm" tone="dark" onClick={() => ouvrirDetailVente(r.report_date, N(r.superette_espece))}>Détailler</Button>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </div>
      )}

      {/* ===== MÉTRIQUES — d'abord l'état de la catégorie, avant même les actions (demande
          explicite de l'utilisateur). Certaines se déplient au clic pour montrer le détail,
          plutôt que d'imposer le tableau en permanence. ===== */}
      {!vueVendeuse && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 'var(--sp-4)' }}>
            {lowStockItemsCat.length > 0 ? (
              <KpiClicable label="Produits sous seuil" value={lowStockItemsCat.length} status="alarm" icon="chevron-down"
                ouvert={metricOuvert === 'seuil'} onToggle={() => setMetricOuvert(m => m === 'seuil' ? null : 'seuil')} />
            ) : (
              <Kpi label="Produits sous seuil" value={0} status="ok" />
            )}
            {isAdmin && <Kpi label={`Valeur stock ${catLabelOf(catTab)}`} value={fcfa(valeur.find(v => v.categorie === catTab)?.valeur || 0)} />}
            {catTab === 'lubrifiant' && ecartRows.length > 0 && (
              <KpiClicable label="Écart théorique/déclaré" value={ecartsAJustifierCat.length} status={ecartsAJustifierCat.length > 0 ? 'alarm' : 'ok'} icon="chevron-down"
                ouvert={metricOuvert === 'ecart'} onToggle={() => setMetricOuvert(m => m === 'ecart' ? null : 'ecart')} />
            )}
            {catTab === 'superette' && isAdmin && (
              <KpiClicable label="Saisie vendeuse du jour" value={saisieJourCat.length} icon="chevron-down"
                ouvert={metricOuvert === 'vendeuse'} onToggle={() => setMetricOuvert(m => m === 'vendeuse' ? null : 'vendeuse')} />
            )}
          </div>

          {metricOuvert === 'seuil' && (
            <Panel title="Produits sous seuil" status="alarm">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                {lowStockItemsCat.map(s => (
                  <div key={s.produit} style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--sp-3)' }}>
                    <span>{s.produit}</span>
                    <b style={{ color: 'var(--state-alarm)' }}>{N(s.stock)} / {N(s.pr.seuil)}</b>
                  </div>
                ))}
              </div>
            </Panel>
          )}
          {metricOuvert === 'ecart' && (
            <Panel title="Théorique vs déclaré">
              <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
                Théorique = dernier stock déclaré + mouvements enregistrés depuis. Si l'écart n'est pas nul, cherche la cause (casse, perte…) avant de recourir à une correction d'inventaire.
              </p>
              <DataTable columns={ecartColumns} rows={ecartRows.map((r, i) => ({ ...r, id: i }))} />
            </Panel>
          )}
          {metricOuvert === 'vendeuse' && (
            <Panel title="Saisie vendeuse du jour">
              {saisieJourCat.length ? (<>
                <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', marginBottom: 'var(--sp-3)' }}>
                  <Tag>{saisieJourCat.filter(m => m.source === 'vente').length} vendu(s)</Tag>
                  <Tag>{saisieJourCat.filter(m => m.source === 'achat').length} reçu(s)</Tag>
                  <Tag>{saisieJourCat.filter(m => m.source === 'perte').length} périmé(s)</Tag>
                </div>
                <DataTable columns={journalColumns} rows={saisieJourCat} />
              </>) : <PanelEmpty icon="calendar-days" label="Rien saisi par la vendeuse aujourd'hui pour l'instant." />}
            </Panel>
          )}
        </div>
      )}

      {/* ===== ACTIONS GUIDÉES — tout le monde, en premier ===== */}
      <Panel title={vueVendeuse ? 'Supérette' : `Que voulez-vous faire ? — ${catLabelOf(catTab)}`}
        actions={isAdmin && catTab === 'superette' && !voirCommeVendeuse && (
          <Button size="sm" onClick={() => setVoirCommeVendeuse(true)}>Voir comme la vendeuse</Button>
        )}>
        {!action && !inventaireOpen && !caisseOpen ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 'var(--sp-4)' }}>
            {/* Caisse en premier pour la supérette : c'est l'action la plus fréquente (chaque
                vente), demande explicite de l'utilisateur. */}
            {(isVendeuse || catTab === 'superette') && <ActionTile icon="shopping-cart" title="Caisse" desc="Vendre un ou plusieurs produits — total et monnaie calculés automatiquement" onClick={ouvrirCaisse} />}
            {/* Supérette seulement — gaz/lubrifiant passent toujours par Commandes (précisé par
                l'utilisateur), jamais par une livraison déclarée ici. */}
            {(isVendeuse || catTab === 'superette') && <ActionTile icon="download" title="J'ai reçu une livraison" desc="Réapprovisionnement supérette — gaz/lubrifiant se gèrent dans Commandes" onClick={() => openAction('entree')} />}
            <ActionTile icon="rotate-ccw" title="Autre mouvement" desc="Casse, perte, consommation interne, retour…" onClick={() => openAction('sortie')} />
            <ActionTile icon="wrench" title="Corriger après inventaire" desc="Ajuster si le compte réel diffère, article par article" onClick={() => openAction('ajustement')} />
            <ActionTile icon="clipboard-check" title="Faire un inventaire complet" desc="Saisir le comptage de plusieurs articles en une fois" onClick={startInventaire} />
            {isAdmin && <ActionTile icon="shield-alert" title="Correction d'inventaire" desc="Dernier recours — écart inexpliqué, motif obligatoire" onClick={() => openAction('correction')} />}
          </div>
        ) : caisseOpen ? (() => {
          const supProducts = products.filter(p => p.categorie === 'superette' && (!caisseSearch || p.nom.toLowerCase().includes(caisseSearch.toLowerCase())))
          const estRattrapage = caisseDate !== dateMetierSuperette()
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
                <Field label="Date de la vente" style={{ maxWidth: 180 }}>
                  <Input type="date" value={caisseDate} max={dateMetierSuperette()} onChange={e => setCaisseDate(e.target.value)} />
                </Field>
                {estRattrapage && <Badge tone="warn">Rattrapage — pas la journée en cours</Badge>}
              </div>
              <div style={{ display: 'flex', gap: 'var(--sp-5)', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <div style={{ flex: '2 1 320px', minWidth: 0 }}>
                  <Input size="sm" value={caisseSearch} onChange={e => setCaisseSearch(e.target.value)} placeholder="Rechercher un produit…" style={{ marginBottom: 'var(--sp-3)' }} />
                  {caisseNouveau ? (
                    <div style={{ padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', border: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
                      <AlertBanner tone={peutEditerProduits ? 'ok' : 'warn'} title="Nouvel article">
                        {peutEditerProduits ? 'Disponible immédiatement au catalogue.' : "Partira en attente de validation par le directeur, mais ajouté au panier tout de suite."}
                      </AlertBanner>
                      <Field label="Nom"><Input value={caisseNouveau.nom} onChange={e => setCaisseNouveau(n => ({ ...n, nom: e.target.value }))} /></Field>
                      <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
                        <Field label="Prix d'achat" style={{ flex: 1 }}><Input type="text" inputMode="decimal" numeric value={caisseNouveau.prix_achat} onChange={e => setCaisseNouveau(n => ({ ...n, prix_achat: e.target.value }))} /></Field>
                        <Field label="Prix de vente" style={{ flex: 1 }}><Input type="text" inputMode="decimal" numeric value={caisseNouveau.prix_vente} onChange={e => setCaisseNouveau(n => ({ ...n, prix_vente: e.target.value }))} /></Field>
                      </div>
                      <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
                        <Button tone="primary" size="sm" disabled={caisseNouveauBusy} onClick={creerProduitCaisse}>{caisseNouveauBusy ? 'Création…' : 'Créer et ajouter au panier'}</Button>
                        <Button size="sm" onClick={() => setCaisseNouveau(null)}>Annuler</Button>
                      </div>
                    </div>
                  ) : (<>
                    <div style={{ maxHeight: 420, overflowY: 'auto', border: '1px solid var(--border-hairline)', borderRadius: 'var(--radius-1)' }}>
                      {supProducts.length ? supProducts.map(p => {
                        const enEdition = prixEditId === p.id
                        return (
                          <div key={p.nom} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-2)', padding: 'var(--sp-3) var(--sp-4)' }}>
                              <div onClick={() => ajouterAuPanier(p)} style={{ flex: '1 1 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--sp-3)', cursor: 'pointer' }}>
                                <span style={{ font: '400 14px/1.3 var(--font-ui)', color: 'var(--text-body)' }}>{p.nom}</span>
                                <span style={{ font: '600 14px/1.3 var(--font-ui)', color: 'var(--text-muted)' }}>{p.prix_vente != null ? fcfa(p.prix_vente) : '—'}</span>
                              </div>
                              <Button size="sm" onClick={e => { e.stopPropagation(); enEdition ? setPrixEditId(null) : ouvrirPrixEdit(p) }}>{enEdition ? 'Fermer' : 'Modifier le prix'}</Button>
                            </div>
                            {enEdition && (
                              <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'end', padding: 'var(--sp-3) var(--sp-4)', background: 'var(--surface-raised)' }}>
                                <Field label="Prix d'achat" style={{ flex: '1 1 130px' }}><Input type="text" inputMode="decimal" numeric value={prixEditForm.prix_achat} onChange={e => setPrixEditForm(f => ({ ...f, prix_achat: e.target.value }))} /></Field>
                                <Field label="Prix de vente" style={{ flex: '1 1 130px' }}><Input type="text" inputMode="decimal" numeric value={prixEditForm.prix_vente} onChange={e => setPrixEditForm(f => ({ ...f, prix_vente: e.target.value }))} /></Field>
                                <Button tone="primary" size="sm" disabled={prixEditBusy} onClick={() => enregistrerPrixEdit(p)}>{prixEditBusy ? 'Enregistrement…' : (peutEditerProduits ? 'Enregistrer' : 'Envoyer au directeur')}</Button>
                              </div>
                            )}
                          </div>
                        )
                      }) : <PanelEmpty icon="search" label="Aucun produit ne correspond" />}
                    </div>
                    <Button size="sm" style={{ marginTop: 'var(--sp-3)' }} onClick={() => setCaisseNouveau({ nom: caisseSearch.trim(), prix_achat: '', prix_vente: '' })}>+ Produit absent de la liste</Button>
                  </>)}
                </div>
                <div style={{ flex: '1 1 260px', minWidth: 260, display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)' }}>
                  <div style={{ font: 'var(--fw-semibold) 14px/1.3 var(--font-ui)', color: 'var(--text-primary)' }}>Panier</div>
                  {caissePanier.length ? caissePanier.map(l => (
                    <div key={l.nom} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-1)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-2)' }}>
                        <span style={{ flex: '1 1 auto', font: '400 14px/1.3 var(--font-ui)', color: 'var(--text-body)' }}>{l.nom}</span>
                        <Input size="sm" type="text" inputMode="numeric" numeric value={String(l.qte)} onChange={e => majQtePanier(l.nom, N(e.target.value))} style={{ width: 56 }} />
                        <span style={{ font: '600 13px/1.3 var(--font-ui)', color: 'var(--text-muted)', minWidth: 70, textAlign: 'right' }}>{fcfa(prixEffectif(l) * l.qte)}</span>
                        <Button size="sm" tone="danger" onClick={() => majQtePanier(l.nom, 0)}>✕</Button>
                      </div>
                      {l.prix_vente_gros > 0 && (
                        <Button size="sm" tone={l.mode === 'gros' ? 'dark' : 'neutral'} onClick={() => toggleModePanier(l.nom)} style={{ alignSelf: 'flex-start' }}>
                          {l.mode === 'gros' ? `Gros (${fcfa(l.prix_vente_gros)})` : `Détail (${fcfa(l.prix_vente)}) — passer en gros`}
                        </Button>
                      )}
                    </div>
                  )) : <p style={{ font: '400 13px/1.3 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>Cliquez sur un produit à gauche pour l'ajouter.</p>}
                  <div style={{ borderTop: '1px solid var(--border-default)', paddingTop: 'var(--sp-3)', display: 'flex', justifyContent: 'space-between', font: 'var(--fw-bold) 18px/1.2 var(--font-display)', color: 'var(--text-primary)' }}>
                    <span>Total</span><span>{fcfa(caisseTotal)}</span>
                  </div>
                  <Field label="Montant reçu du client">
                    <Input type="text" inputMode="decimal" numeric value={caisseRecu} onChange={e => setCaisseRecu(e.target.value)} />
                  </Field>
                  {caisseMonnaie != null && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', font: 'var(--fw-semibold) 15px/1.2 var(--font-ui)', color: caisseMonnaie < 0 ? 'var(--state-alarm)' : 'var(--text-primary)' }}>
                      <span>{caisseMonnaie < 0 ? 'Manque' : 'Monnaie à rendre'}</span><span>{fcfa(Math.abs(caisseMonnaie))}</span>
                    </div>
                  )}
                  <Button tone="primary" disabled={caisseBusy || !caissePanier.length} onClick={validerCaisse}>{caisseBusy ? 'Enregistrement…' : `Valider la vente (${fcfa(caisseTotal)})`}</Button>
                  <Button onClick={() => setCaisseOpen(false)}>Annuler</Button>
                </div>
              </div>
            </div>
          )
        })() : inventaireOpen ? (() => {
          const catProducts = products.filter(p => p.categorie === inventaireCat)
          const nbSansPrixAchat = catProducts.filter(p => p.prix_achat == null).length
          const filtered = catProducts
            .filter(p => !inventaireSearch.trim() || p.nom.toLowerCase().includes(inventaireSearch.trim().toLowerCase()))
            .filter(p => !inventaireSansPrixSeuls || p.prix_achat == null)
          const nbSaisis = Object.values(inventaireValues).filter(v => v !== '' && v != null).length
          const avecConditionnement = inventaireCat === 'superette' || inventaireCat === 'lubrifiant'
          if (inventaireNouveau) {
            const nf = inventaireNouveau
            const setNf = (patch) => setInventaireNouveau(n => ({ ...n, ...patch }))
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
                <AlertBanner tone={peutEditerProduits ? 'ok' : 'warn'} title="Nouvel article">
                  {peutEditerProduits
                    ? 'Cet article sera disponible immédiatement au catalogue.'
                    : "Cet article partira en attente de validation — le directeur sera notifié et devra le valider (Produits & prix > Produits à valider) avant qu'il soit utilisable ailleurs dans l'app."}
                </AlertBanner>
                <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
                  <Field label="Nom" style={{ flex: '2 1 220px' }}><Input value={nf.nom} onChange={e => setNf({ nom: e.target.value })} /></Field>
                  <Field label="Unité" style={{ flex: '1 1 140px' }}>
                    <Select value={nf.unite} onChange={e => setNf({ unite: e.target.value })} options={['unité', 'bouteille', 'bidon', 'carton', 'fût', 'litre'].map(u => ({ value: u, label: u }))} style={{ width: '100%' }} />
                  </Field>
                  <Field label="Seuil d'alerte" style={{ flex: '1 1 120px' }}><Input type="text" inputMode="decimal" numeric value={nf.seuil} onChange={e => setNf({ seuil: e.target.value })} /></Field>
                </div>
                <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
                  <Field label="Prix d'achat (unité)" style={{ flex: '1 1 160px' }}><Input type="text" inputMode="decimal" numeric value={nf.prix_achat} onChange={e => setNf({ prix_achat: e.target.value })} /></Field>
                  <Field label="Prix de vente" style={{ flex: '1 1 160px' }}><Input type="text" inputMode="decimal" numeric value={nf.prix_vente} onChange={e => setNf({ prix_vente: e.target.value })} /></Field>
                  <Field label="Quantité comptée maintenant" style={{ flex: '1 1 180px' }}><Input type="text" inputMode="decimal" numeric value={nf.compte} onChange={e => setNf({ compte: e.target.value })} placeholder="facultatif" /></Field>
                </div>
                {avecConditionnement && (
                  <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap' }}>
                    <Field label="Conditionnement" style={{ flex: '1 1 160px' }}><Input value={nf.conditionnement_nom} onChange={e => setNf({ conditionnement_nom: e.target.value })} placeholder="ex : carton" /></Field>
                    <Field label="Qté par conditionnement" style={{ flex: '1 1 160px' }}><Input type="text" inputMode="decimal" numeric value={nf.conditionnement_qte} onChange={e => setNf({ conditionnement_qte: e.target.value })} placeholder="ex : 12" /></Field>
                    <Field label="Prix du gros" style={{ flex: '1 1 160px' }}><Input type="text" inputMode="decimal" numeric value={nf.prix_achat_gros} onChange={e => setNf({ prix_achat_gros: e.target.value })} /></Field>
                  </div>
                )}
                <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
                  <Button tone="primary" disabled={inventaireCreateBusy} onClick={creerProduitInventaire}>{inventaireCreateBusy ? 'Création…' : 'Créer l\'article'}</Button>
                  <Button onClick={() => setInventaireNouveau(null)}>Annuler</Button>
                </div>
              </div>
            )
          }
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
              <AlertBanner tone="info" title="Inventaire complet">
                Comptez ce que vous voulez, dans l'ordre que vous voulez — seuls les articles avec une quantité saisie seront enregistrés. L'écart avec le stock théorique est calculé et ajouté automatiquement pour chacun. Article absent de la liste ? Créez-le directement.
              </AlertBanner>
              <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'end' }}>
                {!vueVendeuse && <Tag>{catLabelOf(inventaireCat)}</Tag>}
                <Field label="Rechercher un article" style={{ flex: '2 1 220px' }}>
                  <Input value={inventaireSearch} onChange={e => setInventaireSearch(e.target.value)} placeholder="ex : savon, huile…" />
                </Field>
                <Tag>{nbSaisis} / {catProducts.length} saisis</Tag>
                {inventaireCat === 'superette' && nbSansPrixAchat > 0 && (
                  <Button size="sm" tone={inventaireSansPrixSeuls ? 'dark' : 'danger'} onClick={() => setInventaireSansPrixSeuls(s => !s)}>
                    {inventaireSansPrixSeuls ? 'Voir tout' : `${nbSansPrixAchat} sans prix d'achat`}
                  </Button>
                )}
                <Button size="sm" onClick={() => ouvrirCreationProduit(inventaireSearch.trim())}>+ Créer un article</Button>
              </div>
              {inventaireCat === 'superette' ? (
                // Inventaire supérette : grille façon Produits & prix (une colonne par info),
                // demande explicite de l'utilisateur ("c'est plus compréhensible") — chaque
                // info manquante est un champ éditable directement dans le tableau, plusieurs
                // lignes à la fois, plutôt qu'une bascule "Compléter" produit par produit.
                filtered.length ? (() => {
                  const cols = [
                    { key: 'nom', header: 'Produit', render: p => <>{p.nom}{p.statut === 'en_attente' && <Badge tone="warn" style={{ marginLeft: 'var(--sp-2)' }}>En attente</Badge>}</> },
                    { key: 'unite', header: 'Unité', render: p => p.unite ? p.unite : <Input size="sm" value={draftDe(p).unite} onChange={e => setDraftChamp(p, 'unite', e.target.value)} placeholder="ex : unité" style={{ width: 90 }} /> },
                    { key: 'condit', header: 'Conditionnement', render: p => p.conditionnement_nom ? `${p.conditionnement_nom} ×${N(p.conditionnement_qte) || '?'}` : (
                      <div style={{ display: 'flex', gap: 'var(--sp-2)' }}>
                        <Input size="sm" value={draftDe(p).conditionnement_nom} onChange={e => setDraftChamp(p, 'conditionnement_nom', e.target.value)} placeholder="carton" style={{ width: 80 }} />
                        <Input size="sm" numeric value={draftDe(p).conditionnement_qte} onChange={e => setDraftChamp(p, 'conditionnement_qte', e.target.value)} placeholder="qté" style={{ width: 55 }} />
                      </div>
                    ) },
                    { key: 'prix_achat', header: 'Prix achat', align: 'right', render: p => p.prix_achat != null ? fcfa(p.prix_achat) : <Input size="sm" numeric value={draftDe(p).prix_achat} onChange={e => setDraftChamp(p, 'prix_achat', e.target.value)} placeholder="manquant" style={{ width: 90, borderColor: 'var(--state-alarm)', background: 'var(--rouge-fond)' }} /> },
                    { key: 'prix_vente', header: 'Prix vente', align: 'right', render: p => p.prix_vente != null ? fcfa(p.prix_vente) : <Input size="sm" numeric value={draftDe(p).prix_vente} onChange={e => setDraftChamp(p, 'prix_vente', e.target.value)} style={{ width: 90 }} /> },
                    { key: 'seuil', header: 'Seuil', align: 'right', render: p => N(p.seuil) ? N(p.seuil) : <Input size="sm" numeric value={draftDe(p).seuil} onChange={e => setDraftChamp(p, 'seuil', e.target.value)} style={{ width: 70 }} /> },
                    { key: 'theorique', header: 'Théorique', align: 'right', render: p => `${theoriqueDe('superette', p.nom).toLocaleString('fr-FR')} ${p.unite || ''}` },
                    { key: 'compte', header: 'Compté', align: 'right', render: p => <Input size="sm" type="text" inputMode="decimal" numeric value={inventaireValues[p.nom] ?? ''} onChange={e => setInventaireValues(v => ({ ...v, [p.nom]: e.target.value }))} placeholder="compté" style={{ width: 90 }} /> },
                    { key: 'ecart', header: 'Écart', align: 'right', render: p => {
                      const v = inventaireValues[p.nom] ?? ''
                      if (v === '') return null
                      const ecart = N(v) - theoriqueDe('superette', p.nom)
                      return ecart !== 0 ? <Badge tone={ecart > 0 ? 'ok' : 'alarm'}>{ecart > 0 ? '+' : ''}{ecart.toLocaleString('fr-FR')}</Badge> : null
                    } },
                    { key: 'actions', header: '', align: 'right', render: p => infosManquantes(p)
                      ? <Button size="sm" tone="dark" disabled={completerBusyId === p.id} onClick={() => enregistrerCompletion(p)}>{completerBusyId === p.id ? '…' : 'Enregistrer infos'}</Button> : null },
                  ]
                  return <div style={{ maxHeight: 560, overflow: 'auto', border: '1px solid var(--border-hairline)', borderRadius: 'var(--radius-1)' }}><DataTable columns={cols} rows={filtered} /></div>
                })() : (
                  <div style={{ padding: 'var(--sp-4)' }}>
                    <PanelEmpty icon="search" label="Aucun article ne correspond" />
                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      <Button size="sm" onClick={() => ouvrirCreationProduit(inventaireSearch.trim())}>+ Créer « {inventaireSearch.trim() || 'cet article'} »</Button>
                    </div>
                  </div>
                )
              ) : (
              <div style={{ maxHeight: 480, overflowY: 'auto', border: '1px solid var(--border-hairline)', borderRadius: 'var(--radius-1)' }}>
                {filtered.length ? filtered.map(p => {
                  const th = theoriqueDe(inventaireCat, p.nom)
                  const v = inventaireValues[p.nom] ?? ''
                  const ecart = v !== '' ? N(v) - th : null
                  const manque = infosManquantes(p)
                  const enCompletion = !!completerDrafts[p.id] && manque
                  return (
                    <div key={p.nom} style={{ borderBottom: '1px solid var(--border-hairline)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)', padding: 'var(--sp-3) var(--sp-4)' }}>
                        <span style={{ flex: '1 1 auto', font: '400 14px/1.3 var(--font-ui)', color: 'var(--text-body)' }}>{p.nom}</span>
                        {p.statut === 'en_attente' && <Badge tone="warn">En attente de validation</Badge>}
                        {manque && <Button size="sm" tone={enCompletion ? 'dark' : 'neutral'} onClick={() => setCompleterDrafts(d => {
                          if (enCompletion) { const n = { ...d }; delete n[p.id]; return n }
                          return { ...d, [p.id]: draftDe(p) }
                        })}>{enCompletion ? 'Annuler' : 'Compléter les infos'}</Button>}
                        <span style={{ font: '400 12px/1.25 var(--font-ui)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>théorique {th.toLocaleString('fr-FR')} {p.unite || ''}</span>
                        <Input size="sm" type="text" inputMode="decimal" numeric value={v} onChange={e => setInventaireValues(p2 => ({ ...p2, [p.nom]: e.target.value }))} placeholder="compté" style={{ width: 90 }} />
                        {ecart != null && ecart !== 0 && <Badge tone={ecart > 0 ? 'ok' : 'alarm'}>{ecart > 0 ? '+' : ''}{ecart.toLocaleString('fr-FR')}</Badge>}
                      </div>
                      {enCompletion && (
                        <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'end', padding: 'var(--sp-3) var(--sp-4)', background: 'var(--surface-raised)' }}>
                          {p.prix_achat == null && <Field label="Prix d'achat" style={{ flex: '1 1 130px' }}><Input type="text" inputMode="decimal" numeric value={draftDe(p).prix_achat} onChange={e => setDraftChamp(p, 'prix_achat', e.target.value)} /></Field>}
                          {p.prix_vente == null && <Field label="Prix de vente" style={{ flex: '1 1 130px' }}><Input type="text" inputMode="decimal" numeric value={draftDe(p).prix_vente} onChange={e => setDraftChamp(p, 'prix_vente', e.target.value)} /></Field>}
                          {!N(p.seuil) && <Field label="Seuil d'alerte" style={{ flex: '1 1 110px' }}><Input type="text" inputMode="decimal" numeric value={draftDe(p).seuil} onChange={e => setDraftChamp(p, 'seuil', e.target.value)} /></Field>}
                          {!p.unite && <Field label="Unité" style={{ flex: '1 1 130px' }}><Input value={draftDe(p).unite} onChange={e => setDraftChamp(p, 'unite', e.target.value)} placeholder="ex : unité, bidon" /></Field>}
                          <Button tone="primary" size="sm" disabled={completerBusyId === p.id} onClick={() => enregistrerCompletion(p)}>{completerBusyId === p.id ? 'Enregistrement…' : 'Enregistrer'}</Button>
                        </div>
                      )}
                    </div>
                  )
                }) : (
                  <div style={{ padding: 'var(--sp-4)' }}>
                    <PanelEmpty icon="search" label="Aucun article ne correspond" />
                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      <Button size="sm" onClick={() => ouvrirCreationProduit(inventaireSearch.trim())}>+ Créer « {inventaireSearch.trim() || 'cet article'} »</Button>
                    </div>
                  </div>
                )}
              </div>
              )}
              <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
                <Button tone="primary" disabled={inventaireBusy || !nbSaisis} onClick={enregistrerInventaire}>{inventaireBusy ? 'Enregistrement…' : `Enregistrer l'inventaire (${nbSaisis})`}</Button>
                <Button onClick={() => setInventaireOpen(false)}>Annuler</Button>
              </div>
            </div>
          )
        })() : (
          <form onSubmit={addMvt} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
            <AlertBanner tone={action === 'entree' ? 'ok' : action === 'correction' ? 'alarm' : 'warn'} title={{ entree: 'Livraison', sortie: 'Autre mouvement', ajustement: 'Correction', correction: "Correction d'inventaire" }[action]}>
              {{
                entree: 'Livraison reçue — indique ce qui est entré en stock.',
                sortie: 'Choisissez la raison : le sens (+/-) est appliqué automatiquement.',
                ajustement: "Correction d'inventaire — indique l'écart constaté (positif si trouvé en plus, négatif si manquant).",
                correction: "Dernier recours si l'écart ne s'explique par aucun mouvement normal — motif obligatoire, mouvement identifié distinctement.",
              }[action]}
            </AlertBanner>
            {!vueVendeuse && <Tag>{catLabelOf(nm.categorie)}</Tag>}
            {action === 'sortie' && (
              <Field label="Raison">
                <Select value={nm.source} onChange={e => {
                  const s = AUTRE_MOUVEMENT_SOURCES.find(s => s.source === e.target.value)
                  setNm({ ...nm, source: e.target.value, type: s?.type || 'sortie' })
                }} options={AUTRE_MOUVEMENT_SOURCES.map(s => ({ value: s.source, label: STOCK_SOURCE_TONES[s.source]?.label || s.source }))} style={{ width: '100%' }} />
              </Field>
            )}
            <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
              <Field label="Produit" style={{ flex: '2 1 200px' }}>
                <Select value={nm.produit} onChange={e => setNm({ ...nm, produit: e.target.value, quantite: '', qteCartons: '', qteUnites: '' })}
                  options={[{ value: '', label: '— choisir —' }, ...products.filter(p => p.categorie === nm.categorie).map(p => ({ value: p.nom, label: p.nom }))]} style={{ width: '100%' }} />
              </Field>
              {(() => {
                const pr = products.find(p => p.categorie === nm.categorie && p.nom === nm.produit)
                const hasCondit = pr && N(pr.conditionnement_qte) > 0
                if (!hasCondit) {
                  return (
                    <Field label={`Quantité${action === 'ajustement' ? ' (écart)' : ''}`} style={{ flex: '1 1 140px' }}>
                      <Input type="text" inputMode="decimal" numeric value={nm.quantite} onChange={e => setNm({ ...nm, quantite: e.target.value })} />
                    </Field>
                  )
                }
                const total = N(nm.qteCartons) * N(pr.conditionnement_qte) + N(nm.qteUnites)
                return (
                  <>
                    <Field label={`Nb. ${pr.conditionnement_nom || 'carton'}s`} style={{ flex: '1 1 120px' }}>
                      <Input type="text" inputMode="decimal" numeric value={nm.qteCartons} onChange={e => setNm({ ...nm, qteCartons: e.target.value })} />
                    </Field>
                    <Field label={`Nb. ${pr.unite || 'unité'}s`} style={{ flex: '1 1 120px' }}>
                      <Input type="text" inputMode="decimal" numeric value={nm.qteUnites} onChange={e => setNm({ ...nm, qteUnites: e.target.value })} />
                    </Field>
                    <div style={{ flex: '1 1 140px', display: 'flex', alignItems: 'flex-end', paddingBottom: 6 }}>
                      <Tag>= {total} {pr.unite || 'unité'}{total > 1 ? 's' : ''}</Tag>
                    </div>
                  </>
                )
              })()}
              <Field label="Date" style={{ flex: '1 1 160px' }}>
                <Input type="date" value={nm.date_mouvement} max={today()} onChange={e => setNm({ ...nm, date_mouvement: e.target.value })} />
              </Field>
            </div>
            <Field label={action === 'correction' ? 'Motif (obligatoire)' : 'Note (facultatif)'}>
              <Input value={nm.note} onChange={e => setNm({ ...nm, note: e.target.value })} placeholder={action === 'entree' ? 'ex. bon de livraison n°…' : action === 'correction' ? "ex. écart d'inventaire du 18/08/2026" : 'ex. casse, écart constaté…'} />
            </Field>
            <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
              <Button type="submit" tone="primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</Button>
              <Button type="button" onClick={() => setAction(null)}>Annuler</Button>
            </div>
          </form>
        )}
      </Panel>

      {/* ===== VUE CONSOLIDÉE — résumé en lecture sur toutes les stations accessibles, pour la
          catégorie sélectionnée — reste à côté du reste de la page qui reste scopé à la station
          active (une livraison ou un inventaire ne concerne qu'une station à la fois). ===== */}
      {vueConsolidee && (
        <Panel title={`Stock consolidé — ${catLabelOf(catTab)}, toutes les stations`} status="accent">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
            {isAdmin && <Kpi label={`Valeur stock ${catLabelOf(catTab)} (toutes stations)`} value={fcfa(valeurConsolideParCat[catTab] || 0)} />}
            {stockConsolideParProduit.length ? (
              <DataTable columns={[
                { key: 'produit', header: 'Produit', width: 240 },
                { key: 'stock', header: 'Stock total', numeric: true, align: 'right', render: r => Math.round(N(r.stock)).toLocaleString('fr-FR') },
                { key: 'detail', header: 'Détail par station', render: r => r.parStation.map(p => `${p.station} : ${Math.round(p.stock).toLocaleString('fr-FR')}`).join(' · ') },
              ]} rows={stockConsolideParProduit.map(r => ({ ...r, id: r.produit }))} />
            ) : <PanelEmpty icon="package" label="Aucun stock pour cette catégorie." />}
          </div>
        </Panel>
      )}

      {/* ===== DÉTAIL DE LA CATÉGORIE SÉLECTIONNÉE — stock actuel (en cartes) ou historique,
          selon l'onglet choisi juste au-dessus ; la catégorie elle-même vient de catTab,
          choisi en haut de page. ===== */}
      {!vueVendeuse && (() => {
        const catLabel = { gaz: 'Gaz', lubrifiant: 'Lubrifiant', superette: 'Supérette' }[catTab]
        const inPeriod = (d) => (!fYears.length || fYears.includes((d || '').slice(0, 4))) && (!fMonths.length || fMonths.includes((d || '').slice(5, 7)))
        const sortiesCat = sorties.filter(s => s.categorie === catTab && inPeriod(s.report_date))
        const years = [...new Set([...mvtsCat.map(m => (m.date_mouvement || '').slice(0, 4)).filter(Boolean), today().slice(0, 4)])].sort()
        const jm = mvtsCat.filter(m =>
          inPeriod(m.date_mouvement)
          && (!fProduit || (m.produit || '').toLowerCase().includes(fProduit.toLowerCase())))
        const totVal = jm.reduce((s, m) => s + (m.valeur != null ? N(m.valeur) * (m.type === 'sortie' ? -1 : 1) : 0), 0)
        const recent = mvtsCat.slice(0, 15)
        const SectionLabel = ({ children }) => (
          <div style={{ font: 'var(--fw-semibold) 13px/1.25 var(--font-ui)', color: 'var(--text-muted)', marginBottom: 'var(--sp-3)' }}>{children}</div>
        )

        const CAT_VIEWS = [{ value: 'stock', label: 'Stock actuel' }, { value: 'historique', label: 'Historique' }]
        const all = (stockByCat[catTab] || []).map(s => ({ ...s, id: s.produit }))
        const cardRows = all.filter(s => !stockSearch || (s.produit || '').toLowerCase().includes(stockSearch.toLowerCase()))

        return (
          <Panel title={catLabel} flush>
            <div style={{ padding: 'var(--gutter-panel)', paddingBottom: 0 }}>
              <Tabs items={CAT_VIEWS} value={catView} onChange={setCatView} />
            </div>
            <div style={{ padding: 'var(--gutter-panel)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-6)' }}>

              {catView === 'stock' ? (<>
              <div>
                <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
                  {catTab !== 'superette'
                    ? <>Ce qu'il reste, d'après le <b>dernier comptage déclaré dans la Saisie du jour</b>. Ici, vous n'ajoutez que les <b>entrées</b> (livraisons) — les sorties/ventes sont calculées toutes seules.</>
                    : <>Ce qu'il reste, calculé depuis les livraisons, sorties et corrections enregistrées ici — pas de déclaration quotidienne à faire, contrairement au gaz et au lubrifiant.</>}
                </p>
                {all.length ? (<>
                  {all.length > PAGE_SIZE && <Input size="sm" value={stockSearch} onChange={e => setStockSearch(e.target.value)} placeholder="Rechercher un produit…" style={{ maxWidth: 280, marginBottom: 'var(--sp-4)' }} />}
                  {cardRows.length ? (<>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 'var(--sp-4)' }}>
                      {pageSlice(cardRows, stockPage).map(s => {
                        const pr = products.find(p => p.categorie === catTab && p.nom === s.produit)
                        const low = pr && N(s.stock) < N(pr.seuil)
                        const trend = latestTrendByProduct[catTab + '|' + s.produit]
                        return (
                          <div key={s.produit} style={{ padding: 'var(--sp-4)', background: 'var(--surface-panel)', borderRadius: 'var(--radius-2)', border: low ? '1px solid var(--state-alarm)' : '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                            <div style={{ font: 'var(--fw-semibold) 14px/1.3 var(--font-ui)', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={s.produit}>{s.produit}</div>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--sp-2)' }}>
                              <span style={{ font: '800 28px/1 var(--font-display)', color: low ? 'var(--state-alarm)' : 'var(--text-primary)' }}>{N(s.stock)}</span>
                              {pr?.unite && <span style={{ font: '400 13px/1 var(--font-ui)', color: 'var(--text-muted)' }}>{pr.unite}</span>}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-2)', minHeight: 20 }}>
                              {!!trend && <span style={{ font: '400 12px/1.2 var(--font-data)', color: trend < 0 ? 'var(--state-alarm)' : 'var(--state-ok)' }}>{trend < 0 ? '↓' : '↑'}{Math.abs(trend)} depuis hier</span>}
                              {low && <Badge tone="alarm">Bas (seuil {N(pr.seuil)})</Badge>}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                    <Pager page={stockPage} setPage={setStockPage} total={cardRows.length} />
                  </>) : <PanelEmpty icon="search" label="Aucun produit ne correspond à la recherche." />}
                </>) : <p style={{ font: '400 14px/1.25 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>{catTab !== 'superette' ? 'Aucun comptage encore.' : 'Aucun mouvement encore.'}</p>}
              </div>

              </>) : isAdmin ? (() => {
                // Historique unifié : avant, 3 tableaux séparés (Journal des mouvements, Sorties
                // déduites, Historique quotidien) qui se recoupaient — signalé par l'utilisateur
                // comme des concepts trop proches, sans savoir lequel regarder. Une seule
                // chronologie, un badge "Origine" par ligne pour dire d'où elle vient.
                const matchProduit = (p) => !fProduit || (p || '').toLowerCase().includes(fProduit.toLowerCase())
                const histoMouvements = jm.filter(m => matchProduit(m.produit)).map(m => ({
                  id: 'm' + m.id, date: m.date_mouvement, produit: m.produit || '—',
                  origine: m.source ? (STOCK_SOURCE_TONES[m.source]?.label || m.source) : (MOVEMENT_LABEL[m.type] || m.type),
                  origineTone: STOCK_MOVEMENT_TONES[m.type] || 'idle',
                  detail: m.note || '—',
                  valeurAff: m.valeur != null ? fcfa(m.valeur) : N(m.quantite),
                }))
                const histoSorties = catTab !== 'superette' ? sortiesCat.filter(s => N(s.sortie_deduite) !== 0 && matchProduit(s.produit)).map((s, i) => ({
                  id: 's' + i, date: s.report_date, produit: s.produit,
                  origine: 'Vente/sortie déduite', origineTone: 'info',
                  detail: `stock ${N(s.stock_veille)} → ${N(s.stock_jour)}${N(s.entrees) ? ` (+${N(s.entrees)} entrées)` : ''}`,
                  valeurAff: N(s.sortie_deduite),
                })) : []
                const histoDeclarations = catTab === 'lubrifiant' ? histRows.filter(s => matchProduit(s.produit)).map(s => ({
                  id: 'd' + s.id, date: s.report_date, produit: s.produit,
                  origine: 'Déclaration du jour', origineTone: Math.abs(N(s.ecart_initial)) < 0.5 ? 'ok' : 'alarm',
                  detail: `théorique ${N(s.stock_theorique_a_la_declaration)}, déclaré ${N(s.stock_declare)}${s.regularisations ? `, ${s.regularisations} mvt régul. depuis` : ''}`,
                  valeurAff: N(s.ecart_initial) > 0 ? `+${N(s.ecart_initial)}` : N(s.ecart_initial),
                })) : []
                const historiqueRows = [...histoMouvements, ...histoSorties, ...histoDeclarations].sort((a, b) => (b.date || '').localeCompare(a.date || ''))
                const historiqueColumns = [
                  { key: 'date', header: 'Date', render: r => frDate(r.date) },
                  { key: 'produit', header: 'Produit' },
                  { key: 'origine', header: 'Origine', render: r => <Badge tone={r.origineTone}>{r.origine}</Badge> },
                  { key: 'detail', header: 'Détail', render: r => <span style={{ font: '400 13px/1.3 var(--font-ui)', color: 'var(--text-muted)' }}>{r.detail}</span> },
                  { key: 'valeur', header: 'Qté / Valeur', numeric: true, align: 'right', render: r => r.valeurAff },
                  { key: 'actions', header: '', align: 'right', render: r => r.id.startsWith('m') ? <Button size="sm" tone="danger" onClick={() => delMvt(Number(r.id.slice(1)))}>✕</Button> : null },
                ]
                return (
                  <div>
                    <SectionLabel>Historique</SectionLabel>
                    <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
                      Toutes les lignes qui expliquent l'évolution du stock : saisies manuelles (livraisons, casse, correction...), ventes/sorties déduites automatiquement, et — pour le lubrifiant — la déclaration théorique/déclaré de chaque jour.
                    </p>
                    <div style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'center', marginBottom: 'var(--sp-3)' }}>
                      <Input size="sm" value={fProduit} onChange={e => setFProduit(e.target.value)} placeholder="Rechercher un produit…" style={{ flex: '1 1 180px' }} />
                      <PeriodPicker years={fYears} months={fMonths} setYears={setFYears} setMonths={setFMonths} availableYears={years} />
                      {(fYears.length || fMonths.length || fProduit) && <Button size="sm" onClick={() => { setFYears([]); setFMonths([]); setFProduit('') }}>Réinit.</Button>}
                      <Tag>Solde des saisies manuelles : {fcfa(totVal)}</Tag>
                    </div>
                    {historiqueRows.length ? (<>
                      <DataTable columns={historiqueColumns} rows={pageSlice(historiqueRows, journalPage)} />
                      <Pager page={journalPage} setPage={setJournalPage} total={historiqueRows.length} />
                    </>) : <PanelEmpty icon="calendar-days" label="Rien sur cette période" />}
                  </div>
                )
              })() : (
                <div>
                  <SectionLabel>Mes dernières entrées</SectionLabel>
                  {recent.length ? <DataTable columns={recentColumns} rows={recent} /> : <PanelEmpty icon="calendar-days" label="Rien enregistré pour l'instant" />}
                </div>
              )}
            </div>
          </Panel>
        )
      })()}

      {/* "Mes dernières entrées/sorties" retiré de la vue vendeuse (et de l'aperçu admin "Voir
          comme la vendeuse") — demande explicite : elle n'a pas besoin de ce panneau, la caisse
          et "Jours à rattraper" couvrent déjà son usage au quotidien. */}

      {detailVenteDate && (() => {
        const sup = products.filter(p => p.categorie === 'superette' && (!detailVenteSearch || p.nom.toLowerCase().includes(detailVenteSearch.toLowerCase())))
        const nbSaisis = Object.values(detailVenteValues).filter(v => v !== '' && N(v) > 0).length
        const montantSaisi = Object.entries(detailVenteValues).reduce((s, [nom, v]) => {
          if (v === '' || N(v) <= 0) return s
          const pr = products.find(p => p.categorie === 'superette' && p.nom === nom)
          return s + N(v) * N(pr?.prix_vente)
        }, 0)
        const ecart = detailVenteMontant - montantSaisi
        return (
          <Panel sectionRef={detailVenteRef} title={`Détailler la vente du ${frDate(detailVenteDate)}`} actions={<Button size="sm" onClick={() => setDetailVenteDate(null)}>Fermer</Button>}>
            <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
              Ce montant a été déclaré sans dire quels articles ont été vendus. Indiquez ici les quantités de chaque produit — le total détaillé doit correspondre exactement au montant déclaré avant de pouvoir enregistrer.
            </p>
            <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap', padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', marginBottom: 'var(--sp-4)' }}>
              <div><div style={{ font: '400 12px/1.2 var(--font-ui)', color: 'var(--text-muted)' }}>Déclaré</div><div style={{ font: 'var(--fw-semibold) 16px/1.3 var(--font-ui)' }}>{fcfa(detailVenteMontant)}</div></div>
              <div><div style={{ font: '400 12px/1.2 var(--font-ui)', color: 'var(--text-muted)' }}>Détaillé</div><div style={{ font: 'var(--fw-semibold) 16px/1.3 var(--font-ui)' }}>{fcfa(montantSaisi)}</div></div>
              <div><div style={{ font: '400 12px/1.2 var(--font-ui)', color: 'var(--text-muted)' }}>Écart</div><div style={{ font: 'var(--fw-semibold) 16px/1.3 var(--font-ui)', color: ecart === 0 ? 'var(--state-ok)' : 'var(--state-alarm)' }}>{fcfa(ecart)}</div></div>
            </div>
            <Input size="sm" value={detailVenteSearch} onChange={e => setDetailVenteSearch(e.target.value)} placeholder="Rechercher un produit…" style={{ marginBottom: 'var(--sp-4)' }} />
            {detailVenteNouveau ? (
              <div style={{ padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', border: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', marginBottom: 'var(--sp-4)' }}>
                <AlertBanner tone={peutEditerProduits ? 'ok' : 'warn'} title="Nouvel article">
                  {peutEditerProduits ? 'Disponible immédiatement au catalogue.' : "Partira en attente de validation par le directeur, mais utilisable tout de suite pour ce détail."}
                </AlertBanner>
                <Field label="Nom"><Input value={detailVenteNouveau.nom} onChange={e => setDetailVenteNouveau(n => ({ ...n, nom: e.target.value }))} /></Field>
                <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
                  <Field label="Prix d'achat" style={{ flex: 1 }}><Input type="text" inputMode="decimal" numeric value={detailVenteNouveau.prix_achat} onChange={e => setDetailVenteNouveau(n => ({ ...n, prix_achat: e.target.value }))} /></Field>
                  <Field label="Prix de vente" style={{ flex: 1 }}><Input type="text" inputMode="decimal" numeric value={detailVenteNouveau.prix_vente} onChange={e => setDetailVenteNouveau(n => ({ ...n, prix_vente: e.target.value }))} /></Field>
                </div>
                <div style={{ display: 'flex', gap: 'var(--sp-3)' }}>
                  <Button tone="primary" size="sm" disabled={detailVenteNouveauBusy} onClick={creerProduitDetailVente}>{detailVenteNouveauBusy ? 'Création…' : 'Créer et ajouter à la liste'}</Button>
                  <Button size="sm" onClick={() => setDetailVenteNouveau(null)}>Annuler</Button>
                </div>
              </div>
            ) : (
              <Button size="sm" style={{ marginBottom: 'var(--sp-4)' }} onClick={() => setDetailVenteNouveau({ nom: detailVenteSearch.trim(), prix_achat: '', prix_vente: '' })}>+ Produit absent de la liste</Button>
            )}
            <div style={{ maxHeight: 400, overflowY: 'auto', border: '1px solid var(--border-hairline)', borderRadius: 'var(--radius-1)' }}>
              {sup.length ? sup.map(p => (
                <div key={p.nom} style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)', padding: 'var(--sp-3) var(--sp-4)', borderBottom: '1px solid var(--border-hairline)' }}>
                  <span style={{ flex: '1 1 auto', font: '400 14px/1.3 var(--font-ui)', color: 'var(--text-body)' }}>{p.nom}{p.prix_vente != null && <span style={{ color: 'var(--text-muted)' }}> · {fcfa(p.prix_vente)}</span>}</span>
                  <Input size="sm" type="text" inputMode="decimal" numeric value={detailVenteValues[p.nom] ?? ''} onChange={e => setDetailVenteValues(v => ({ ...v, [p.nom]: e.target.value }))} placeholder="qté vendue" style={{ width: 100 }} />
                </div>
              )) : <PanelEmpty icon="search" label="Aucun produit ne correspond" />}
            </div>
            <Button tone="primary" style={{ marginTop: 'var(--sp-4)' }} disabled={detailVenteBusy || !nbSaisis || ecart !== 0} onClick={enregistrerDetailVente}>{detailVenteBusy ? 'Enregistrement…' : ecart !== 0 ? `Écart de ${fcfa(Math.abs(ecart))} à corriger` : `Enregistrer (${nbSaisis})`}</Button>
          </Panel>
        )
      })()}
    </div>
  )
}

function ActionTile({ icon, title, desc, onClick }) {
  return (
    <div onClick={onClick} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--sp-3)', padding: 'var(--sp-6)', textAlign: 'center', cursor: 'pointer', background: 'var(--surface-raised)', border: '1px solid var(--border-default)', borderRadius: 'var(--radius-1)', transition: 'var(--t-control)' }}
      onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--accent)' }} onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--border-default)' }}>
      <span style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--accent-quiet)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={18} />
      </span>
      <div style={{ font: 'var(--fw-semibold) 15px/1.2 var(--font-ui)', color: 'var(--text-primary)' }}>{title}</div>
      <div style={{ font: '400 14px/1.3 var(--font-ui)', color: 'var(--text-muted)' }}>{desc}</div>
    </div>
  )
}
