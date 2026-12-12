import { useEffect, useMemo, useState } from 'react'
import { supabase, BORDEREAUX_BUCKET } from '../lib/supabase'
import { PhotoLink } from '../lib/photos.jsx'
import { useAuth } from '../lib/auth.jsx'
import { useStation } from '../lib/station.jsx'
import { useSeuilRentabilite } from '../lib/seuilRentabilite.js'
import { fcfa, frDate, today, lastDayOfMonth } from '../lib/format'
import { uploadEvidence } from '../lib/image'
import { exportRowsToCsv } from '../lib/csv'
import { Panel, PanelEmpty } from '../ds/pumpit/components/core/Panel.jsx'
import { Button } from '../ds/pumpit/components/core/Button.jsx'
import { Badge } from '../ds/pumpit/components/core/Badge.jsx'
import { IconButton } from '../ds/pumpit/components/core/IconButton.jsx'
import { Icon } from '../ds/pumpit/components/core/Icon.jsx'
import { Field } from '../ds/pumpit/components/forms/Field.jsx'
import { Input } from '../ds/pumpit/components/forms/Input.jsx'
import { Select } from '../ds/pumpit/components/forms/Select.jsx'
import { PeriodPicker } from '../ds/pumpit/components/forms/PeriodPicker.jsx'
import { Checkbox } from '../ds/pumpit/components/forms/Checkbox.jsx'
import { AlertBanner } from '../ds/pumpit/components/feedback/AlertBanner.jsx'
import { DataTable } from '../ds/pumpit/components/data/DataTable.jsx'
import { EvidenceUpload } from '../ds/pumpit/components/evidence/EvidenceUpload.jsx'
import { Tabs } from '../ds/pumpit/components/navigation/Tabs.jsx'
import { LineChart, Line, ReferenceLine, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { Kpi } from '../lib/Kpi.jsx'
import RapportSheet from '../components/RapportSheet.jsx'
import DettesPersonnel from '../components/DettesPersonnel.jsx'

const MOIS_LABEL_PLEIN = { '01': 'Janvier', '02': 'Février', '03': 'Mars', '04': 'Avril', '05': 'Mai', '06': 'Juin', '07': 'Juillet', '08': 'Août', '09': 'Septembre', '10': 'Octobre', '11': 'Novembre', '12': 'Décembre' }

const TABS = [
  { value: 'apercu', label: 'Vue d’ensemble' },
  { value: 'controles', label: 'Contrôles' },
  { value: 'tresorerie', label: 'Trésorerie' },
  { value: 'charges', label: 'Charges' },
]

const N = (v) => (v ? Number(v) : 0)
// charges saisies à la main (les récurrentes se reportent d'un mois sur l'autre)
// FRAIS_BANCAIRE : alimentée automatiquement depuis Rapprochement (bouton "Mettre à jour Point
// financier", voir BankRecon.jsx) — reste modifiable à la main comme les autres si besoin.
const MANUAL_CATS = ['LOYER','SALAIRES','PRELEVEMENT_GERANT','IMPOTS','HONORAIRES','PRESTATIONS','PERTE_VENTE_CARBURANT','SONEB','TELEPHONE','ABONNEMENT_PUMPIT','FRAIS_BANCAIRE','IMPOT_RESULTAT','AUTRE']
// IMPOT_RESULTAT : catégorie à part, jamais comptée dans les charges d'exploitation (totManuel) —
// c'est une correction du montant PRÉ-CALCULÉ (taux × commissions, voir impotResultat) pour le Compte de
// résultat, pas une charge de plus. Présente dans Charges fixes pour pouvoir être ajoutée/modifiée/
// supprimée avec les outils déjà là (photo, note...), mais exclue du total charges partout ailleurs.
const CAT_IMPOT_RESULTAT = 'IMPOT_RESULTAT'
const REVENU_CAT = 'AUTRES_PRODUITS'
const CAT_LABELS = { [CAT_IMPOT_RESULTAT]: 'IMPÔT SUR LES RÉSULTATS (corrige le calcul auto, taux × commissions)' }
const CAT_OPTIONS = [...MANUAL_CATS.map(c => ({ value: c, label: CAT_LABELS[c] || c.replace(/_/g, ' ') })), { value: REVENU_CAT, label: '+ AUTRES PRODUITS (revenu)' }]
const STATUT_OPTIONS = [{ value: 'a_payer', label: 'À payer' }, { value: 'paye', label: 'Payé' }]
const MONTHS = ['01','02','03','04','05','06','07','08','09','10','11','12']
const ML = { '01':'Janv','02':'Févr','03':'Mars','04':'Avril','05':'Mai','06':'Juin','07':'Juil','08':'Août','09':'Sept','10':'Oct','11':'Nov','12':'Déc' }
const blankCharge = () => ({ categorie: 'LOYER', montant: '', note: '', statut: 'a_payer', date_paiement: '', code_comptable: '', photo_path: null })

export default function Finance() {
  const { session, can, organisation } = useAuth()
  const { stationId, current, stations, vueConsolidee, stationIdsActifs } = useStation()
  // Vue consolidée (choisie dans le sélecteur de station global, "Toutes les stations") : résumé
  // volontairement limité à des totaux sûrs (produits/charges/résultat avant IS, trésorerie
  // bancaire) — pas une reconstruction du Compte de résultat/Bilan complet station par station,
  // trop de réglages propres à chaque station (overrides d'impôt, soldes d'ouverture, mois
  // verrouillés) pour les additionner sans risque de donner un chiffre trompeur. Calcul et
  // requêtes totalement séparés de tout le reste de la page, qui garde sa station active comme avant.
  const [consolideRows, setConsolideRows] = useState([])   // par station : {station_id, produits, totCharges, resultat}
  const [tresorerieConsolidee, setTresorerieConsolidee] = useState(null)
  const [fondsRoulementHisto, setFondsRoulementHisto] = useState([])   // fonds_roulement_mensuel (migration_v222) — 12 derniers mois, pour le graphe d'évolution
  const [fondsRoulementOuvert, setFondsRoulementOuvert] = useState(false)   // graphe replié par défaut, ouvert en cliquant la tuile "Fonds de roulement"
  const [resultatHisto, setResultatHisto] = useState([])   // resultat_mensuel (migration_v223) — 12 derniers mois
  const [resultatOuvert, setResultatOuvert] = useState(false)   // graphe replié par défaut, ouvert en cliquant la tuile "RÉSULTAT"
  const [chargesOuvert, setChargesOuvert] = useState(false)   // réutilise resultatHisto (colonne "charges", même donnée que totCharges) — pas de fonction SQL séparée
  const [ventes, setVentes] = useState([])
  const [commissionReelle, setCommissionReelle] = useState([])   // v_commission_reelle_mensuelle — quantité vendue × (prix vente − prix achat), gaz + lubrifiant
  const [commissionSuperette, setCommissionSuperette] = useState([])   // v_commission_superette_mensuelle — idem, supérette (si settings.superette_commission_reelle)
  const [loyerMensuel, setLoyerMensuel] = useState([])   // v_loyer_mensuel — loyer auto (partie fixe + variable), vide si la station n'est pas sous ce contrat
  const [charges, setCharges] = useState([])
  const [deliveries, setDeliveries] = useState([])   // achats hors carburant (gaz/lubrifiant/supérette/autre), pour le détail Achats/Ventes
  const [expenses, setExpenses] = useState([])
  const [pertes, setPertes] = useState([])
  const [stockVal, setStockVal] = useState([])
  const [bonsRestant, setBonsRestant] = useState(0)
  const [soldeClients, setSoldeClients] = useState(0)   // v_solde_client (migration_v143) — créance totale sur les clients à crédit
  const [gazPromoReceptions, setGazPromoReceptions] = useState([])   // migration_v165 — NCE gaz promo dues au fournisseur
  const [clientRemb, setClientRemb] = useState([])      // client_remboursements — annule la charge le mois où le remboursement est reçu
  const [stockCuve, setStockCuve] = useState({ ess_stock: 0, gas_stock: 0 })
  const [commandesEnCours, setCommandesEnCours] = useState([])   // fuel_orders lancée/partielle
  const [commandesTousPoles, setCommandesTousPoles] = useState([])   // fuel_orders tous pôles, tout statut réellement passé ("commandé", voir achat*Commande)
  const [receptionsTotaux, setReceptionsTotaux] = useState({})  // {order_id: quantite_recue_total}
  const [settings, setSettings] = useState({ taux_gaz: 8, taux_superette: 8 })
  const [profiles, setProfiles] = useState({})     // {id: full_name} — traçabilité
  const [locked, setLocked] = useState(new Set())  // mois verrouillés ('YYYY-MM')
  const [categoriesOuvertes, setCategoriesOuvertes] = useState(new Set())  // catégories dépliées dans "Dépenses déclarées du mois"
  const [ouverture, setOuverture] = useState(null) // {montant, date_ouverture, note} — solde avant le suivi app
  const [editOuverture, setEditOuverture] = useState(false)
  const [ouvertureForm, setOuvertureForm] = useState({ montant: '', date_ouverture: '', note: '' })
  const [bonsRecon, setBonsRecon] = useState({})   // {mois: {montant_direction, note}} — relevé direction par mois
  const [editBonRecon, setEditBonRecon] = useState(false)
  const [bonReconForm, setBonReconForm] = useState({ montant_direction: '', note: '' })
  const [compteBancaire, setCompteBancaire] = useState(null)   // v_compte_bancaire (solde courant)
  const [soldeBanque, setSoldeBanque] = useState(null)         // compte_bancaire_solde_initial
  const [editSoldeBanque, setEditSoldeBanque] = useState(false)
  const [soldeBanqueForm, setSoldeBanqueForm] = useState({ montant: '', date_solde: '', note: '' })
  const [mouvementsBanque, setMouvementsBanque] = useState([])
  const [openAnnuel, setOpenAnnuel] = useState(false)
  // Détail commercial : par défaut, achat carburant = réceptionné (base comptable, évite le
  // double comptage avec "Commandes en cours" du Bilan) — bascule possible vers "commandé, y
  // compris non reçu" si l'utilisateur veut suivre l'argent engagé plutôt que la marchandise reçue.
  const [achatCarburantInclutNonRecu, setAchatCarburantInclutNonRecu] = useState(false)
  // Par défaut, mois en cours (pas le dernier mois avec des données, qui peut être ancien).
  const [annee, setAnnee] = useState(today().slice(0, 4))
  const [mois, setMois] = useState(today().slice(0, 7))
  const [nc, setNc] = useState(blankCharge())
  const [ncPhotoBusy, setNcPhotoBusy] = useState(false)
  const [loyerValideInput, setLoyerValideInput] = useState('')
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('')
  const [tab, setTab] = useState('apercu')
  const [rapportExport, setRapportExport] = useState(null)   // {rapport, station} — ouvre RapportSheet quand renseigné
  const [exportBusy, setExportBusy] = useState(false)

  async function load() {
    if (!stationId) return
    const [v, c, e, st, p, sv, ls, pr, fv, ou, br, co, rt, cb, sb, mb, cr, cs, sc, crm, dl, fc, gpr, loy] = await Promise.all([
      supabase.from('v_ventes_mensuelles').select('*').eq('station_id', stationId).order('mois'),
      supabase.from('charges').select('*').eq('station_id', stationId),
      supabase.from('expenses').select('id,report_date,categorie,montant,motif,photo_path,justificatif,created_by').eq('station_id', stationId),
      supabase.from('settings').select('*').maybeSingle(),
      supabase.from('v_pertes_mensuelles').select('*').eq('station_id', stationId),
      supabase.from('v_stock_valeur').select('*').eq('station_id', stationId),
      supabase.from('v_latest_stock').select('bons_restant,ess_stock,gas_stock').eq('station_id', stationId).maybeSingle(),
      supabase.from('profiles').select('id,full_name'),
      supabase.from('finance_periodes_verrouillees').select('mois').eq('station_id', stationId),
      supabase.from('finance_soldes_ouverture').select('*').eq('station_id', stationId).maybeSingle(),
      supabase.from('finance_bons_reconciliation').select('*').eq('station_id', stationId),
      supabase.from('fuel_orders').select('*').eq('station_id', stationId).in('statut', ['lancee', 'partielle']),
      supabase.from('v_order_reception').select('*').eq('station_id', stationId),
      supabase.from('v_compte_bancaire').select('*').eq('station_id', stationId).maybeSingle(),
      supabase.from('compte_bancaire_solde_initial').select('*').eq('station_id', stationId).maybeSingle(),
      supabase.from('compte_bancaire_mouvements').select('*').eq('station_id', stationId).order('date_mouvement', { ascending: false }),
      supabase.from('v_commission_reelle_mensuelle').select('*').eq('station_id', stationId),
      supabase.from('v_commission_superette_mensuelle').select('*').eq('station_id', stationId),
      supabase.from('v_solde_client').select('solde_du').eq('station_id', stationId),
      supabase.from('client_remboursements').select('report_date,montant').eq('station_id', stationId),
      supabase.from('deliveries').select('report_date,type,montant').eq('station_id', stationId),
      // "Commandé" tous pôles (carburant, gaz, lubrifiant, supérette — voir achat*Commande) —
      // tout statut réellement passé (hors simple proposition interne non encore lancée, et
      // hors annulée). Carburant coûte quantite_commandee × prix_achat (pas de montant_paiement
      // sur ces lignes) ; gaz/lubrifiant/supérette ont déjà montant_paiement précalculé (y
      // compris consigne gaz, prix au détail/gros supérette) — pas besoin de le recalculer.
      supabase.from('fuel_orders').select('report_date,date_lancement,quantite_commandee,prix_achat,montant_paiement,categorie,statut').eq('station_id', stationId).in('statut', ['lancee', 'partielle', 'recue']),
      supabase.from('gaz_promo_receptions').select('statut,montant_retour_fournisseur,date_echeance').eq('station_id', stationId),
      supabase.from('v_loyer_mensuel').select('*').eq('station_id', stationId),
    ])
    setVentes(v.data || []); setCharges(c.data || []); setExpenses(e.data || []); setCommissionReelle(cr.data || []); setCommissionSuperette(cs.data || [])
    setLoyerMensuel(loy.data || [])
    if (st.data) setSettings(st.data)
    setPertes(p.data || []); setStockVal(sv.data || [])
    setBonsRestant(N(ls.data?.bons_restant))
    setStockCuve({ ess_stock: N(ls.data?.ess_stock), gas_stock: N(ls.data?.gas_stock) })
    const pm = {}; for (const x of (pr.data || [])) pm[x.id] = x.full_name; setProfiles(pm)
    setLocked(new Set((fv.data || []).map(x => x.mois)))
    setOuverture(ou.data || null)
    const brm = {}; for (const x of (br.data || [])) brm[x.mois] = x; setBonsRecon(brm)
    setCommandesEnCours(co.data || [])
    const rtm = {}; for (const x of (rt.data || [])) rtm[x.order_id] = N(x.quantite_recue_total); setReceptionsTotaux(rtm)
    setCompteBancaire(cb.data || null)
    setSoldeBanque(sb.data || null)
    setMouvementsBanque(mb.data || [])
    setSoldeClients((sc.data || []).reduce((s, x) => s + N(x.solde_du), 0))
    setClientRemb(crm.data || [])
    setDeliveries(dl.data || [])
    setCommandesTousPoles(fc.data || [])
    setGazPromoReceptions(gpr.data || [])
  }
  useEffect(() => { load() }, [stationId])
  // Graphe d'évolution du fonds de roulement — indépendant de load() (12 derniers mois fixes,
  // pas du mois/année choisi dans le sélecteur de période de la page), et sans objet en vue
  // consolidée (la fonction attend une seule station).
  useEffect(() => {
    if (!stationId || vueConsolidee) { setFondsRoulementHisto([]); return }
    supabase.rpc('fonds_roulement_mensuel', { p_station_id: stationId, p_mois_historique: 12 }).then(({ data, error }) => {
      if (!error) setFondsRoulementHisto(data || [])
    })
  }, [stationId, vueConsolidee])
  // Graphe d'évolution du résultat — même principe, indépendant de load().
  useEffect(() => {
    if (!stationId || vueConsolidee) { setResultatHisto([]); return }
    supabase.rpc('resultat_mensuel', { p_station_id: stationId, p_mois_historique: 12 }).then(({ data, error }) => {
      if (!error) setResultatHisto(data || [])
    })
  }, [stationId, vueConsolidee])
  // Rafraîchit automatiquement si une saisie change pendant que la page est ouverte (ex. une
  // livraison réceptionnée plus tard dans la journée) — sinon le résumé/KPIs restent figés sur
  // l'état du chargement initial jusqu'à ce que quelqu'un rouvre la page ou change le mois.
  useEffect(() => {
    if (!stationId) return
    const ch = supabase.channel('finance-' + stationId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_reports', filter: `station_id=eq.${stationId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fuel_orders', filter: `station_id=eq.${stationId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'charges', filter: `station_id=eq.${stationId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses', filter: `station_id=eq.${stationId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'deposits', filter: `station_id=eq.${stationId}` }, load)
      // Trésorerie (virements/frais) vient directement du relevé importé depuis la v111/v112 —
      // sans cet abonnement, une recatégorisation ou un import dans Rapprochement ne rafraîchissait
      // jamais cette page si elle était déjà ouverte (il fallait la recharger à la main).
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bank_lines', filter: `station_id=eq.${stationId}` }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'client_remboursements', filter: `station_id=eq.${stationId}` }, load)
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [stationId])

  useEffect(() => {
    if (!vueConsolidee) return
    const ids = stationIdsActifs
    ;(async () => {
      const [v, cr, cs, exp, pe, ch, crm, cb, loy] = await Promise.all([
        supabase.from('v_ventes_mensuelles').select('station_id,mois,commission_carburant,ventes_superette').in('station_id', ids),
        supabase.from('v_commission_reelle_mensuelle').select('station_id,mois,commission_gaz,commission_lubrifiant,commission_gaz_promo').in('station_id', ids),
        supabase.from('v_commission_superette_mensuelle').select('station_id,mois,commission_superette').in('station_id', ids),
        supabase.from('expenses').select('station_id,report_date,categorie,montant').in('station_id', ids),
        supabase.from('v_pertes_mensuelles').select('station_id,mois,perte_montant').in('station_id', ids),
        supabase.from('charges').select('station_id,mois,categorie,montant').in('station_id', ids),
        supabase.from('client_remboursements').select('station_id,report_date,montant').in('station_id', ids),
        supabase.from('v_compte_bancaire').select('*').in('station_id', ids),
        supabase.from('v_loyer_mensuel').select('station_id,mois,loyer_total').in('station_id', ids),
      ])
      // Même formule que le calcul mono-station ci-dessus (produits/totCharges/resultat), rejouée
      // station par station — settings (taux/commission réelle supérette) est un réglage global à
      // l'organisation, donc commun à toutes les stations, pas besoin de le recharger par station.
      const inPeriodC = (m) => mois ? m === mois : (m || '').startsWith(annee)
      const rows = ids.map(id => {
        const vS = (v.data || []).filter(r => r.station_id === id && inPeriodC(r.mois))
        const crS = (cr.data || []).filter(r => r.station_id === id && inPeriodC(r.mois))
        const csS = (cs.data || []).filter(r => r.station_id === id && inPeriodC(r.mois))
        // Correctif : toutes les catégories de dépenses comptent (voir autoChargesFor plus bas) —
        // ne filtrait auparavant que SBEE/CARBURANT, ici aussi.
        const expS = (exp.data || []).filter(r => r.station_id === id && inPeriodC((r.report_date || '').slice(0, 7)))
        const peS = (pe.data || []).filter(r => r.station_id === id && inPeriodC(r.mois))
        const chS = (ch.data || []).filter(r => r.station_id === id && inPeriodC(r.mois))
        const crmS = (crm.data || []).filter(r => r.station_id === id && inPeriodC((r.report_date || '').slice(0, 7)))
        const commCarbS = vS.reduce((s, r) => s + N(r.commission_carburant), 0)
        const commGazLubS = crS.reduce((s, r) => s + N(r.commission_gaz) + N(r.commission_lubrifiant) + N(r.commission_gaz_promo), 0)
        const commSuperetteS = settings.superette_commission_reelle
          ? csS.reduce((s, r) => s + N(r.commission_superette), 0)
          : vS.reduce((s, r) => s + N(r.ventes_superette), 0) * N(settings.taux_superette) / 100
        const autresProduitsS = chS.filter(c => c.categorie === REVENU_CAT).reduce((s, c) => s + N(c.montant), 0)
        // Loyer sous contrat (même logique que le calcul mono-station plus bas) : le loyer
        // déclaré/saisi ne compte plus tel quel tant qu'il n'est pas validé par un supérieur.
        const loyerSousContratS = !!stations.find(s => s.id === id)?.loyer_sous_contrat
        const loyerFixeManuelMoisS = chS.filter(c => c.categorie === 'LOYER').reduce((s, c) => s + N(c.montant), 0)
        const loyerAutoS = (loy.data || []).filter(r => r.station_id === id && inPeriodC(r.mois)).reduce((s, r) => s + N(r.loyer_total), 0)
        const loyerRetenuS = loyerSousContratS ? (loyerFixeManuelMoisS > 0 ? loyerFixeManuelMoisS : loyerAutoS) : 0
        const totManuelS = chS.filter(c => c.categorie !== REVENU_CAT && c.categorie !== CAT_IMPOT_RESULTAT && !(c.categorie === 'LOYER' && loyerSousContratS)).reduce((s, c) => s + N(c.montant), 0)
        // SUPERETTE exclue du résultat officiel, même raison que le calcul mono-station plus bas.
        const totAutoS = expS.filter(r => r.categorie !== 'SUPERETTE' && !(r.categorie === 'LOYER' && loyerSousContratS)).reduce((s, r) => s + N(r.montant), 0)
        const perteMontantS = peS.reduce((s, r) => s + N(r.perte_montant), 0)
        const rembClientsS = crmS.reduce((s, r) => s + N(r.montant), 0)
        const produitsS = commCarbS + commGazLubS + commSuperetteS + autresProduitsS
        const totChargesS = totAutoS + totManuelS + perteMontantS - rembClientsS + loyerRetenuS
        return { station_id: id, produits: produitsS, totCharges: totChargesS, resultat: produitsS - totChargesS }
      })
      setConsolideRows(rows)
      setTresorerieConsolidee((cb.data || []).reduce((s, r) => s + N(r.solde_actuel), 0))
    })()
  }, [vueConsolidee, stationIdsActifs.join(','), mois, annee, settings.superette_commission_reelle, settings.taux_superette])

  const annees = useMemo(() => [...new Set([...ventes.map(v => v.mois.slice(0, 4)), today().slice(0, 4)])].sort(), [ventes])

  const inPeriod = (m) => mois ? m === mois : (m || '').startsWith(annee)
  const V = ventes.filter(v => inPeriod(v.mois))
  const sum = (k) => V.reduce((s, v) => s + N(v[k]), 0)
  const commCarb = sum('commission_carburant')
  // Commission gaz + lubrifiant RÉELLE (quantité vendue déclarée × (prix vente − prix achat)),
  // plus une estimation à taux fixe pour la supérette (pas de quantité par produit là-bas,
  // suivie en valeur globale — hors périmètre du calcul réel).
  const CR = commissionReelle.filter(c => inPeriod(c.mois))
  // commission_gaz_promo (migration_v149, dépôt-vente) : un vrai profit pour la station, compté
  // avec le reste gaz+lubrifiant — mais exposé séparément dans le détail ci-dessous (commGazPromo)
  // pour rester visible, comme demandé (stock ET marge du gaz promo suivis à part).
  const commGazLub = CR.reduce((s, c) => s + N(c.commission_gaz) + N(c.commission_lubrifiant) + N(c.commission_gaz_promo), 0)
  const commGazPromo = CR.reduce((s, c) => s + N(c.commission_gaz_promo), 0)
  // Supérette : calcul réel (PV − PA par produit vendu, comme gaz/lubrifiant) une fois activé
  // par l'admin (Stations > Prix & marge) — sinon estimation à taux fixe comme avant.
  const supCommReelle = (filterFn) => commissionSuperette.filter(c => filterFn(c.mois)).reduce((s, c) => s + N(c.commission_superette), 0)
  const commSuperette = settings.superette_commission_reelle ? supCommReelle(inPeriod) : sum('ventes_superette') * N(settings.taux_superette) / 100

  // Rapprochement des bons : seul contrôle qui confronte le déclaratif du gérant (ventes_bon,
  // cumulé jour par jour) à une source externe — le relevé mensuel envoyé par la direction.
  const bonsDeclare = sum('ventes_bon')
  const bonRecon = mois ? bonsRecon[mois] : null
  const bonsDirection = bonRecon ? N(bonRecon.montant_direction) : null
  const bonsEcart = bonsDirection != null ? bonsDeclare - bonsDirection : null

  // charges AUTO depuis les dépenses quotidiennes — factorisé pour être réutilisable sur
  // n'importe quel prédicat de mois (période courante, précédente, un mois donné).
  // Une dépense attribuée à un client à crédit (expenses.client_id, migration_v143) compte comme
  // n'importe quelle autre dépense CARBURANT tant qu'elle n'est pas remboursée — exactement comme
  // le prélèvement du propriétaire. Ce qui la distingue : rembClientsFor() ci-dessous vient
  // ANNULER cette charge, dans le mois où le remboursement est reçu (pas dans le mois de la
  // dépense d'origine) — c'est ça, "la créance n'est plus active, et ça se voit dans le Point
  // financier", plutôt que de l'exclure des charges en permanence comme avant.
  //
  // Correctif (signalé par l'utilisateur) : ne filtrait auparavant QUE SBEE et CARBURANT —
  // SONEB, SUPERETTE et AUTRE (où tombe par exemple le loyer, faute de catégorie dédiée)
  // étaient silencieusement absents du Point financier, quel que soit le moyen de paiement
  // (bons ou espèces). Vérifié sur les vraies données : plus de 1,3 M F de dépenses réelles
  // invisibles pour un seul client sur les derniers mois. Toutes les catégories comptent
  // maintenant, sans liste figée — une catégorie ajoutée plus tard dans expense_categories
  // sera comptée elle aussi, sans nouveau correctif de code.
  function autoChargesFor(predicate) {
    const m = {}
    for (const e of expenses) {
      const em = (e.report_date || '').slice(0, 7)
      if (!predicate(em)) continue
      m[e.categorie] = (m[e.categorie] || 0) + N(e.montant)
    }
    return m
  }
  const autoCharges = autoChargesFor(inPeriod)
  // Station sous contrat de loyer (migration_v194) : le loyer déclaré par le gérant
  // (dépense du jour) ou saisi en Charges fixes n'est plus compté tel quel dans totAuto/
  // totManuel — il doit d'abord être validé par un supérieur (manage_finance), voir
  // loyerRetenu plus bas. Pour une station PAS sous contrat, rien ne change.
  const loyerSousContrat = !!current?.loyer_sous_contrat
  // SUPERETTE exclue du résultat officiel (pas de totAuto) : la commission supérette
  // (ci-dessous, taux % des ventes — jamais une vraie marge nette) ne couvre jamais le coût
  // réel des achats déclarés, donc les compter ENSEMBLE double-déduisait le coût d'achat —
  // déjà implicitement absent de la commission (qui n'est qu'un pourcentage du chiffre
  // d'affaires, pas vente−achat) — vérifié avec l'utilisateur sur un vrai cas (Vedoko,
  // octobre : commission 53 814 F, achats déclarés 502 735 F, résultat −448 921 F sur la
  // seule activité supérette). Même traitement que le carburant, qui n'a jamais compté son
  // achat (fuel_orders) dans ce total — les dépenses SUPERETTE restent visibles ailleurs
  // (panneau "Dépenses déclarées du mois" plus bas), juste hors du calcul du résultat.
  const totAuto = Object.entries(autoCharges)
    .filter(([cat]) => cat !== 'SUPERETTE' && !(cat === 'LOYER' && loyerSousContrat))
    .reduce((s, [, v]) => s + v, 0)
  // Remboursements reçus de clients à crédit, sur la période — vient annuler la charge
  // correspondante (voir commentaire ci-dessus). report_date = date de réception du remboursement.
  function rembClientsFor(predicate) {
    return clientRemb.filter(r => predicate((r.report_date || '').slice(0, 7))).reduce((s, r) => s + N(r.montant), 0)
  }
  const rembClients = rembClientsFor(inPeriod)

  // charges MANUELLES
  const chP = charges.filter(c => inPeriod(c.mois))
  const autresProduits = chP.filter(c => c.categorie === REVENU_CAT).reduce((s, c) => s + N(c.montant), 0)
  const totManuel = chP.filter(c => c.categorie !== REVENU_CAT && c.categorie !== CAT_IMPOT_RESULTAT && !(c.categorie === 'LOYER' && loyerSousContrat)).reduce((s, c) => s + N(c.montant), 0)
  const chargesAPayer = chP.filter(c => c.categorie !== REVENU_CAT && c.statut !== 'paye').reduce((s, c) => s + N(c.montant), 0)
  // Détail « Impôts et taxes » : déjà compté dans totManuel (catégorie IMPOTS, saisie à la main)
  // — extrait ici uniquement pour l'affichage séparé demandé, ne change rien au calcul du résultat.
  const impotsTaxes = chP.filter(c => c.categorie === 'IMPOTS').reduce((s, c) => s + N(c.montant), 0)

  // Pertes livraison sur la période — deux notions distinctes :
  // perteNaMontant (hors seuil de tolérance) sert de base à une éventuelle retenue sur le
  // salaire du gérant ; perteMontant (TOTALE, seuil inclus) est un vrai coût pour la station
  // qu'elle soit ou non imputable au gérant — comptée comme charge automatique ci-dessous.
  const pertesP = pertes.filter(p => inPeriod(p.mois))
  const perteNaMontant = pertesP.reduce((s, p) => s + N(p.perte_na_montant), 0)
  const perteNaLitres = pertesP.reduce((s, p) => s + N(p.perte_na_litres), 0)
  const perteMontant = pertesP.reduce((s, p) => s + N(p.perte_montant), 0)

  // Loyer paramétrable (partie fixe + variable au volume/aux bons), calculé automatiquement
  // (v_loyer_mensuel) — ne retourne de lignes que pour les stations sous ce contrat
  // (migration_v194). Vide pour toute station non configurée : aucun changement pour elles.
  const loyerP = loyerMensuel.filter(r => inPeriod(r.mois))
  const loyerAuto = loyerP.reduce((s, r) => s + N(r.loyer_total), 0)
  // Demandé par l'utilisateur : pour une station sous contrat, le montant calculé n'est
  // qu'une ESTIMATION tant qu'un supérieur (manage_finance) n'a pas validé le loyer réel —
  // en reprenant ou en corrigeant le montant déclaré par le gérant (dépense du jour), sous
  // forme d'une Charges fixes LOYER pour ce mois (réutilise le mécanisme existant, déjà
  // réservé à manage_finance — c'est "le supérieur" ici). Dès qu'elle existe, elle remplace
  // l'estimation calculée ; avant, l'estimation reste utilisée dans le résultat.
  const loyerFixeManuelMois = chP.filter(c => c.categorie === 'LOYER').reduce((s, c) => s + N(c.montant), 0)
  const loyerRetenu = loyerSousContrat ? (loyerFixeManuelMois > 0 ? loyerFixeManuelMois : loyerAuto) : 0
  const totCharges = totAuto + totManuel + perteMontant - rembClients + loyerRetenu
  const produits = commCarb + commGazLub + commSuperette + autresProduits
  const resultat = produits - totCharges

  // Détail Achats / Ventes / Marge commerciale / Chiffre d'affaires, à la demande — en plus du
  // Compte de résultat par commissions ci-dessus (celui qui fait foi pour RÉSULTAT, inchangé).
  // Ventes = valeur brute vendue (prix de vente), Achats = coût d'acquisition correspondant.
  // Carburant : achat = commandes réceptionnées sur la période (v_pertes_mensuelles.achat_carburant,
  // migration_v162 — quantité livrée × prix d'achat, même source que les pertes livraison) —
  // PAS déduit de la marge réelle (vente − commission) comme avant : demande explicite de
  // l'utilisateur, un résidu théorique n'est pas un achat. Gaz/lubrifiant/supérette : achat =
  // deliveries.montant (saisie manuelle ponctuelle) + commandes marquées reçues (voir
  // recuesP ci-dessous — correctif, l'ancienne version ne comptait que la saisie manuelle).
  const venteCarburant = sum('ca_carburant')
  const achatCarburant = pertesP.reduce((s, p) => s + N(p.achat_carburant), 0)
  const commandesP = commandesTousPoles.filter(o => inPeriod((o.report_date || '').slice(0, 7)))
  // "Commandé" (toggle utilisateur, tous pôles) — même si une commande n'est pas encore reçue,
  // la somme engagée ce mois-ci. Rattaché à la date de LANCEMENT, pas de réception (commandesP,
  // ci-dessus) — une commande lancée en novembre et reçue en décembre doit apparaître dans le
  // "commandé" de novembre, pas dans celui de décembre (bug signalé par l'utilisateur : avec
  // report_date, elle n'apparaissait dans AUCUN des deux mois sous "commandé", puisque
  // report_date n'est connu qu'à la réception). Attention si inclus dans le total : double
  // compte possible avec "Commandes en cours" (actif du Bilan pour ce qui n'est pas encore
  // reçu) — choix assumé de l'utilisateur quand il active la bascule, pas le réglage par
  // défaut. Carburant coûte quantite_commandee × prix_achat (pas de montant_paiement sur ces
  // lignes-là) ; gaz/lubrifiant/supérette utilisent directement montant_paiement (déjà calculé
  // avec consigne/détail/gros).
  const commandesLancementP = commandesTousPoles.filter(o => inPeriod((o.date_lancement || '').slice(0, 7)))
  const achatCarburantCommande = commandesLancementP.filter(o => (o.categorie || 'carburant') === 'carburant')
    .reduce((s, o) => s + N(o.quantite_commandee) * N(o.prix_achat), 0)
  const achatGazCommande = commandesLancementP.filter(o => o.categorie === 'gaz').reduce((s, o) => s + N(o.montant_paiement), 0)
  const achatLubrifiantCommande = commandesLancementP.filter(o => o.categorie === 'lubrifiant').reduce((s, o) => s + N(o.montant_paiement), 0)
  const achatSuperetteCommande = commandesLancementP.filter(o => o.categorie === 'superette').reduce((s, o) => s + N(o.montant_paiement), 0)
  const achatCarburantNonRecu = Math.max(achatCarburantCommande - achatCarburant, 0)
  const achatCarburantRetenu = achatCarburantInclutNonRecu ? achatCarburantCommande : achatCarburant
  const deliveriesP = deliveries.filter(d => inPeriod((d.report_date || '').slice(0, 7)))
  // Achat réceptionné gaz/lubrifiant/supérette = saisie manuelle ponctuelle (deliveries,
  // "Achats hors carburant" de Submit.jsx) + commandes réellement passées par Commandes et
  // marquées reçues (commandesP, statut 'recue' — même source que achat*Commande ci-dessus,
  // simplement restreinte aux commandes déjà honorées). Avant ce correctif, seule la saisie
  // manuelle était comptée : ces pôles passent presque toujours par Commandes maintenant,
  // jamais par la saisie manuelle, donc ces 3 lignes affichaient 0 F malgré de vrais achats
  // réceptionnés (bug signalé par l'utilisateur, vérifié sur les données réelles de
  // production avant correction — ex. 735 200 F de gaz réceptionné en novembre 2026, station
  // Beaurivage, jamais remonté ici).
  const recuesP = (categorie) => commandesP.filter(o => o.categorie === categorie && o.statut === 'recue').reduce((s, o) => s + N(o.montant_paiement), 0)
  const achatGaz = deliveriesP.filter(d => d.type === 'gaz').reduce((s, d) => s + N(d.montant), 0) + recuesP('gaz')
  const achatLubrifiant = deliveriesP.filter(d => d.type === 'lubrifiant').reduce((s, d) => s + N(d.montant), 0) + recuesP('lubrifiant')
  const achatSuperette = deliveriesP.filter(d => d.type === 'superette').reduce((s, d) => s + N(d.montant), 0) + recuesP('superette')
  const achatAutre = deliveriesP.filter(d => d.type === 'autre').reduce((s, d) => s + N(d.montant), 0)
  const achatGazNonRecu = Math.max(achatGazCommande - achatGaz, 0)
  const achatLubrifiantNonRecu = Math.max(achatLubrifiantCommande - achatLubrifiant, 0)
  const achatSuperetteNonRecu = Math.max(achatSuperetteCommande - achatSuperette, 0)
  const achatGazRetenu = achatCarburantInclutNonRecu ? achatGazCommande : achatGaz
  const achatLubrifiantRetenu = achatCarburantInclutNonRecu ? achatLubrifiantCommande : achatLubrifiant
  const achatSuperetteRetenu = achatCarburantInclutNonRecu ? achatSuperetteCommande : achatSuperette
  const venteGaz = sum('ventes_gaz') + sum('ventes_gaz_promo')
  const venteLubrifiant = sum('ventes_lubrifiant')
  const venteSuperette = sum('ventes_superette')
  const chiffreAffaires = venteCarburant + venteGaz + venteLubrifiant + venteSuperette + autresProduits
  const totalAchats = achatCarburantRetenu + achatGazRetenu + achatLubrifiantRetenu + achatSuperetteRetenu + achatAutre
  const margeCommerciale = chiffreAffaires - totalAchats
  // Impôt sur les résultats : taux du régime forfaitaire (réglable par client depuis
  // Clients.jsx > organisation, pour un client dans un autre pays/régime) — calculé
  // automatiquement, jamais saisi à la main ; vient en plus de totCharges (RÉSULTAT ci-dessus
  // reste le résultat AVANT cet impôt, comme c'est déjà montré/exporté ailleurs).
  // Correctif (signalé par l'utilisateur) : la vraie règle est un pourcentage des COMMISSIONS
  // (produits), pas du chiffre d'affaires brut — deux montants très différents (le CA inclut
  // tout le prix de vente carburant, pas seulement la marge de la station).
  const impotResultat = produits * (organisation?.taux_impot_resultat ?? 0.001)
  const tauxImpotPct = ((organisation?.taux_impot_resultat ?? 0.001) * 100).toLocaleString('fr-FR', { maximumFractionDigits: 3 })
  // Montant pré-calculé (taux × commissions), mais modifiable : une charge catégorie
  // IMPOT_RESULTAT pour le mois (saisie dans Charges fixes) remplace le calcul automatique —
  // demande explicite de l'utilisateur (le forfaitaire réel peut différer du calcul théorique).
  const impotResultatManuel = chP.filter(c => c.categorie === CAT_IMPOT_RESULTAT)
  const impotResultatOverride = impotResultatManuel.length > 0
  const impotResultatRetenu = impotResultatOverride ? impotResultatManuel.reduce((s, c) => s + N(c.montant), 0) : impotResultat
  const resultatNetApresIS = resultat - impotResultatRetenu

  // Compte de résultat / Détail commercial en tableau (plus lisible qu'une liste de lignes) —
  // kind distingue l'en-tête de section (gras, pas de montant), la ligne normale et le total
  // (gras, séparateur au-dessus) ; color override le total quand il peut être négatif.
  const compteResultatRows = [
    { id: 'h1', kind: 'head', label: 'Produits (commissions, auto)' },
    { id: 'commCarb', label: 'Commission carburant', value: fcfa(commCarb) },
    { id: 'commGazLub', label: 'Commission gaz + lubrifiant (prix vente − prix achat)', value: fcfa(commGazLub) },
    ...(commGazPromo > 0 ? [{ id: 'commGazPromo', label: 'dont gaz en dépôt-vente (promo)', value: fcfa(commGazPromo) }] : []),
    { id: 'commSup', label: settings.superette_commission_reelle ? 'Commission supérette (prix vente − prix achat)' : `Commission supérette (${settings.taux_superette}%)`, value: fcfa(commSuperette) },
    ...(autresProduits > 0 ? [{ id: 'autresProduits1', label: 'Autres produits (saisis)', value: fcfa(autresProduits) }] : []),
    { id: 'h2', kind: 'head', label: 'Charges' },
    { id: 'sbee', label: 'SBEE (auto, depuis dépenses)', value: fcfa(autoCharges.SBEE) },
    ...(autoCharges.SONEB > 0 ? [{ id: 'soneb', label: 'SONEB (auto, depuis dépenses)', value: fcfa(autoCharges.SONEB) }] : []),
    { id: 'carb', label: 'Carburant / déplacement (auto)', value: fcfa(autoCharges.CARBURANT) },
    ...(autoCharges.AUTRE > 0 ? [{ id: 'depAutre', label: 'Autres dépenses (auto, depuis dépenses — loyer, etc.)', value: fcfa(autoCharges.AUTRE) }] : []),
    ...(rembClients > 0 ? [{ id: 'remb', label: 'Remboursements clients à crédit reçus (annule la charge)', value: `− ${fcfa(rembClients)}` }] : []),
    ...(perteMontant > 0 ? [{ id: 'perte', label: 'Pertes livraison (auto)', value: fcfa(perteMontant) }] : []),
    ...(loyerRetenu > 0 ? [{ id: 'loyerAuto', label: loyerFixeManuelMois > 0
        ? `Loyer (validé par le supérieur — calculé : ${fcfa(loyerAuto)})`
        : `Loyer (estimation auto — fixe ${fcfa(loyerP.reduce((s, r) => s + N(r.loyer_fixe), 0))} + variable ${fcfa(loyerP.reduce((s, r) => s + N(r.loyer_variable_volume) + N(r.loyer_variable_bons), 0))}, en attente de validation)`,
      value: fcfa(loyerRetenu) }] : []),
    { id: 'chargesFixes', label: 'Charges fixes (saisies)', value: fcfa(totManuel) },
    ...(impotsTaxes > 0 ? [{ id: 'impotsTaxes', label: 'dont impôts et taxes', value: fcfa(impotsTaxes) }] : []),
    { id: 'resultat', kind: 'total', label: 'RÉSULTAT', value: fcfa(resultat), color: resultat < 0 ? 'var(--state-alarm)' : 'var(--state-ok)' },
    { id: 'is', label: impotResultatOverride ? `Impôt sur les résultats (corrigé, au lieu de ${tauxImpotPct} % des commissions)` : `Impôt sur les résultats (${tauxImpotPct} % des commissions)`, value: `− ${fcfa(impotResultatRetenu)}` },
    { id: 'resultatNet', kind: 'total', label: 'RÉSULTAT NET (après IS)', value: fcfa(resultatNetApresIS), color: resultatNetApresIS < 0 ? 'var(--state-alarm)' : 'var(--state-ok)' },
  ]
  const detailCommercialRows = [
    { id: 'h1', kind: 'head', label: 'Ventes (chiffre d\'affaires)' },
    { id: 'venteCarb', label: 'Ventes carburant (prix de vente, brut)', value: fcfa(venteCarburant) },
    { id: 'venteGaz', label: 'Ventes gaz', value: fcfa(venteGaz) },
    { id: 'venteLub', label: 'Ventes lubrifiant', value: fcfa(venteLubrifiant) },
    { id: 'venteSup', label: 'Ventes supérette', value: fcfa(venteSuperette) },
    ...(autresProduits > 0 ? [{ id: 'autresProduits2', label: 'Autres produits', value: fcfa(autresProduits) }] : []),
    { id: 'ca', kind: 'subtotal', label: 'Chiffre d\'affaires', value: fcfa(chiffreAffaires) },
    { id: 'h2', kind: 'head', label: 'Achats' },
    { id: 'achatCarb', label: achatCarburantInclutNonRecu ? 'Achat carburant (commandé, y compris non reçu)' : 'Achat carburant (commandes réceptionnées)', value: fcfa(achatCarburantRetenu) },
    // Visible seulement quand la case est décochée : une fois le non-reçu inclus dans la ligne
    // du dessus, cette précision n'a plus d'objet (plus rien d'exclu à signaler). Même principe
    // pour gaz/lubrifiant/supérette ci-dessous — un seul interrupteur pour tous les pôles.
    ...(!achatCarburantInclutNonRecu && achatCarburantNonRecu > 0 ? [{ id: 'achatCarbNonRecu', label: 'dont commandé non encore reçu (en plus, hors total)', value: fcfa(achatCarburantNonRecu) }] : []),
    { id: 'achatGaz', label: achatCarburantInclutNonRecu ? 'Achats gaz (commandé, y compris non reçu)' : 'Achats gaz (livraisons réceptionnées)', value: fcfa(achatGazRetenu) },
    ...(!achatCarburantInclutNonRecu && achatGazNonRecu > 0 ? [{ id: 'achatGazNonRecu', label: 'dont commandé non encore reçu (en plus, hors total)', value: fcfa(achatGazNonRecu) }] : []),
    { id: 'achatLub', label: achatCarburantInclutNonRecu ? 'Achats lubrifiant (commandé, y compris non reçu)' : 'Achats lubrifiant (livraisons réceptionnées)', value: fcfa(achatLubrifiantRetenu) },
    ...(!achatCarburantInclutNonRecu && achatLubrifiantNonRecu > 0 ? [{ id: 'achatLubNonRecu', label: 'dont commandé non encore reçu (en plus, hors total)', value: fcfa(achatLubrifiantNonRecu) }] : []),
    { id: 'achatSup', label: achatCarburantInclutNonRecu ? 'Achats supérette (commandé, y compris non reçu)' : 'Achats supérette (livraisons réceptionnées)', value: fcfa(achatSuperetteRetenu) },
    ...(!achatCarburantInclutNonRecu && achatSuperetteNonRecu > 0 ? [{ id: 'achatSupNonRecu', label: 'dont commandé non encore reçu (en plus, hors total)', value: fcfa(achatSuperetteNonRecu) }] : []),
    ...(achatAutre > 0 ? [{ id: 'achatAutre', label: 'Autres achats', value: fcfa(achatAutre) }] : []),
    { id: 'totalAchats', kind: 'subtotal', label: 'Total achats', value: fcfa(totalAchats) },
    { id: 'marge', kind: 'total', label: 'MARGE COMMERCIALE (ventes − achats)', value: fcfa(margeCommerciale), color: margeCommerciale < 0 ? 'var(--state-alarm)' : 'var(--state-ok)' },
  ]

  // Seuil de rentabilité en litres : combien de litres de carburant faut-il vendre pour couvrir
  // les charges, les autres pôles restant à leur niveau actuel ? litres × marge = charges −
  // (autres produits). Marge EFFECTIVE (commCarb / litresActuels) plutôt que settings.marge_unitaire
  // fixe — une partie des litres est vendue à bon, à une marge réduite propre à la station
  // (stations.marge_bon, migration_v151) ; le ratio réellement observé ce mois reflète mieux le
  // mix bon/espèces de la station que la marge espèces seule.
  const litresActuels = sum('litres_carburant')
  const margeEffective = litresActuels > 0 ? commCarb / litresActuels : N(settings.marge_unitaire)
  // Seuil de rentabilité (en direct, pour le mois sélectionné) et sa moyenne sur les 3 derniers
  // mois clos : portés en SQL (fonction seuil_rentabilite_mois, migration_v199) — source unique
  // partagée avec la Prévision de commande, plutôt que cette formule dupliquée en JS ici (le
  // pattern de bug le plus coûteux de cette session : une même formule copiée dans plusieurs
  // fichiers, désynchronisée). Uniquement disponible pour un MOIS précis (pas une année
  // entière, où litresActuels/totCharges agrègent déjà 12 mois dont les seuils individuels ne
  // s'additionnent pas de façon significative) — absent du KPI en vue annuelle.
  const { litresSeuilRentabilite, seuilRentabiliteMoyen, seuilsMoisClosCount } = useSeuilRentabilite(stationId, mois)

  // Comparaison à la période précédente (mois précédent si un mois précis est sélectionné,
  // sinon année précédente) — repère les anomalies comme le ferait un comptable.
  const prevLabel = mois
    ? (() => { const [y, m] = mois.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}` })()
    : (annee ? String(Number(annee) - 1) : null)
  const prevInPeriod = (m) => prevLabel && (mois ? m === prevLabel : (m || '').startsWith(prevLabel))
  const Vprev = ventes.filter(v => prevInPeriod(v.mois))
  const sumPrev = (k) => Vprev.reduce((s, v) => s + N(v[k]), 0)
  const commCarbPrev = sumPrev('commission_carburant')
  const CRprev = commissionReelle.filter(c => prevInPeriod(c.mois))
  const commGazLubPrev = CRprev.reduce((s, c) => s + N(c.commission_gaz) + N(c.commission_lubrifiant), 0)
  const commSuperettePrev = settings.superette_commission_reelle ? supCommReelle(prevInPeriod) : sumPrev('ventes_superette') * N(settings.taux_superette) / 100
  const autoChargesPrev = autoChargesFor(prevInPeriod)
  const totAutoPrev = Object.values(autoChargesPrev).reduce((s, v) => s + v, 0)
  const chPprev = charges.filter(c => prevInPeriod(c.mois))
  const autresProduitsPrev = chPprev.filter(c => c.categorie === REVENU_CAT).reduce((s, c) => s + N(c.montant), 0)
  const totManuelPrev = chPprev.filter(c => c.categorie !== REVENU_CAT && c.categorie !== CAT_IMPOT_RESULTAT).reduce((s, c) => s + N(c.montant), 0)
  const perteMontantPrev = pertes.filter(p => prevInPeriod(p.mois)).reduce((s, p) => s + N(p.perte_montant), 0)
  const rembClientsPrev = rembClientsFor(prevInPeriod)
  const produitsPrev = commCarbPrev + commGazLubPrev + commSuperettePrev + autresProduitsPrev
  const totChargesPrev = totAutoPrev + totManuelPrev + perteMontantPrev - rembClientsPrev
  const resultatPrev = produitsPrev - totChargesPrev
  function cmp(curr, prev) {
    if (!prevLabel || !prev) return {}
    const pct = Math.round(100 * (curr - prev) / Math.abs(prev))
    return { delta: `${pct > 0 ? '+' : ''}${pct}%`, direction: curr === prev ? 'flat' : curr > prev ? 'up' : 'down' }
  }

  // Bilan simplifié : actif/passif CUMULÉS depuis la date d'ouverture (ou depuis le début des
  // données si aucune n'est définie) jusqu'à la fin de la période affichée — pas juste le flux
  // de la période, comme le compte de résultat ci-dessus.
  const periodeFinBilan = mois || (annee ? `${annee}-12` : null)
  // Le solde d'ouverture agit comme une vraie COUPURE : les mois avant sa date sont exclus des
  // cumuls (pas juste additionnés par-dessus tout l'historique) — utile pour repartir d'une
  // date à partir de laquelle les données sont fiables, sans que des mois antérieurs incomplets
  // ne polluent le bilan et le compte de résultat annuel.
  const ouvertureActive = ouverture && periodeFinBilan && ouverture.date_ouverture.slice(0, 7) <= periodeFinBilan
  const ouvertureMoisDebut = ouvertureActive ? ouverture.date_ouverture.slice(0, 7) : null
  const ouvertureMontant = ouvertureActive ? N(ouverture.montant) : 0
  const cashCumule = periodeFinBilan
    ? ventes.filter(v => v.mois <= periodeFinBilan && (!ouvertureMoisDebut || v.mois >= ouvertureMoisDebut)).reduce((s, v) => s + N(v.recettes_especes) - N(v.total_depense) - N(v.total_verse), 0)
    : 0
  const chargesAPayerCumule = periodeFinBilan
    ? charges.filter(c => c.categorie !== REVENU_CAT && c.statut !== 'paye' && c.mois <= periodeFinBilan && (!ouvertureMoisDebut || c.mois >= ouvertureMoisDebut)).reduce((s, c) => s + N(c.montant), 0)
    : 0
  const stockTotal = stockVal.reduce((s, v) => s + N(v.valeur), 0)
  // Stock carburant (cuves), valorisé au prix d'achat — absent de v_stock_valeur (gaz + lubrifiant
  // + supérette seulement), pourtant le plus gros poste de valeur d'une station.
  const stockCarburant = stockCuve.ess_stock * N(settings.essence_pa || 705) + stockCuve.gas_stock * N(settings.gasoil_pa || 730)
  // Commandes en cours (lancées/partielles) : valeur engagée pas encore convertie en stock —
  // sans cette ligne, l'argent "disparaît" du bilan entre le lancement d'une commande (les bons
  // en cours diminuent aussitôt) et sa réception (le stock augmente). Seule la part RESTANTE
  // (non encore reçue) compte ici, pour ne pas doubler ce qui est déjà dans le stock ci-dessus.
  const commandesEnCoursValeur = commandesEnCours.reduce((s, o) => {
    const commande = N(o.quantite_commandee)
    if (commande <= 0) return s
    const deja = N(receptionsTotaux[o.id])
    const reste = Math.max(commande - deja, 0)
    const montantTotal = (o.categorie || 'carburant') === 'carburant' ? N(o.bons_base) + N(o.cheque_montant) : N(o.montant_paiement)
    return s + montantTotal * (reste / commande)
  }, 0)
  const soldeBancaireActuel = N(compteBancaire?.solde_actuel)
  // NCE gaz promo dues au fournisseur (migration_v165) — dépôt-vente, pas encore réglées à ce
  // jour (peu importe le mois de réception, comme chargesAPayerCumule).
  const gazPromoNceAPayer = gazPromoReceptions.filter(r => r.statut === 'a_regler').reduce((s, r) => s + N(r.montant_retour_fournisseur), 0)
  const totalActif = stockTotal + stockCarburant + commandesEnCoursValeur + bonsRestant + soldeClients + cashCumule + ouvertureMontant + soldeBancaireActuel
  const totalPassif = chargesAPayerCumule + gazPromoNceAPayer
  const situationNette = totalActif - totalPassif

  const isLocked = mois && locked.has(mois)

  const flash = (m) => { setMsg(m); setErr(''); setTimeout(() => setMsg(''), 2500) }

  async function handleChargePhoto(file) {
    if (!file || !stationId || !mois) return
    setNcPhotoBusy(true)
    try {
      const path = await uploadEvidence(supabase, BORDEREAUX_BUCKET, `${stationId}/charges/${mois}`, file)
      setNc(p => ({ ...p, photo_path: path }))
    } catch (e) { setErr(`Échec de l'envoi de la photo : ${e.message || e}. Vérifiez votre connexion et réessayez.`) }
    finally { setNcPhotoBusy(false) }
  }
  async function addCharge(e) {
    e.preventDefault(); setErr('')
    if (!mois) { setErr('Choisissez un mois précis pour saisir une charge.'); return }
    if (locked.has(mois)) { setErr('Ce mois est verrouillé — déverrouille-le pour ajouter une charge.'); return }
    if (!nc.montant) return
    const { error } = await supabase.from('charges').insert({
      station_id: stationId, mois, categorie: nc.categorie, montant: Number(nc.montant), note: nc.note || null,
      statut: nc.statut, date_paiement: nc.statut === 'paye' ? (nc.date_paiement || today()) : null,
      code_comptable: nc.code_comptable || null, photo_path: nc.photo_path || null, created_by: session.user.id })
    if (error) setErr(error.message); else { setNc(blankCharge()); flash('Charge ajoutée'); load() }
  }
  async function delCharge(c) {
    if (locked.has(c.mois)) { setErr('Ce mois est verrouillé.'); return }
    await supabase.from('charges').delete().eq('id', c.id); load()
  }
  // Validation du loyer (station sous contrat) par un supérieur (manage_finance) : reprend
  // ou corrige le montant déclaré par le gérant, l'enregistre comme Charges fixes LOYER —
  // dès lors cette ligne remplace l'estimation calculée dans le résultat (voir loyerRetenu).
  async function validerLoyer() {
    setErr('')
    if (!mois) { setErr('Choisissez un mois précis pour valider le loyer.'); return }
    if (locked.has(mois)) { setErr('Ce mois est verrouillé — déverrouille-le pour valider le loyer.'); return }
    const montant = N(loyerValideInput) || N(autoCharges.LOYER) || loyerAuto
    if (!montant) return
    const { error } = await supabase.from('charges').insert({
      station_id: stationId, mois, categorie: 'LOYER', montant, statut: 'a_payer', created_by: session.user.id,
      note: 'Loyer validé (déclaré par le gérant, repris ou corrigé par le supérieur)',
    })
    if (error) setErr(error.message); else { setLoyerValideInput(''); flash('Loyer validé'); load() }
  }
  async function togglePaye(c) {
    if (locked.has(c.mois)) { setErr('Ce mois est verrouillé.'); return }
    const nextStatut = c.statut === 'paye' ? 'a_payer' : 'paye'
    const { error } = await supabase.from('charges').update({ statut: nextStatut, date_paiement: nextStatut === 'paye' ? today() : null }).eq('id', c.id)
    if (error) setErr(error.message); else load()
  }
  async function toggleLock() {
    if (!mois) return
    if (isLocked) {
      await supabase.from('finance_periodes_verrouillees').delete().eq('station_id', stationId).eq('mois', mois)
      flash('Mois déverrouillé')
    } else {
      const { error } = await supabase.from('finance_periodes_verrouillees').insert({ station_id: stationId, mois, verrouille_by: session.user.id })
      if (error) { setErr(error.message); return }
      flash('Mois verrouillé')
    }
    load()
  }
  function openOuvertureForm() {
    setOuvertureForm(ouverture
      ? { montant: String(ouverture.montant), date_ouverture: ouverture.date_ouverture, note: ouverture.note || '' }
      : { montant: '', date_ouverture: today(), note: '' })
    setEditOuverture(true)
  }
  async function saveOuverture(e) {
    e.preventDefault(); setErr('')
    if (!ouvertureForm.date_ouverture) { setErr("Renseignez la date d'ouverture."); return }
    const { error } = await supabase.from('finance_soldes_ouverture').upsert({
      station_id: stationId, date_ouverture: ouvertureForm.date_ouverture, montant: Number(ouvertureForm.montant) || 0,
      note: ouvertureForm.note || null, created_by: session.user.id, updated_at: new Date().toISOString(),
    }, { onConflict: 'station_id' })
    if (error) setErr(error.message); else { setEditOuverture(false); flash("Solde d'ouverture enregistré"); load() }
  }
  function openBonReconForm() {
    setBonReconForm(bonRecon ? { montant_direction: String(bonRecon.montant_direction), note: bonRecon.note || '' } : { montant_direction: '', note: '' })
    setEditBonRecon(true)
  }
  async function saveBonRecon(e) {
    e.preventDefault(); setErr('')
    if (!mois) return
    const { error } = await supabase.from('finance_bons_reconciliation').upsert({
      station_id: stationId, mois, montant_direction: Number(bonReconForm.montant_direction) || 0,
      note: bonReconForm.note || null, created_by: session.user.id, updated_at: new Date().toISOString(),
    }, { onConflict: 'station_id,mois' })
    if (error) setErr(error.message); else { setEditBonRecon(false); flash('Rapprochement des bons enregistré'); load() }
  }
  function openSoldeBanqueForm() {
    setSoldeBanqueForm(soldeBanque
      ? { montant: String(soldeBanque.montant), date_solde: soldeBanque.date_solde, note: soldeBanque.note || '' }
      : { montant: '', date_solde: today(), note: '' })
    setEditSoldeBanque(true)
  }
  async function saveSoldeBanque(e) {
    e.preventDefault(); setErr('')
    if (!soldeBanqueForm.date_solde) { setErr('Renseignez la date du solde.'); return }
    const { error } = await supabase.from('compte_bancaire_solde_initial').upsert({
      station_id: stationId, date_solde: soldeBanqueForm.date_solde, montant: Number(soldeBanqueForm.montant) || 0,
      note: soldeBanqueForm.note || null, created_by: session.user.id, updated_at: new Date().toISOString(),
    }, { onConflict: 'station_id' })
    if (error) setErr(error.message); else { setEditSoldeBanque(false); flash('Solde bancaire initial enregistré'); load() }
  }
  async function delMouvementBanque(m) {
    await supabase.from('compte_bancaire_mouvements').delete().eq('id', m.id); load()
  }
  // proposer : copier les charges récurrentes du mois précédent
  async function reporterMoisPrecedent() {
    if (!mois) return
    if (locked.has(mois)) { setErr('Ce mois est verrouillé.'); return }
    const [y, m] = mois.split('-').map(Number)
    const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
    const prevRows = charges.filter(c => c.mois === prev && c.categorie !== REVENU_CAT && c.categorie !== 'PERTE_VENTE_CARBURANT' && c.categorie !== CAT_IMPOT_RESULTAT)
    if (!prevRows.length) { setErr(`Aucune charge sur ${prev} à reporter.`); return }
    const rows = prevRows.map(c => ({
      station_id: stationId, mois, categorie: c.categorie, montant: c.montant, note: 'proposé (report ' + prev + ')',
      code_comptable: c.code_comptable || null, statut: 'a_payer', created_by: session.user.id }))
    const { error } = await supabase.from('charges').insert(rows)
    if (error) setErr(error.message); else { flash(`${rows.length} charge(s) reportée(s) de ${prev}`); load() }
  }

  function exportCompteResultat() {
    const columns = [['Poste', 'poste'], ['Montant', 'montant']]
    const data = [
      { poste: 'Commission carburant', montant: Math.round(commCarb) },
      { poste: 'Commission gaz + lubrifiant (prix vente − prix achat)', montant: Math.round(commGazLub) },
      { poste: settings.superette_commission_reelle ? 'Commission supérette (prix vente − prix achat)' : `Commission supérette (${settings.taux_superette}%)`, montant: Math.round(commSuperette) },
      { poste: 'Autres produits', montant: Math.round(autresProduits) },
      { poste: '= PRODUITS', montant: Math.round(produits) },
      { poste: 'SBEE (auto)', montant: Math.round(N(autoCharges.SBEE)) },
      { poste: 'SONEB (auto)', montant: Math.round(N(autoCharges.SONEB)) },
      { poste: 'Carburant / déplacement (auto)', montant: Math.round(N(autoCharges.CARBURANT)) },
      { poste: 'Autres dépenses (auto — loyer, etc.)', montant: Math.round(N(autoCharges.AUTRE)) },
      { poste: 'Pertes livraison (auto)', montant: Math.round(perteMontant) },
      { poste: 'Charges fixes', montant: Math.round(totManuel) },
      { poste: '= CHARGES', montant: Math.round(totCharges) },
      { poste: 'RÉSULTAT', montant: Math.round(resultat) },
      { poste: "Impôt sur les résultats" + (impotResultatOverride ? ' (corrigé)' : ` (${tauxImpotPct}% des commissions)`), montant: -Math.round(impotResultatRetenu) },
      { poste: 'RÉSULTAT NET (après IS)', montant: Math.round(resultatNetApresIS) },
    ]
    exportRowsToCsv(`compte-resultat-${mois || annee}.csv`, columns, data)
  }
  function exportChargesFixes() {
    const columns = [['Mois', 'mois'], ['Catégorie', 'categorie'], ['Code comptable', 'code'], ['Statut', 'statut'],
      ['Date paiement', 'date_paiement'], ['Montant', 'montant'], ['Note', 'note'], ['Saisi par', 'par'], ['Le', 'le']]
    const data = chP.map(c => ({
      mois: c.mois, categorie: c.categorie === REVENU_CAT ? 'Autres produits' : c.categorie, code: c.code_comptable || '',
      statut: c.statut === 'paye' ? 'Payé' : 'À payer', date_paiement: c.date_paiement || '',
      montant: Math.round(N(c.montant)), note: c.note || '', par: profiles[c.created_by] || '', le: c.created_at ? frDate(c.created_at) : '',
    }))
    exportRowsToCsv(`charges-fixes-${mois || annee}.csv`, columns, data)
  }


  const chargesColumns = [
    { key: 'mois', header: 'Mois' },
    { key: 'categorie', header: 'Catégorie', render: c => `${c.categorie === REVENU_CAT ? 'Autres produits' : c.categorie.replace(/_/g, ' ')}${c.note ? ` · ${c.note}` : ''}` },
    { key: 'code_comptable', header: 'Code', muted: true, render: c => c.code_comptable || '—' },
    { key: 'statut', header: 'Statut', render: c => c.categorie === REVENU_CAT ? '—' : (
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-2)' }}>
        <Badge tone={c.statut === 'paye' ? 'ok' : 'idle'}>{c.statut === 'paye' ? `Payé${c.date_paiement ? ' ' + frDate(c.date_paiement) : ''}` : 'À payer'}</Badge>
        {can('manage_finance') && <Button size="sm" onClick={() => togglePaye(c)} disabled={locked.has(c.mois)}>{c.statut === 'paye' ? 'Marquer à payer' : 'Marquer payé'}</Button>}
      </div>) },
    { key: 'photo', header: 'Justif.', render: c => c.photo_path ? <PhotoLink path={c.photo_path}>Voir</PhotoLink> : <span style={{ color: 'var(--text-muted)' }}>—</span> },
    { key: 'par', header: 'Saisi par', muted: true, render: c => <span title={c.created_at ? frDate(c.created_at) : ''}>{profiles[c.created_by] || '—'}</span> },
    { key: 'montant', header: 'Montant', numeric: true, align: 'right', render: c => <span style={{ color: c.categorie === REVENU_CAT ? 'var(--state-ok)' : 'inherit' }}>{fcfa(c.montant)}</span> },
    { key: 'actions', header: '', align: 'right', render: c => can('manage_finance') && <Button size="sm" tone="danger" onClick={() => delCharge(c)} disabled={locked.has(c.mois)}>Suppr.</Button> },
  ]

  // Dépenses déclarées (saisie quotidienne, table expenses) de la période — à côté des
  // charges fixes (ci-dessus) pour voir TOUTES les charges du mois au même endroit, chacune
  // avec son justificatif. Contrairement aux charges fixes, pas de CRUD ici : ces lignes se
  // modifient depuis la saisie du jour (Submit.jsx), ce panneau n'est qu'une vue de contrôle.
  const expP = [...expenses].filter(e => inPeriod((e.report_date || '').slice(0, 7))).sort((a, b) => (b.report_date || '').localeCompare(a.report_date || ''))
  // Regroupées par catégorie (SBEE, SONEB, SUPERETTE, CARBURANT, AUTRE, LOYER...) — chaque
  // dépense a exactement une catégorie, pas d'explosion nécessaire (contrairement au pôle).
  const expParCategorie = {}
  for (const e of expP) (expParCategorie[e.categorie] = expParCategorie[e.categorie] || []).push(e)
  const categoriesAffichees = Object.keys(expParCategorie).sort()
  const expDeclareesColumns = [
    { key: 'report_date', header: 'Date', render: e => frDate(e.report_date) },
    { key: 'motif', header: 'Motif', muted: true, render: e => e.motif || '—' },
    { key: 'photo', header: 'Justif.', render: e => e.photo_path ? <PhotoLink path={e.photo_path}>Voir</PhotoLink> : <span style={{ color: 'var(--text-muted)' }}>—</span> },
    { key: 'par', header: 'Saisi par', muted: true, render: e => profiles[e.created_by] || '—' },
    { key: 'montant', header: 'Montant', numeric: true, align: 'right', render: e => fcfa(e.montant) },
  ]

  // Compte de résultat annuel ventilé par mois — pivot type "grand livre", lourd (12 × tout
  // recalculé) donc replié par défaut et calculé seulement si ouvert.
  const LEDGER_LINES = [
    { key: 'commCarb', label: 'Commission carburant' },
    { key: 'commGL', label: 'Commission gaz + lubrifiant' },
    { key: 'commSup', label: 'Commission supérette' },
    { key: 'autresProduits', label: 'Autres produits' },
    { key: 'produits', label: '= PRODUITS', bold: true },
    { key: 'sbee', label: 'SBEE (auto)' },
    { key: 'carbDepl', label: 'Carburant / déplacement (auto)' },
    { key: 'rembClients', label: 'Remboursements clients à crédit reçus' },
    { key: 'pertes', label: 'Pertes livraison (auto)' },
    { key: 'chargesFixes', label: 'Charges fixes' },
    { key: 'charges', label: '= CHARGES', bold: true },
    { key: 'resultat', label: 'RÉSULTAT', bold: true },
  ]
  function monthMetrics(m) {
    const Vm = ventes.filter(v => v.mois === m)
    const s = (k) => Vm.reduce((sum, v) => sum + N(v[k]), 0)
    const cCarb = s('commission_carburant')
    const CRm = commissionReelle.filter(c => c.mois === m)
    const cGL = CRm.reduce((sum, c) => sum + N(c.commission_gaz) + N(c.commission_lubrifiant), 0)
    const cSup = settings.superette_commission_reelle ? supCommReelle(em => em === m) : s('ventes_superette') * N(settings.taux_superette) / 100
    const auto = autoChargesFor(em => em === m)
    const totA = Object.values(auto).reduce((sum, v) => sum + v, 0)
    const cM = charges.filter(c => c.mois === m)
    const autresP = cM.filter(c => c.categorie === REVENU_CAT).reduce((sum, c) => sum + N(c.montant), 0)
    const totMan = cM.filter(c => c.categorie !== REVENU_CAT).reduce((sum, c) => sum + N(c.montant), 0)
    const pertesM = pertes.filter(p => p.mois === m).reduce((sum, p) => sum + N(p.perte_montant), 0)
    const rembM = rembClientsFor(em => em === m)
    const prod = cCarb + cGL + cSup + autresP
    const tot = totA + totMan + pertesM - rembM
    return { commCarb: cCarb, commGL: cGL, commSup: cSup, autresProduits: autresP, sbee: N(auto.SBEE), carbDepl: N(auto.CARBURANT), pertes: pertesM, rembClients: rembM, chargesFixes: totMan, produits: prod, charges: tot, resultat: prod - tot }
  }
  const yearMonths = annee ? MONTHS.map(m => `${annee}-${m}`) : []
  // Mois exclus (avant la date d'ouverture, si définie) : null plutôt que calculés, pour ne
  // pas mélanger des données jugées incomplètes dans le Total avec celles jugées fiables.
  const monthly = openAnnuel ? yearMonths.map(m => (ouvertureMoisDebut && m < ouvertureMoisDebut) ? null : monthMetrics(m)) : []
  const annualColumns = [
    { key: 'label', header: 'Poste' },
    ...MONTHS.map((m, i) => ({ key: m, header: ML[m], numeric: true, align: 'right', render: row => monthly[i] == null ? <span style={{ color: 'var(--text-muted)' }}>—</span> : fcfa(monthly[i][row.key] ?? 0) })),
    { key: 'total', header: 'Total', numeric: true, align: 'right', render: row => <b>{fcfa(monthly.reduce((s, mm) => s + (mm ? N(mm[row.key]) : 0), 0))}</b> },
  ]
  const annualRows = LEDGER_LINES.map(l => ({ id: l.key, label: l.bold ? <b>{l.label}</b> : l.label, key: l.key }))

  // Résumé en clair, pour quelqu'un qui ne connaît pas la compta : l'essentiel des chiffres
  // déjà calculés ci-dessus, mis en phrases, + des pistes concrètes pour le mois suivant.
  // Purement dérivé des données existantes (pas d'IA/appel externe) — mêmes seuils que les KPIs.
  function genererResume() {
    const periode = mois ? `en ${ML[mois.slice(5, 7)]} ${mois.slice(0, 4)}` : `sur l'année ${annee}`
    const lignes = []

    if (resultat > 0) lignes.push(`La station a fait un bénéfice de ${fcfa(resultat)} ${periode}.`)
    else if (resultat < 0) lignes.push(`La station est en perte de ${fcfa(Math.abs(resultat))} ${periode}.`)
    else lignes.push(`La station est à l'équilibre ${periode} : ni gain ni perte.`)

    if (prevLabel && resultatPrev != null) {
      const diff = resultat - resultatPrev
      if (Math.abs(diff) > 1000) {
        lignes.push(diff > 0
          ? `C'est mieux que la période précédente, +${fcfa(diff)}.`
          : `C'est moins bien que la période précédente, ${fcfa(diff)}.`)
      } else {
        lignes.push("C'est stable par rapport à la période précédente.")
      }
    }

    const poles = [
      { nom: 'le carburant', montant: commCarb },
      { nom: 'le gaz et le lubrifiant', montant: commGazLub },
      { nom: 'la supérette', montant: commSuperette },
    ].sort((a, b) => b.montant - a.montant)
    if (poles[0].montant > 0) lignes.push(`La plus grosse partie des revenus vient de ${poles[0].nom} (${fcfa(poles[0].montant)}).`)

    if (totCharges > 0) lignes.push(`Les charges (tout ce qui a été dépensé) s'élèvent à ${fcfa(totCharges)}.`)
    if (perteMontant > 1000) lignes.push(`Sur ce total, ${fcfa(perteMontant)} viennent de carburant manquant à la livraison (pertes).`)
    if (chargesAPayer > 0) lignes.push(`Il reste ${fcfa(chargesAPayer)} de charges pas encore payées.`)

    if (litresSeuilRentabilite != null) {
      const ecartLitres = Math.round(litresSeuilRentabilite - litresActuels)
      lignes.push(ecartLitres > 0
        ? `Pour couvrir toutes les charges (si elles restent stables), il faut vendre au moins ${Math.round(litresSeuilRentabilite).toLocaleString('fr-FR')} L de carburant — soit ${ecartLitres.toLocaleString('fr-FR')} L de plus que les ${Math.round(litresActuels).toLocaleString('fr-FR')} L déjà vendus.`
        : `Les ${Math.round(litresActuels).toLocaleString('fr-FR')} L de carburant déjà vendus suffisent à couvrir toutes les charges (il en fallait ${Math.round(litresSeuilRentabilite).toLocaleString('fr-FR')} L).`)
    }

    const conseils = []
    if (resultat < 0) conseils.push('réduire les charges ou augmenter les ventes pour repasser en bénéfice')
    if (perteMontant > 1000) conseils.push('vérifier avec le gérant pourquoi les livraisons de carburant arrivent incomplètes — ça coûte cher')
    if (chargesAPayer > 0) conseils.push('prévoir de régler les charges encore impayées')
    const plusFaible = poles[poles.length - 1]
    if (poles[0].montant > 0 && plusFaible.montant < poles[0].montant * 0.3) conseils.push(`essayer de développer ${plusFaible.nom}, qui rapporte peu comparé aux autres`)
    lignes.push(conseils.length ? `Pour le mois prochain : ${conseils.join(' ; ')}.` : "Rien d'alarmant : continue sur cette lancée le mois prochain.")

    return lignes
  }
  const resume = genererResume()

  // Export PDF du mois sélectionné — fusion de l'ancienne page Rapport mensuel (RapportMensuel.jsx,
  // supprimée) dans Point financier : même interface, deux fois, n'avait pas de raison d'exister.
  // Réutilise toutes les valeurs déjà calculées ci-dessus pour le mois en cours (commCarb,
  // totCharges, resultat, bilan…) — seul gapVerse/resultatAjuste et la liste d'alertes ne sont
  // pas déjà chargés ici (Point financier ne suit pas le manque à verser par pôle au quotidien,
  // contrairement à Dashboard.jsx), donc allés chercher à la demande, uniquement à l'export.
  async function exportRapportPDF() {
    if (!mois) { setErr('Choisissez un mois précis (pas une année entière) pour exporter le rapport.'); return }
    setExportBusy(true); setErr('')
    try {
      const from = `${mois}-01`, to = lastDayOfMonth(mois)
      const [recon, alertes] = await Promise.all([
        supabase.from('v_pole_recon_jour').select('*').eq('station_id', stationId).gte('report_date', from).lte('report_date', to).order('report_date', { ascending: false }).limit(5000),
        supabase.from('v_alerts').select('type,gravite').eq('station_id', stationId).gte('report_date', from).lte('report_date', to),
      ])
      const manqueByPole = { carburant: 0, gaz_lub: 0, superette: 0 }
      for (const g of (recon.data || [])) {
        if (!(g.pole_groupe in manqueByPole)) continue
        if (N(g.nb_cloture) > 0 && g.recette_cloture != null) manqueByPole[g.pole_groupe] += N(g.recette_cloture) - N(g.verse)
        else if (!g.couvert) manqueByPole[g.pole_groupe] += N(g.espece)
      }
      let depSuperette = 0, depGeneral = 0
      for (const e of expenses) {
        if ((e.report_date || '').slice(0, 7) !== mois) continue
        if (e.categorie === 'SUPERETTE') depSuperette += N(e.montant)
        else if (e.categorie !== 'CARBURANT') depGeneral += N(e.montant)
      }
      const gapVerse = (manqueByPole.carburant - depGeneral) + manqueByPole.gaz_lub + (manqueByPole.superette - depSuperette)
      const resultatAjuste = resultat - gapVerse
      const alertesHaute = (alertes.data || []).filter(a => a.gravite === 'haute').length

      const label = `${MOIS_LABEL_PLEIN[mois.slice(5, 7)]} ${mois.slice(0, 4)}`
      const resumeExport = []
      if (resultat > 0) resumeExport.push(`La station a fait un bénéfice de ${fcfa(resultat)} en ${label}.`)
      else if (resultat < 0) resumeExport.push(`La station est en perte de ${fcfa(Math.abs(resultat))} en ${label}.`)
      else resumeExport.push(`La station est à l'équilibre en ${label} : ni gain ni perte.`)
      if (gapVerse > 0) resumeExport.push(`En comptant le manque à verser (${fcfa(gapVerse)}) comme une charge, le résultat ajusté tombe à ${fcfa(resultatAjuste)}.`)
      const poles = [{ name: 'Carburant', value: commCarb }, { name: 'Gaz + Lubrifiant', value: commGazLub }, { name: 'Supérette', value: commSuperette }].sort((a, b) => b.value - a.value)
      if (poles[0].value > 0) resumeExport.push(`La plus grosse partie des revenus vient de ${poles[0].name} (${fcfa(poles[0].value)}).`)
      if (totCharges > 0) resumeExport.push(`Les charges du mois s'élèvent à ${fcfa(totCharges)}.`)
      if (perteMontant > 1000) resumeExport.push(`Sur ce total, ${fcfa(perteMontant)} viennent de carburant manquant à la livraison (pertes).`)
      if (chargesAPayer > 0) resumeExport.push(`Il reste ${fcfa(chargesAPayer)} de charges pas encore payées.`)
      if (alertesHaute > 0) resumeExport.push(`${alertesHaute} alerte(s) de gravité haute ont été détectées ce mois.`)

      const conseils = []
      if (gapVerse > 0) conseils.push(`relancer le recouvrement du manque à verser (${fcfa(gapVerse)}) auprès du gérant — c'est de l'argent dû à la station, pas encore remis`)
      if (resultat < 0) conseils.push('réduire les charges ou augmenter les ventes pour repasser en bénéfice')
      if (perteMontant > 1000) conseils.push('vérifier avec le gérant pourquoi les livraisons de carburant arrivent incomplètes — ça coûte cher')
      if (chargesAPayer > 0) conseils.push('prévoir de régler les charges fixes encore impayées')
      if (alertesHaute > 0) conseils.push('traiter les alertes de gravité haute du mois (voir la page Alertes)')
      if (!conseils.length) conseils.push("Rien d'alarmant : continue sur cette lancée le mois prochain.")

      setRapportExport({
        moisLabel: label, genereLe: today(), bilanAu: periodeFinBilan,
        commCarb, commGazLub, commSuperette, autresProduits, produits,
        autoCharges: totAuto, perteMontant, totManuel, totCharges, resultat,
        gapVerse, resultatAjuste, chargesAPayer,
        stockTotal, stockCarburant, bonsRestant, cashCumule,
        totalActif, totalPassif, situationNette, chargesAPayerCumule,
        resume: resumeExport, conseils,
      })
    } catch (e) { setErr(e.message || String(e)) }
    finally { setExportBusy(false) }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-6)' }}>
      {msg && <AlertBanner tone="ok" title="Succès">{msg}</AlertBanner>}
      {err && <AlertBanner tone="alarm" title="Erreur">{err}</AlertBanner>}

      <Panel title="Point financier" bodyStyle={{ display: 'none' }} actions={
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--sp-3)', paddingBottom: 'var(--gutter-panel)' }}>
          <PeriodPicker multiple={false} years={[annee]} months={mois ? [mois.slice(5, 7)] : []}
            setYears={ys => { setAnnee(ys[0] || annee); setMois('') }}
            setMonths={ms => setMois(ms.length ? `${annee}-${ms[0]}` : '')}
            availableYears={annees} />
          {mois && can('manage_finance') && <Button size="sm" tone={isLocked ? 'danger' : 'outline'} onClick={toggleLock}>{isLocked ? 'Déverrouiller le mois' : 'Verrouiller le mois'}</Button>}
          {mois && <Button size="sm" tone="primary" disabled={exportBusy} onClick={exportRapportPDF}>{exportBusy ? 'Préparation…' : 'Exporter le rapport (PDF)'}</Button>}
        </div>
      } />

      {isLocked && (
        <AlertBanner tone="info" title="Mois verrouillé">
          Ce mois a été clôturé — aucune charge fixe ne peut y être ajoutée, modifiée ou supprimée tant qu'il n'est pas déverrouillé.
        </AlertBanner>
      )}

      {/* Le loyer peut exister par 2 chemins distincts pour la même réalité : dépense du jour
          (catégorie LOYER) ou charge fixe mensuelle (saisie manuelle). Si les deux existent le
          même mois, c'est très probablement un double comptage plutôt que deux loyers réels —
          signalé par l'utilisateur, pas bloqué, juste un avertissement pour vérifier lequel
          des montants est le bon avant de clôturer le mois. Sans objet pour une station sous
          contrat de loyer : là, le calcul automatique + la validation par le supérieur
          (bandeau "Loyer à valider" dans l'onglet Charges) remplacent ce mécanisme. */}
      {mois && !loyerSousContrat && (() => {
        const loyerDepense = N(autoCharges.LOYER)
        const loyerFixeManuel = chP.filter(c => c.categorie === 'LOYER').reduce((s, c) => s + N(c.montant), 0)
        const sources = [
          loyerDepense > 0 && `dépenses du jour : ${fcfa(loyerDepense)}`,
          loyerFixeManuel > 0 && `charges fixes (saisie manuelle) : ${fcfa(loyerFixeManuel)}`,
        ].filter(Boolean)
        if (sources.length < 2) return null
        return (
          <AlertBanner tone="warn" title="Loyer saisi par plusieurs chemins ce mois-ci ?">
            {sources.join(' — ')}. Tous comptent dans le résultat ci-dessous — vérifiez avec le gérant lequel des montants est le bon avant de clôturer le mois.
          </AlertBanner>
        )
      })()}

      {vueConsolidee && (
        <Panel title="Point financier consolidé — toutes les stations" status="accent">
          {consolideRows.length ? (() => {
            const produitsTot = consolideRows.reduce((s, r) => s + r.produits, 0)
            const chargesTot = consolideRows.reduce((s, r) => s + r.totCharges, 0)
            const resultatTot = produitsTot - chargesTot
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'var(--sp-4)' }}>
                  <Kpi label="Produits (commissions)" value={fcfa(produitsTot)} />
                  <Kpi label="Charges totales" value={fcfa(chargesTot)} />
                  <Kpi label="Résultat (avant IS)" value={fcfa(resultatTot)} status={resultatTot < 0 ? 'alarm' : 'ok'} />
                  {tresorerieConsolidee != null && <Kpi label="Trésorerie bancaire" value={fcfa(tresorerieConsolidee)} sub="solde actuel, toutes stations" />}
                </div>
                <DataTable columns={[
                  { key: 'station', header: 'Station' },
                  { key: 'produits', header: 'Produits', numeric: true, align: 'right', render: r => fcfa(r.produits) },
                  { key: 'totCharges', header: 'Charges', numeric: true, align: 'right', render: r => fcfa(r.totCharges) },
                  { key: 'resultat', header: 'Résultat (avant IS)', numeric: true, align: 'right', render: r => <span style={{ color: r.resultat < 0 ? 'var(--state-alarm)' : 'var(--text-body)' }}>{fcfa(r.resultat)}</span> },
                ]} rows={consolideRows.map(r => ({ ...r, id: r.station_id, station: stations.find(s => s.id === r.station_id)?.nom || r.station_id }))} />
              </div>
            )
          })() : <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>Chargement…</p>}
        </Panel>
      )}

      <Tabs items={TABS} value={tab} onChange={setTab} />

      {tab === 'apercu' && <>
      <Panel title="En clair" meta={mois || annee} status={resultat < 0 ? 'alarm' : 'ok'}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
          {resume.map((ligne, i) => (
            <p key={i} style={{ font: i === resume.length - 1 ? 'var(--fw-semibold) 15px/1.5 var(--font-ui)' : '400 15px/1.5 var(--font-ui)', color: 'var(--text-body)', margin: 0 }}>{ligne}</p>
          ))}
        </div>
      </Panel>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'var(--sp-4)' }}>
        <Kpi label="Litres carburant" value={Math.round(sum('litres_carburant')).toLocaleString('fr-FR')} unit="L" />
        {(litresSeuilRentabilite != null || seuilRentabiliteMoyen != null) && (
          <Kpi label="Seuil de rentabilité"
            value={Math.round(litresSeuilRentabilite ?? seuilRentabiliteMoyen).toLocaleString('fr-FR')} unit="L"
            sub={litresSeuilRentabilite != null && seuilRentabiliteMoyen != null
              ? `litres à vendre pour couvrir les charges — moyenne ${Math.round(seuilRentabiliteMoyen).toLocaleString('fr-FR')} L sur ${seuilsMoisClosCount} derniers mois clos`
              : litresSeuilRentabilite != null ? 'litres de carburant à vendre pour couvrir les charges'
              : `moyenne des ${seuilsMoisClosCount} derniers mois clos — référence stable`}
            status={litresSeuilRentabilite != null ? (litresActuels >= litresSeuilRentabilite ? 'ok' : 'warn') : undefined} />
        )}
        {sum('recettes_mobile_money') > 0 && (
          <Kpi label="Mobile money" value={fcfa(sum('recettes_mobile_money'))} sub="hors espèces — circuit de dépôt séparé" />
        )}
        <KpiClicable ouvert={chargesOuvert} onToggle={() => setChargesOuvert(v => !v)}
          label="Total charges" value={fcfa(totCharges)}
          sub={chargesAPayer > 0 ? `dont ${fcfa(chargesAPayer)} à payer — cliquer pour l'évolution` : "tout payé — cliquer pour l'évolution"}
          status={chargesAPayer > 0 ? 'warn' : 'ok'} {...cmp(totCharges, totChargesPrev)} />
        <KpiClicable ouvert={resultatOuvert} onToggle={() => setResultatOuvert(v => !v)}
          label="RÉSULTAT" value={fcfa(resultat)} status={resultat < 0 ? 'alarm' : 'ok'}
          sub={resultatOuvert ? 'cliquer pour fermer le graphe' : "cliquer pour voir l'évolution"} {...cmp(resultat, resultatPrev)} />
        <KpiClicable ouvert={fondsRoulementOuvert} onToggle={() => setFondsRoulementOuvert(v => !v)}
          label="Fonds de roulement" value={fcfa(situationNette)}
          sub={fondsRoulementOuvert ? 'actif circulant − passif circulant, à ce jour — cliquer pour fermer le graphe' : "actif circulant − passif circulant, à ce jour — cliquer pour voir l'évolution"}
          status={situationNette < 0 ? 'alarm' : 'ok'} />
      </div>

      {chargesOuvert && (
        <Panel title="Évolution des charges" meta="12 derniers mois">
          <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
            Total des charges du mois (même chiffre que la tuile "Total charges" ci-dessus). Le dernier point est le mois en cours, pas encore terminé.
          </p>
          {resultatHisto.length > 0 ? (
            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer>
                <LineChart data={resultatHisto} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <XAxis dataKey="mois" fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} />
                  <YAxis fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} width={64} tickFormatter={v => fcfa(v)} />
                  <Tooltip contentStyle={{ background: 'var(--surface-panel)', border: 0, borderRadius: 'var(--radius-1)', boxShadow: 'var(--shadow-pop)', font: '13px var(--font-ui)' }}
                    formatter={v => fcfa(v)} />
                  <Line type="monotone" dataKey="charges" name="Charges" stroke="var(--rouge)" strokeWidth={2.5}
                    dot={{ r: 4, fill: 'var(--rouge)' }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <PanelEmpty icon="trending-up" label="Pas encore assez d'historique pour un graphe" />}
        </Panel>
      )}

      {resultatOuvert && (
        <Panel title="Évolution du résultat" meta="12 derniers mois">
          <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
            Bénéfice (ou perte) du mois, calculé comme le Compte de résultat ci-dessous. Le dernier point est le mois en cours, pas encore terminé — il bougera encore d'ici la fin du mois.
          </p>
          {resultatHisto.length > 0 ? (
            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer>
                <LineChart data={resultatHisto} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <XAxis dataKey="mois" fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} />
                  <YAxis fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} width={64} tickFormatter={v => fcfa(v)} />
                  <Tooltip contentStyle={{ background: 'var(--surface-panel)', border: 0, borderRadius: 'var(--radius-1)', boxShadow: 'var(--shadow-pop)', font: '13px var(--font-ui)' }}
                    formatter={v => fcfa(v)} />
                  <ReferenceLine y={0} stroke="var(--border-default)" />
                  <Line type="monotone" dataKey="resultat" name="Résultat" stroke="var(--vert-pump)" strokeWidth={2.5}
                    dot={({ cx, cy, payload, key }) => <circle key={key} cx={cx} cy={cy} r={4} fill={payload.resultat < 0 ? 'var(--rouge)' : 'var(--vert-pump)'} />}
                    activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <PanelEmpty icon="trending-up" label="Pas encore assez d'historique pour un graphe" />}
        </Panel>
      )}

      {fondsRoulementOuvert && (
        <Panel title="Évolution du fonds de roulement" meta="12 derniers mois">
          <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
            Même calcul que ci-dessus (actif circulant − passif circulant), reconstitué à la fin de chaque mois passé. Le dernier point correspond à aujourd'hui, pas à une fin de mois — il bougera encore d'ici la fin du mois en cours.
          </p>
          {fondsRoulementHisto.length > 0 ? (
            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer>
                <LineChart data={fondsRoulementHisto} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <XAxis dataKey="mois" fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} />
                  <YAxis fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} width={64} tickFormatter={v => fcfa(v)} />
                  <Tooltip contentStyle={{ background: 'var(--surface-panel)', border: 0, borderRadius: 'var(--radius-1)', boxShadow: 'var(--shadow-pop)', font: '13px var(--font-ui)' }}
                    formatter={v => fcfa(v)} />
                  <ReferenceLine y={0} stroke="var(--border-default)" />
                  <Line type="monotone" dataKey="fonds_roulement" name="Fonds de roulement" stroke="var(--vert-pump)" strokeWidth={2.5}
                    dot={{ r: 4, fill: 'var(--vert-pump)' }} activeDot={{ r: 6 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <PanelEmpty icon="trending-up" label="Pas encore assez d'historique pour un graphe" />}
        </Panel>
      )}

      <Panel title="Compte de résultat" meta={mois || annee} actions={<Button size="sm" onClick={exportCompteResultat}>Exporter (CSV)</Button>} flush>
        <LedgerTable rows={compteResultatRows} />
        <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 'var(--sp-4) var(--gutter-panel) 0' }}>
          SBEE, carburant/déplacement et les pertes sur livraisons sont <b>déduits automatiquement</b> (dépenses quotidiennes et livraisons réceptionnées). Les charges fixes se <b>reportent d'un mois sur l'autre</b> (bouton ci-dessous), tout reste modifiable. L'impôt sur les résultats est pré-calculé ({tauxImpotPct} % des commissions) mais {impotResultatOverride ? 'a été corrigé pour ce mois' : 'reste modifiable'}.
        </p>
        {can('manage_finance') && mois && (
          <div style={{ margin: '0 var(--gutter-panel) var(--sp-4)' }}>
            <Button size="sm" onClick={() => { setNc({ ...blankCharge(), categorie: CAT_IMPOT_RESULTAT, montant: String(Math.round(impotResultatOverride ? impotResultatRetenu : impotResultat)) }); setTab('charges') }}>
              {impotResultatOverride ? 'Modifier le montant de l\'impôt' : 'Corriger le montant de l\'impôt'}
            </Button>
          </div>
        )}
      </Panel>

      <Panel title="Détail commercial — achats, ventes, marge" meta={mois || annee} flush
        actions={<Checkbox label="Inclure les commandes non reçues (tous pôles)" checked={achatCarburantInclutNonRecu} onChange={setAchatCarburantInclutNonRecu} />}>
        <LedgerTable rows={detailCommercialRows} />
        <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 'var(--sp-4) var(--gutter-panel) 0' }}>
          Vue achat/vente classique, en plus du Compte de résultat par commissions ci-dessus (qui reste la référence pour RÉSULTAT). Les deux marges peuvent différer légèrement : un achat ce mois-ci peut se vendre le mois suivant (décalage de stock non historisé ici).
          {achatCarburantInclutNonRecu && " Attention : les commandes passées mais pas encore livrées (tous pôles) sont ici comptées comme achat ET restent par ailleurs un actif « Commandes en cours » dans le Bilan — à ne pas lire comme deux fois la même trésorerie disponible."}
        </p>
      </Panel>

      <Panel title="Compte de résultat annuel" meta={`${annee} — par mois`} flush
        bodyStyle={openAnnuel ? undefined : { display: 'none' }}
        actions={<IconButton icon="chevron-down" size="sm" title={openAnnuel ? 'Masquer' : 'Afficher'}
          onClick={() => setOpenAnnuel(v => !v)} style={{ transform: openAnnuel ? 'rotate(180deg)' : 'none' }} />}>
        {openAnnuel && <>
          {ouvertureMoisDebut && <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: '0 0 var(--sp-3) var(--gutter-panel)' }}>Mois avant {ouvertureMoisDebut} exclus du Total ("—") — solde d'ouverture défini.</p>}
          <DataTable columns={annualColumns} rows={annualRows} />
        </>}
      </Panel>
      </>}

      {tab === 'controles' && <>
      <DettesPersonnel stationId={stationId} mois={mois} />

      <Panel title="Pertes sur livraisons" meta={mois || annee} status={perteNaMontant > 0 ? 'alarm' : 'ok'}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'var(--sp-4)' }}>
          <Kpi label="Pertes totales" value={fcfa(perteMontant)} sub="comptées en charge, seuil inclus" />
          <Kpi label="Pertes NON acceptables" value={Math.round(perteNaLitres).toLocaleString('fr-FR')} unit="L" status={perteNaLitres > 0 ? 'alarm' : 'ok'} sub={`au-delà de ${settings.taux_perte_acceptable || 5}%`} />
          <Kpi label="Montant (base retenue)" value={fcfa(perteNaMontant)} status={perteNaMontant > 0 ? 'alarm' : 'ok'} />
        </div>
        <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 'var(--sp-4)', marginBottom: 0 }}>
          Les <b>pertes totales</b> (y compris dans le seuil de tolérance) sont comptées comme une charge automatique dans le compte de résultat. Les <b>pertes NON acceptables</b> (au-delà du seuil) sont une notion séparée : base d'une éventuelle retenue sur le salaire du gérant si non justifiées.
        </p>
      </Panel>

      <Panel title="Rapprochement des bons" meta={mois || annee}
        status={bonsEcart != null ? (Math.abs(bonsEcart) > 0.5 ? 'alarm' : 'ok') : undefined}
        actions={mois && can('manage_finance') && <Button size="sm" onClick={openBonReconForm}>{bonRecon ? 'Modifier' : 'Renseigner'} le relevé direction</Button>}>
        <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
          Les ventes à bon sont déclarées au jour le jour par le gérant, sans preuve ni recoupement interne — c'est le seul montant qui confronte cette déclaration à une source externe (le relevé mensuel de la direction).
        </p>
        {editBonRecon && (
          <form onSubmit={saveBonRecon} style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap', alignItems: 'end', marginBottom: 'var(--sp-4)', padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)' }}>
            <Field label={`Montant confirmé par la direction — ${mois}`} style={{ flex: '1 1 220px' }}>
              <Input type="number" inputMode="decimal" numeric value={bonReconForm.montant_direction} onChange={e => setBonReconForm({ ...bonReconForm, montant_direction: e.target.value })} />
            </Field>
            <Field label="Note (optionnel)" style={{ flex: '1 1 200px' }}>
              <Input value={bonReconForm.note} onChange={e => setBonReconForm({ ...bonReconForm, note: e.target.value })} />
            </Field>
            <Button type="submit" tone="dark" size="sm">Enregistrer</Button>
            <Button type="button" size="sm" onClick={() => setEditBonRecon(false)}>Annuler</Button>
          </form>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'var(--sp-4)' }}>
          <Kpi label="Bons déclarés (gérant)" value={fcfa(bonsDeclare)} sub={mois ? undefined : "somme sur l'année"} />
          {mois
            ? <>
                <Kpi label="Confirmé par la direction" value={bonsDirection != null ? fcfa(bonsDirection) : '—'} />
                <Kpi label="Écart" value={bonsDirection != null ? fcfa(bonsEcart) : '—'} status={bonsDirection != null ? (Math.abs(bonsEcart) > 0.5 ? 'alarm' : 'ok') : undefined} />
              </>
            : <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', alignSelf: 'center', margin: 0 }}>Sélectionnez un mois précis pour comparer au relevé de la direction.</p>}
        </div>
      </Panel>
      </>}

      {tab === 'tresorerie' && <>
      <Panel title="Compte bancaire" meta={soldeBanque ? `depuis ${frDate(soldeBanque.date_solde)}` : undefined}
        actions={can('manage_finance') && <Button size="sm" onClick={openSoldeBanqueForm}>{soldeBanque ? 'Modifier' : 'Définir'} le solde initial</Button>}>
        <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
          Suivi du compte, calculé depuis un solde initial : + dépôts (déjà saisis dans les versements) − chèques de commandes − frais bancaires + virements reçus (remboursement des bons).
        </p>
        {editSoldeBanque && (
          <form onSubmit={saveSoldeBanque} style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap', alignItems: 'end', marginBottom: 'var(--sp-4)', padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)' }}>
            <Field label="Date du solde" style={{ flex: '1 1 160px' }}>
              <Input type="date" value={soldeBanqueForm.date_solde} max={today()} onChange={e => setSoldeBanqueForm({ ...soldeBanqueForm, date_solde: e.target.value })} />
            </Field>
            <Field label="Solde à cette date (F)" style={{ flex: '1 1 200px' }}>
              <Input type="number" inputMode="decimal" numeric value={soldeBanqueForm.montant} onChange={e => setSoldeBanqueForm({ ...soldeBanqueForm, montant: e.target.value })} />
            </Field>
            <Field label="Note (optionnel)" style={{ flex: '1 1 200px' }}>
              <Input value={soldeBanqueForm.note} onChange={e => setSoldeBanqueForm({ ...soldeBanqueForm, note: e.target.value })} />
            </Field>
            <Button type="submit" tone="dark" size="sm">Enregistrer</Button>
            <Button type="button" size="sm" onClick={() => setEditSoldeBanque(false)}>Annuler</Button>
          </form>
        )}
        {soldeBanque ? <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 'var(--sp-4)', marginBottom: 'var(--sp-4)' }}>
            <Kpi label="Solde actuel" value={fcfa(soldeBancaireActuel)} status={soldeBancaireActuel < 0 ? 'alarm' : 'ok'} />
            <Kpi label="Dépôts" value={fcfa(N(compteBancaire?.total_depots))} />
            <Kpi label="Chèques commandes" value={fcfa(N(compteBancaire?.total_cheques))} />
            <Kpi label="Virements bons reçus" value={fcfa(N(compteBancaire?.total_virements))} sub="relevé importé" />
            <Kpi label="Frais bancaires" value={fcfa(N(compteBancaire?.total_frais))} sub="relevé importé" />
          </div>
          <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: '0 0 var(--sp-3)' }}>
            Virements reçus (bons) et frais bancaires ne se saisissent plus ici — ils viennent automatiquement du relevé importé et catégorisé dans Rapprochement. Pour corriger un montant, recatégorise ou corrige la ligne concernée depuis Rapprochement.
          </p>
          {mouvementsBanque.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
              <p style={{ font: '500 13px/1.3 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>Historique des mouvements saisis à la main avant l'automatisation (pour archive) :</p>
              {mouvementsBanque.map(m => (
                <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--sp-3)', padding: 'var(--sp-3)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', font: '400 14px/1.4 var(--font-ui)' }}>
                  <span style={{ color: 'var(--text-body)' }}>
                    {frDate(m.date_mouvement)} — {m.type === 'virement_bons' ? 'Virement bons' : 'Frais bancaire'}
                    {m.note ? ` · ${m.note}` : ''}
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)' }}>
                    <b style={{ color: m.type === 'virement_bons' ? 'var(--state-ok)' : 'var(--state-alarm)' }}>{m.type === 'virement_bons' ? '+' : '−'}{fcfa(m.montant)}</b>
                    {m.photo_path && <PhotoLink path={m.photo_path}>Photo</PhotoLink>}
                    {can('manage_finance') && <Button size="sm" tone="danger" onClick={() => delMouvementBanque(m)}>Suppr.</Button>}
                  </span>
                </div>
              ))}
            </div>
          )}
        </> : <PanelEmpty icon="landmark" label="Définis le solde initial du compte pour commencer le suivi" />}
      </Panel>

      <Panel title="Bilan simplifié" meta={`au ${periodeFinBilan || '—'}`}
        actions={can('manage_finance') && <Button size="sm" onClick={openOuvertureForm}>{ouverture ? "Modifier le solde d'ouverture" : "Définir le solde d'ouverture"}</Button>}>
        <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
          Ce que la station possède / doit, cumulé {ouvertureMoisDebut ? `depuis ${ouvertureMoisDebut} (solde d'ouverture — les mois antérieurs sont exclus)` : 'depuis le début des données'} jusqu'à la fin de la période — pas un flux du mois comme le compte de résultat ci-dessus.
        </p>
        {editOuverture && (
          <form onSubmit={saveOuverture} style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap', alignItems: 'end', marginBottom: 'var(--sp-4)', padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)' }}>
            <Field label="Date d'ouverture (avant le suivi app)" style={{ flex: '1 1 160px' }}>
              <Input type="date" value={ouvertureForm.date_ouverture} max={today()} onChange={e => setOuvertureForm({ ...ouvertureForm, date_ouverture: e.target.value })} />
            </Field>
            <Field label="Solde net à cette date (F)" hint="actif − passif réels avant le suivi, peut être négatif" style={{ flex: '1 1 200px' }}>
              <Input type="number" inputMode="decimal" numeric value={ouvertureForm.montant} onChange={e => setOuvertureForm({ ...ouvertureForm, montant: e.target.value })} />
            </Field>
            <Field label="Note (optionnel)" style={{ flex: '1 1 200px' }}>
              <Input value={ouvertureForm.note} onChange={e => setOuvertureForm({ ...ouvertureForm, note: e.target.value })} />
            </Field>
            <Button type="submit" tone="dark" size="sm">Enregistrer</Button>
            <Button type="button" size="sm" onClick={() => setEditOuverture(false)}>Annuler</Button>
          </form>
        )}
        <div style={{ display: 'flex', gap: 'var(--sp-6)', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
            <LedgerHead>Actif</LedgerHead>
            {ouverture && <LedgerRow label={`Solde d'ouverture (avant le suivi, ${frDate(ouverture.date_ouverture)})`} value={fcfa(ouvertureMontant)} />}
            <LedgerRow label="Stock carburant (cuves, au prix d'achat)" value={fcfa(stockCarburant)} />
            <LedgerRow label="Stock (gaz + lubrifiant + supérette)" value={fcfa(stockTotal)} />
            {commandesEnCoursValeur > 0 && <LedgerRow label="Commandes en cours (en transit)" value={fcfa(commandesEnCoursValeur)} />}
            <LedgerRow label="Bons en cours (créance, à ce jour)" value={fcfa(bonsRestant)} />
            {soldeClients > 0 && <LedgerRow label="Créances clients à crédit (à ce jour)" value={fcfa(soldeClients)} />}
            <LedgerRow label="Cash non encore versé (cumulé)" value={fcfa(cashCumule)} />
            {soldeBanque && <LedgerRow label="Solde bancaire (à ce jour)" value={fcfa(soldeBancaireActuel)} />}
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: 'var(--sp-5)', paddingTop: 'var(--sp-2)', borderTop: '1px solid var(--border-hairline)', font: 'var(--fw-semibold) 15px/1.2 var(--font-ui)' }}>
              <span>Total actif</span><span>{fcfa(totalActif)}</span>
            </div>
          </div>
          <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
            <LedgerHead>Passif</LedgerHead>
            <LedgerRow label="Charges à payer (cumulées)" value={fcfa(chargesAPayerCumule)} />
            {gazPromoNceAPayer > 0 && <LedgerRow label="NCE gaz promo à retourner au fournisseur (à ce jour)" value={fcfa(gazPromoNceAPayer)} />}
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: 'var(--sp-5)', paddingTop: 'var(--sp-2)', borderTop: '1px solid var(--border-hairline)', font: 'var(--fw-semibold) 15px/1.2 var(--font-ui)' }}>
              <span>Total passif</span><span>{fcfa(totalPassif)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 'var(--sp-3)', marginTop: 'var(--sp-3)', borderTop: '2px solid var(--border-default)', font: 'var(--fw-semibold) 15px/1.2 var(--font-ui)', color: 'var(--text-primary)' }}>
              <span>Situation nette = Fonds de roulement</span>
              <span style={{ color: situationNette < 0 ? 'var(--state-alarm)' : 'var(--state-ok)' }}>{fcfa(situationNette)}</span>
            </div>
            <p style={{ font: '400 12px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>
              Actif circulant − passif circulant : la station ne suit ici aucune immobilisation (locaux, matériel), donc le fonds de roulement se confond avec la situation nette — capacité à financer son cycle d'exploitation sans emprunt court terme. Négatif = la station avance de l'argent qu'elle n'a pas encore.
            </p>
          </div>
        </div>
        <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 'var(--sp-4)', marginBottom: 0 }}>
          "NCE gaz promo à retourner" reflète la valeur à aujourd'hui (pas d'historique disponible pour une date passée) — les autres lignes sont recalculées mois par mois dans le graphe d'évolution (onglet Vue d'ensemble, tuile "Fonds de roulement").
        </p>
      </Panel>
      </>}

      {tab === 'charges' && <>
      {can('manage_finance') && loyerSousContrat && mois && loyerFixeManuelMois === 0 && (
        <AlertBanner tone="warn" title="Loyer à valider">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
            <span>
              {N(autoCharges.LOYER) > 0
                ? <>Le gérant a déclaré {fcfa(N(autoCharges.LOYER))} de loyer ce mois-ci (estimation calculée : {fcfa(loyerAuto)}). Reprenez ce montant ou corrigez-le, puis validez — le résultat utilise l'estimation calculée tant que rien n'est validé.</>
                : <>Aucun loyer déclaré par le gérant ce mois-ci. Le résultat utilise l'estimation calculée ({fcfa(loyerAuto)}) — validez ce montant ou un autre dès que le loyer réel est connu.</>}
            </span>
            <div style={{ display: 'flex', gap: 'var(--sp-3)', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <Field label="Montant à valider (F)" style={{ flex: '1 1 180px' }}>
                <Input type="number" numeric value={loyerValideInput} onChange={e => setLoyerValideInput(e.target.value)} placeholder={String(Math.round(N(autoCharges.LOYER) || loyerAuto))} />
              </Field>
              <Button tone="primary" onClick={validerLoyer}>Valider le loyer</Button>
            </div>
          </div>
        </AlertBanner>
      )}
      <Panel title="Charges fixes" meta={mois || undefined} flush
        actions={chP.length > 0 && <Button size="sm" onClick={exportChargesFixes}>Exporter (CSV)</Button>}>
        <div style={{ padding: 'var(--gutter-panel)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
          {!mois && can('manage_finance') && <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>Sélectionnez un <b>mois précis</b> pour saisir/reporter les charges.</p>}
          {mois && !isLocked && can('manage_finance') && <>
            <Button size="sm" onClick={reporterMoisPrecedent} style={{ alignSelf: 'flex-start' }}>Reporter le mois précédent</Button>
            <form onSubmit={addCharge} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
              <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
                <Field label="Catégorie" style={{ flex: '1 1 200px' }}>
                  <Select value={nc.categorie} onChange={e => setNc({ ...nc, categorie: e.target.value })} options={CAT_OPTIONS} style={{ width: '100%' }} />
                </Field>
                <Field label="Montant" style={{ flex: '1 1 150px' }}>
                  <Input type="number" inputMode="decimal" numeric value={nc.montant} onChange={e => setNc({ ...nc, montant: e.target.value })} />
                </Field>
                <Field label="Code comptable (optionnel)" style={{ flex: '1 1 150px' }} hint="ex. plan SYSCOHADA : 613, 641...">
                  <Input value={nc.code_comptable} onChange={e => setNc({ ...nc, code_comptable: e.target.value })} />
                </Field>
              </div>
              {nc.categorie !== REVENU_CAT && <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap', alignItems: 'end' }}>
                <Field label="Statut" style={{ flex: '1 1 150px' }}>
                  <Select value={nc.statut} onChange={e => setNc({ ...nc, statut: e.target.value })} options={STATUT_OPTIONS} style={{ width: '100%' }} />
                </Field>
                {nc.statut === 'paye' && <Field label="Date de paiement" style={{ flex: '1 1 150px' }}>
                  <Input type="date" value={nc.date_paiement || today()} max={today()} onChange={e => setNc({ ...nc, date_paiement: e.target.value })} />
                </Field>}
                <Field label="Justificatif (facture, bulletin...)" style={{ flex: '1 1 220px' }}>
                  <EvidenceUpload disabled={ncPhotoBusy}
                    label={ncPhotoBusy ? 'Envoi…' : nc.photo_path ? 'Photo ✓ (reprendre)' : 'Déposer la photo'}
                    multiple={false} onFiles={files => files[0] && handleChargePhoto(files[0])} />
                </Field>
              </div>}
              <Button type="submit" tone="primary" style={{ alignSelf: 'flex-start' }}>Ajouter</Button>
            </form>
          </>}
        </div>
        {chP.length
          ? <DataTable columns={chargesColumns} rows={[...chP].sort((a, b) => (a.mois + a.categorie).localeCompare(b.mois + b.categorie))} />
          : <PanelEmpty icon="landmark" label="Aucune charge fixe pour cette période" />}
      </Panel>

      <Panel title="Dépenses déclarées du mois" meta={mois || annee} flush>
        <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0, padding: 'var(--gutter-panel) var(--gutter-panel) 0' }}>
          Toutes les dépenses saisies au jour le jour (SBEE, SONEB, supérette, carburant, loyer, autres…) pour cette période, regroupées par catégorie — dépliez une catégorie pour voir le détail avec justificatif. Pour modifier une ligne, passez par la saisie du jour. Les charges fixes (ci-dessus) sont saisies séparément, chaque mois.
        </p>
        {!categoriesAffichees.length ? <PanelEmpty icon="landmark" label="Aucune dépense déclarée pour cette période" /> : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {categoriesAffichees.map(cat => {
              const lignes = expParCategorie[cat]
              const total = lignes.reduce((s, l) => s + N(l.montant), 0)
              const ouvert = categoriesOuvertes.has(cat)
              return (
                <div key={cat} style={{ borderTop: '1px solid var(--border-hairline)' }}>
                  <div onClick={() => setCategoriesOuvertes(p => { const s = new Set(p); s.has(cat) ? s.delete(cat) : s.add(cat); return s })}
                    style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'var(--sp-4) var(--gutter-panel)' }}>
                    <span style={{ font: '600 14px/1.3 var(--font-ui)', color: 'var(--text-body)' }}>
                      {ouvert ? '▾' : '▸'} {cat.replace(/_/g, ' ')}
                      <span style={{ color: 'var(--text-muted)', fontWeight: 400, marginLeft: 'var(--sp-3)' }}>{lignes.length} ligne{lignes.length > 1 ? 's' : ''}</span>
                    </span>
                    <span style={{ font: '700 15px/1.3 var(--font-ui)' }}>{fcfa(total)}</span>
                  </div>
                  {ouvert && <DataTable columns={expDeclareesColumns} rows={lignes} />}
                </div>
              )
            })}
          </div>
        )}
      </Panel>
      </>}

      {rapportExport && <RapportSheet rapport={rapportExport} station={current} onDone={() => setRapportExport(null)} />}
    </div>
  )
}

// Tuile KPI cliquable, qui ouvre/ferme un graphe en dessous — contrairement à une Kpi normale,
// signalée par une icône "graphique" visible en permanence (pas seulement au survol, pour rester
// visible sur tactile) et un contour en pointillés, pour qu'on sache qu'on peut cliquer dessus
// (régression signalée : les premières tuiles cliquables de la page n'avaient aucun signe visuel).
function KpiClicable({ ouvert, onToggle, ...kpiProps }) {
  return (
    <div onClick={onToggle} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && onToggle()}
      style={{ position: 'relative', cursor: 'pointer', border: '1px dashed var(--border-default)', borderRadius: 'var(--radius-2)' }}>
      <Icon name={ouvert ? 'chevron-down' : 'chart-column'} size={15} color="var(--text-muted)"
        style={{ position: 'absolute', top: 'var(--sp-3)', right: 'var(--sp-3)', transform: ouvert ? 'rotate(180deg)' : 'none' }} />
      <Kpi {...kpiProps} />
    </div>
  )
}

function LedgerHead({ children }) {
  return <div style={{ font: 'var(--fw-semibold) 13px/1.25 var(--font-ui)', color: 'var(--text-muted)', marginTop: 'var(--sp-2)' }}>{children}</div>
}
function LedgerRow({ label, value }) {
  return <div style={{ display: 'flex', justifyContent: 'space-between', paddingLeft: 'var(--sp-5)', font: '400 15px/1.3 var(--font-ui)', color: 'var(--text-body)' }}>
    <span>{label}</span><span style={{ font: '500 15px/1.25 var(--font-data)', fontVariantNumeric: 'tabular-nums' }}>{value}</span>
  </div>
}

// Tableau de compte de résultat — pas le DataTable générique (zebra + bordure sur chaque ligne) :
// un relevé financier a besoin que les en-têtes de section et les totaux SE DÉTACHENT visuellement
// (espace + filet au-dessus), pas d'un quadrillage uniforme qui noie tout au même niveau. kind :
// 'head' (en-tête de section, pleine largeur, pas de montant), 'subtotal' (filet fin au-dessus),
// 'total' (filet marqué, plus grand, gras), undefined = ligne normale.
function LedgerTable({ rows }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left', padding: '0 var(--gutter-panel) var(--sp-2)', font: '600 12px/1.2 var(--font-ui)', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.02em', borderBottom: '1px solid var(--border-default)' }}>Poste</th>
            <th style={{ textAlign: 'right', padding: '0 var(--gutter-panel) var(--sp-2)', font: '600 12px/1.2 var(--font-ui)', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.02em', borderBottom: '1px solid var(--border-default)', width: 180 }}>Montant</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            if (r.kind === 'head') {
              return (
                <tr key={r.id}>
                  <td colSpan={2} style={{
                    padding: i === 0 ? 'var(--sp-3) var(--gutter-panel) var(--sp-2)' : 'var(--sp-5) var(--gutter-panel) var(--sp-2)',
                    font: '700 12px/1.2 var(--font-ui)', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.04em',
                  }}>{r.label}</td>
                </tr>
              )
            }
            const isTotal = r.kind === 'total'
            const isSubtotal = r.kind === 'subtotal'
            return (
              <tr key={r.id} style={{ borderTop: isTotal ? '2px solid var(--border-default)' : isSubtotal ? '1px solid var(--border-hairline)' : 'none' }}>
                <td style={{
                  padding: isTotal ? 'var(--sp-3) var(--gutter-panel) var(--sp-2)' : 'var(--sp-2) var(--gutter-panel)',
                  font: isTotal ? 'var(--fw-semibold) 15px/1.3 var(--font-ui)' : isSubtotal ? 'var(--fw-semibold) 14px/1.3 var(--font-ui)' : '400 14px/1.4 var(--font-ui)',
                  color: 'var(--text-body)',
                }}>{r.label}</td>
                <td style={{
                  padding: isTotal ? 'var(--sp-3) var(--gutter-panel) var(--sp-2)' : 'var(--sp-2) var(--gutter-panel)',
                  textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap',
                  font: isTotal ? 'var(--fw-semibold) 15px/1.3 var(--font-ui)' : isSubtotal ? 'var(--fw-semibold) 14px/1.3 var(--font-ui)' : '500 14px/1.4 var(--font-ui)',
                  color: r.color || 'var(--text-body)',
                }}>{r.value}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
