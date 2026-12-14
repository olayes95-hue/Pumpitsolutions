import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useOffre } from '../lib/offre.jsx'
import { useAuth } from '../lib/auth.jsx'
import { filtrerAlertes } from '../lib/formules'
import { useStation } from '../lib/station.jsx'
import { fcfa, frDate, today, lastDayOfMonth } from '../lib/format'
import { ALERT_TONES } from '../lib/tones'
import { BarChart, Bar, LineChart, Line, ReferenceLine, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { Panel, PanelEmpty } from '../ds/pumpit/components/core/Panel.jsx'
import { Button } from '../ds/pumpit/components/core/Button.jsx'
import { IconButton } from '../ds/pumpit/components/core/IconButton.jsx'
import { Icon } from '../ds/pumpit/components/core/Icon.jsx'
import { Tag } from '../ds/pumpit/components/core/Tag.jsx'
import { Badge } from '../ds/pumpit/components/core/Badge.jsx'
import { Select } from '../ds/pumpit/components/forms/Select.jsx'
import { Input } from '../ds/pumpit/components/forms/Input.jsx'
import { PeriodPicker } from '../ds/pumpit/components/forms/PeriodPicker.jsx'
import { AlertBanner } from '../ds/pumpit/components/feedback/AlertBanner.jsx'
import { DataTable } from '../ds/pumpit/components/data/DataTable.jsx'
import { GaugeBar } from '../ds/pumpit/components/data/GaugeBar.jsx'
import { Kpi } from '../lib/Kpi.jsx'
import { KpiClicable } from '../lib/KpiClicable.jsx'
import { resolveProductsForStation, orStationOuPartage } from '../lib/products'

// ============================================================
// Fusion de "Journal de bord" (ce qu'il faut faire aujourd'hui) et "Tableau de
// bord" (performance financière sur une période) — anciennement deux pages
// séparées qui répétaient largement les mêmes chiffres (stock, bons en cours,
// manque à verser, alertes), signalé par l'utilisateur en auditant les
// répétitions entre pages. Un seul chargement de données partagé (stock,
// alertes) ; bascule "Aujourd'hui" / "Performance" en haut, "Aujourd'hui"
// ouvert par défaut (demande explicite : c'est ce qu'on veut voir en arrivant).
//
// "Performance" reprend le contenu de l'ancien Tableau de bord, réorganisé en
// sections nommées (plutôt qu'un long défilement sans repères, signalé comme
// confus) et avec le détail par produit regroupé derrière un sélecteur plutôt
// que 4 camemberts côte à côte (signalé comme difficile à lire).
// ============================================================

const N = (v) => (v ? Number(v) : 0)
const POLE_COLORS = { Carburant: 'var(--act-carburants)', Lubrifiant: 'var(--act-lubrifiants)', Gaz: 'var(--act-gaz)', Supérette: 'var(--act-superette)' }
const SIGNAL_PALETTE = ['var(--act-carburants)', 'var(--act-lubrifiants)', 'var(--act-gaz)', 'var(--act-superette)', 'var(--act-lavage)', 'var(--nuit)', 'var(--sauge)', 'var(--ardoise)']

function periodBounds(year, month) {
  if (year === 'all') return { from: '2000-01-01', to: '2100-12-31' }
  if (month === 'all') return { from: `${year}-01-01`, to: `${year}-12-31` }
  return { from: `${year}-${month}-01`, to: lastDayOfMonth(`${year}-${month}`) }
}

const MAX_MACHINES = 10
const machineNums = (n) => Array.from({ length: n }, (_, i) => i + 1)
const CHECKLIST = [
  { key: 'matin', label: 'Matin (8h) — stock & ouverture', hint: "Relevez le stock en cuve et les compteurs d'ouverture, avec photo." },
  { key: 'apres-midi', label: '16 h — ventes & compteurs', hint: 'Enregistre les ventes de la veille et les 8 relevés compteurs (obligatoire).' },
  { key: 'soir', label: 'Soir — clôture & versement', hint: 'Enregistre les dépenses justifiées et le versement en banque, avec photo.' },
]
// Une pompe est jugée hors service si ses N derniers relevés 16h renseignés (rows déjà triées
// report_date desc) sont tous identiques — l'index d'une pompe utilisée ne peut que monter.
export function pumpStatus(rows, key, n) {
  const vals = []
  for (const r of rows) {
    if (r[key] != null) vals.push(Number(r[key]))
    if (vals.length >= n) break
  }
  if (vals.length < n) return null
  return vals.every(v => v === vals[0]) ? 'inactive' : 'active'
}

export default function Accueil() {
  const { stationId, setStationId, current, stations, vueConsolidee, stationIdsActifs } = useStation()
  const { has } = useOffre()
  const { profile, isAdmin, isPompiste, isVendeuse, can } = useAuth()
  const nav = useNavigate()
  const stationIdsKey = stationIdsActifs.join(',')
  const nomStation = (id) => stations.find(s => s.id === id)?.nom || `Station ${id}`

  // Chaque ancienne page garde son propre droit d'accès, inchangé (voir App.jsx, useAccess) — la
  // fusion ne doit pas donner à qui n'avait accès qu'à l'une des deux la vue de l'autre. Un profil
  // qui a les deux droits voit la bascule ; qui n'en a qu'un ne voit que celui-là, sans bascule.
  const isGerant = profile?.role === 'gerant'
  const op = isAdmin || isGerant || isPompiste || isVendeuse || can('manage_orders')
  const opMetier = op && !isVendeuse
  const peutAujourdhui = opMetier || can('view_journal')
  const peutPerformance = can('view_dashboard')

  // Onglet actif — "aujourd'hui" par défaut dès que le profil y a accès (demande explicite),
  // même pour qui arrive par le bouton "Tableau de bord" (seul bouton restant au menu pour un
  // profil qui a les deux droits, voir App.jsx) ; "performance" seulement pour qui n'a accès
  // qu'à ça (view_dashboard sans opMetier/view_journal).
  const [vue, setVue] = useState(() => peutAujourdhui ? 'aujourdhui' : 'performance')

  // ----- Données partagées (stock temps réel + alertes 60 jours) -----
  const [stock, setStock] = useState(null)
  const [forecast, setForecast] = useState(null)
  const [gazEtats, setGazEtats] = useState([])
  const [ecartJauge, setEcartJauge] = useState(null)
  const [stockParStation, setStockParStation] = useState([])
  const [showGazDetail, setShowGazDetail] = useState(false)
  const [showEcartDetail, setShowEcartDetail] = useState(false)
  const [alerts, setAlerts] = useState([])

  // ----- "Aujourd'hui" (ex-Journal de bord) -----
  const [moments, setMoments] = useState(new Set())
  const [manque, setManque] = useState({ carburant: 0, gaz_lub: 0, superette: 0 })
  const [depGeneral, setDepGeneral] = useState(0)
  const [pertes, setPertes] = useState(null)
  const [pendingCount, setPendingCount] = useState(0)
  const [pumpRows, setPumpRows] = useState([])
  const [pompeInactiveApres, setPompeInactiveApres] = useState(5)
  const [moisManque, setMoisManque] = useState(today().slice(0, 7))

  // ----- "Performance" (ex-Tableau de bord) -----
  const [months, setMonths] = useState([])
  const [loading, setLoading] = useState(true)
  const td = today()
  const [year, setYear] = useState(td.slice(0, 4))
  const [month, setMonth] = useState(td.slice(5, 7))
  // Fenêtre fixe des 12 derniers mois (indépendante du sélecteur de période ci-dessus) pour les
  // graphiques d'évolution et la réconciliation — un graphique de tendance avec un seul point
  // (le mois sélectionné par défaut) n'a pas de sens, signalé par l'utilisateur. Le sélecteur de
  // période garde son rôle pour le résumé/les camemberts d'un mois ou d'une année précis.
  const fenetre12Mois = useMemo(() => {
    const out = []
    const [ay, am] = [Number(td.slice(0, 4)), Number(td.slice(5, 7))]
    for (let i = 11; i >= 0; i--) {
      const d = new Date(ay, am - 1 - i, 1)
      out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
    }
    return out
  }, [td])
  const fenetre12From = `${fenetre12Mois[0]}-01`
  const fenetre12To = lastDayOfMonth(fenetre12Mois[11])
  const [openRecon, setOpenRecon] = useState(true)
  const [polePeriod, setPolePeriod] = useState({ dr: [], exp: [], sup: [], lub: [] })
  const [totAchats, setTotAchats] = useState(0)   // vrais achats réceptionnés (carburant + gaz/lub + supérette) sur la période — voir l'effet dédié
  const [manqueParMois, setManqueParMois] = useState({})   // {mois: manque} — pour "Réconciliation versements", voir l'effet dédié plus bas
  const [resultatHisto, setResultatHisto] = useState(null)   // null = pas (encore) chargé/accessible ; [] = chargé mais vide
  const [charges, setCharges] = useState([])
  const [gazPrices, setGazPrices] = useState({})
  const [lubPrices, setLubPrices] = useState({})
  const [uniteMode, setUniteMode] = useState(false)
  const [poleEvolution, setPoleEvolution] = useState('carburant')
  const [poleUniteSeries, setPoleUniteSeries] = useState([])
  const [detailPole, setDetailPole] = useState('carburant')   // lequel des 4 camemberts "détail par produit" est affiché

  async function loadStock() {
    if (!stationIdsActifs.length) return
    const [ls, sf, ge, ej] = await Promise.all([
      supabase.from('v_latest_stock').select('*').in('station_id', stationIdsActifs),
      supabase.from('v_stock_forecast').select('*').in('station_id', stationIdsActifs),
      supabase.from('v_gaz_etats_bouteilles').select('*').in('station_id', stationIdsActifs),
      supabase.from('v_ecart_jauge_mensuel').select('*').in('station_id', stationIdsActifs).eq('mois', new Date().toISOString().slice(0, 7)),
    ])
    const lsRows = ls.data || [], sfRows = sf.data || [], ejRows = ej.data || []
    if (!vueConsolidee) {
      setStock(lsRows[0] || null); setForecast(sfRows[0] || null); setEcartJauge(ejRows[0] || null)
    } else {
      setStock(lsRows.length ? {
        ess_stock: lsRows.reduce((s, r) => s + N(r.ess_stock), 0),
        gas_stock: lsRows.reduce((s, r) => s + N(r.gas_stock), 0),
        bons_restant: lsRows.reduce((s, r) => s + N(r.bons_restant), 0),
        bons_utilises_depuis: lsRows.reduce((s, r) => s + N(r.bons_utilises_depuis), 0),
        derniere_date: lsRows.map(r => r.derniere_date).filter(Boolean).sort().slice(-1)[0] || null,
      } : null)
      setForecast(null); setEcartJauge(null)
    }
    setStockParStation(lsRows.map(r => {
      const sf1 = sfRows.find(s => s.station_id === r.station_id)
      const ej1 = ejRows.find(e => e.station_id === r.station_id)
      return { ...r, station_nom: nomStation(r.station_id), jours_essence: sf1?.jours_essence, jours_gasoil: sf1?.jours_gasoil, ecart_ess_cumule: ej1?.ecart_ess_cumule, ecart_gas_cumule: ej1?.ecart_gas_cumule }
    }))
    setGazEtats(ge.data || [])
  }

  // Stock + alertes (60 jours glissants, pas le mois calendaire — voir migration historique du
  // comportement) : un seul chargement, partagé par les deux vues.
  useEffect(() => { if (!stationIdsActifs.length) return
    setLoading(true)
    loadStock()
    supabase.from('v_ventes_mensuelles').select('*').in('station_id', stationIdsActifs).order('mois')
      .then(({ data }) => { setMonths(data || []); setLoading(false) })
    const day = new Date().toISOString().slice(0, 10)
    const cutoff60 = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10)
    Promise.all([
      supabase.from('v_alerts').select('*').in('station_id', stationIdsActifs).gte('report_date', cutoff60).lte('report_date', day),
      supabase.from('alert_dismissals').select('report_date,type').in('station_id', stationIdsActifs),
    ]).then(([al, dis]) => {
      const dismissedKeys = new Set((dis.data || []).map(x => x.report_date + '|' + x.type))
      const activeAlerts = filtrerAlertes(al.data, has).filter(a => !dismissedKeys.has(a.report_date + '|' + a.type))
      setAlerts(activeAlerts.sort((a, b) => (a.gravite === 'haute' ? -1 : 1) - (b.gravite === 'haute' ? -1 : 1)))
    })
  }, [stationIdsKey])
  useEffect(() => {
    if (!stationIdsActifs.length) return
    const channels = stationIdsActifs.map(id =>
      supabase.channel('stock-' + id).on('postgres_changes', { event: '*', schema: 'public', table: 'daily_reports', filter: `station_id=eq.${id}` }, loadStock).subscribe())
    return () => { channels.forEach(ch => supabase.removeChannel(ch)) }
  }, [stationIdsKey])

  // ----- "Aujourd'hui" : tâches du jour, pompes, manque à verser du mois sélectionné -----
  useEffect(() => { if (!stationId) return; (async () => {
    const day = today()
    const [sub, po, st, pr] = await Promise.all([
      supabase.from('submissions').select('moment').eq('station_id', stationId).eq('report_date', day),
      supabase.from('fuel_orders').select('id', { count: 'exact', head: true }).eq('station_id', stationId).in('statut', ['lancee', 'partielle']),
      supabase.from('settings').select('pompe_inactive_apres').maybeSingle(),
      supabase.from('daily_reports').select(['report_date', ...machineNums(MAX_MACHINES).flatMap(n => [`e${n}`, `g${n}`])].join(',')).eq('station_id', stationId).order('report_date', { ascending: false }).limit(60),
    ])
    setMoments(new Set((sub.data || []).map(x => x.moment)))
    setPendingCount(po.count || 0)
    setPompeInactiveApres(N(st.data?.pompe_inactive_apres) || 5)
    setPumpRows(pr.data || [])
  })() }, [stationId])
  useEffect(() => { if (!stationId) return; (async () => {
    const { data } = await supabase.from('v_pertes_mensuelles').select('*').eq('station_id', stationId).eq('mois', today().slice(0, 7)).maybeSingle()
    setPertes(data || null)
  })() }, [stationId])
  // "Manque à verser" (vue Aujourd'hui) : dépend du mois SÉLECTIONNÉ (moisManque), pas figé sur
  // le mois en cours — permet de consulter un mois passé sans changer de vue.
  useEffect(() => { if (!stationId) return; (async () => {
    const monthStart = moisManque + '-01'
    const monthEnd = lastDayOfMonth(moisManque)
    const [recon, exp] = await Promise.all([
      supabase.from('v_pole_recon_jour').select('*').eq('station_id', stationId).gte('report_date', monthStart).lte('report_date', monthEnd),
      supabase.from('expenses').select('categorie,montant,non_cash,poles').eq('station_id', stationId).gte('report_date', monthStart).lte('report_date', monthEnd),
    ])
    const manqueByPole = { carburant: 0, gaz_lub: 0, superette: 0 }
    for (const g of (recon.data || [])) {
      if (!(g.pole_groupe in manqueByPole)) continue
      if (N(g.nb_cloture) > 0 && g.recette_cloture != null) manqueByPole[g.pole_groupe] += N(g.recette_cloture) - N(g.verse)
      else if (!g.couvert) manqueByPole[g.pole_groupe] += N(g.espece)
    }
    let depCarburant = 0, depGazLub = 0, depSuperette = 0
    for (const e of (exp.data || [])) {
      if (e.non_cash) continue
      if (Array.isArray(e.poles) && e.poles.length > 0) {
        for (const po of e.poles) {
          const g = po.pole === 'carburant' ? 'carburant' : (['gaz', 'lubrifiant', 'gaz_lubrifiant'].includes(po.pole) ? 'gaz_lub' : 'superette')
          if (g === 'superette') depSuperette += N(po.montant)
          else if (g === 'gaz_lub') depGazLub += N(po.montant)
          else depCarburant += N(po.montant)
        }
      } else if (String(e.categorie || '').toUpperCase() === 'SUPERETTE') depSuperette += N(e.montant)
      else depCarburant += N(e.montant)
    }
    setManque({ carburant: manqueByPole.carburant - depCarburant, gaz_lub: manqueByPole.gaz_lub - depGazLub, superette: manqueByPole.superette - depSuperette })
    setDepGeneral(depCarburant)
  })() }, [stationId, moisManque])

  // ----- "Performance" : séries mensuelles, détail période sélectionnée -----
  useEffect(() => {
    if (!stationIdsActifs.length) return
    supabase.from('charges').select('mois,categorie,montant').in('station_id', stationIdsActifs).then(({ data }) => setCharges(data || []))
  }, [stationIdsKey])
  useEffect(() => {
    if (!uniteMode || !stationIdsActifs.length || poleEvolution === 'carburant') { setPoleUniteSeries([]); return }
    const from = fenetre12From, to = fenetre12To
    ;(async () => {
      const byMonth = {}
      if (poleEvolution === 'gaz') {
        const { data } = await supabase.from('daily_reports').select('report_date,gaz_vendu_3,gaz_vendu_6,gaz_vendu_12,gaz_vendu_38').in('station_id', stationIdsActifs).gte('report_date', from).lte('report_date', to)
        for (const r of (data || [])) { const m = r.report_date.slice(0, 7); byMonth[m] = (byMonth[m] || 0) + N(r.gaz_vendu_3) + N(r.gaz_vendu_6) + N(r.gaz_vendu_12) + N(r.gaz_vendu_38) }
      } else if (poleEvolution === 'superette') {
        const { data } = await supabase.from('superette_sales').select('report_date,quantite').in('station_id', stationIdsActifs).gte('report_date', from).lte('report_date', to)
        for (const r of (data || [])) { const m = r.report_date.slice(0, 7); byMonth[m] = (byMonth[m] || 0) + N(r.quantite) }
      } else if (poleEvolution === 'lubrifiant') {
        const { data } = await supabase.from('v_sorties_deduites').select('report_date,sortie_deduite').in('station_id', stationIdsActifs).eq('categorie', 'lubrifiant').gte('report_date', from).lte('report_date', to)
        for (const r of (data || [])) { const m = r.report_date.slice(0, 7); byMonth[m] = (byMonth[m] || 0) + Math.max(0, N(r.sortie_deduite)) }
      }
      setPoleUniteSeries(Object.entries(byMonth).sort(([a], [b]) => a.localeCompare(b)).map(([mois, value]) => ({ mois, value })))
    })()
  }, [uniteMode, poleEvolution, stationIdsKey, fenetre12From, fenetre12To])
  // Un produit peut avoir un prix propre à cette station (migration_v230) — récupère la ligne
  // partagée ET celle de la station, réduites à une seule ligne par produit (lib/products.js).
  useEffect(() => {
    if (!stationId) return
    orStationOuPartage(supabase.from('products').select('nom,categorie,station_id,prix_vente').eq('categorie', 'gaz'), stationId).then(({ data }) => { const m = {}; for (const p of resolveProductsForStation(data, stationId)) m[p.nom] = N(p.prix_vente); setGazPrices(m) })
    orStationOuPartage(supabase.from('products').select('nom,categorie,station_id,prix_vente').eq('categorie', 'lubrifiant'), stationId).then(({ data }) => { const m = {}; for (const p of resolveProductsForStation(data, stationId)) m[p.nom] = N(p.prix_vente); setLubPrices(m) })
  }, [stationId])
  useEffect(() => {
    if (!stationIdsActifs.length) return
    const { from, to } = periodBounds(year, month)
    ;(async () => {
      const [dr, exp, sup, lub, recCarb, recGazLub] = await Promise.all([
        supabase.from('daily_reports').select('ess_litres,ess_pu,ess_bon,ess_espece,gas_litres,gas_pu,gas_bon,gas_espece,gaz_vendu_3,gaz_vendu_6,gaz_vendu_12,gaz_vendu_38').in('station_id', stationIdsActifs).gte('report_date', from).lte('report_date', to),
        supabase.from('expenses').select('categorie,montant,non_cash').in('station_id', stationIdsActifs).gte('report_date', from).lte('report_date', to),
        supabase.from('superette_sales').select('nom,montant,quantite').in('station_id', stationIdsActifs).gte('report_date', from).lte('report_date', to),
        supabase.from('v_sorties_deduites').select('produit,sortie_deduite').in('station_id', stationIdsActifs).eq('categorie', 'lubrifiant').gte('report_date', from).lte('report_date', to),
        // "Livraisons / achats" (résumé ci-dessous) : vrais achats réceptionnés, pas la table
        // deliveries (déclaration manuelle quasi jamais utilisée — 2 lignes sans montant sur
        // toute la durée de l'appli, signalé par l'utilisateur). Carburant : order_receptions.
        // montant est renseigné (contrairement à gaz/lubrifiant, où le coût est sur la commande
        // elle-même, voir recGazLub) — daté par sa propre réception, pas par le lancement.
        supabase.from('order_receptions').select('report_date,montant').in('station_id', stationIdsActifs).gte('report_date', from).lte('report_date', to),
        // Gaz/lubrifiant : commandes marquées reçues, datées par fuel_orders.report_date (la
        // date de réception, distincte de date_lancement) — montant_paiement porte le coût,
        // jamais order_receptions.montant pour ces deux catégories (toujours vide).
        supabase.from('fuel_orders').select('categorie,montant_paiement').in('station_id', stationIdsActifs).in('categorie', ['gaz', 'lubrifiant']).eq('statut', 'recue').gte('report_date', from).lte('report_date', to),
      ])
      setPolePeriod({ dr: dr.data || [], exp: exp.data || [], sup: sup.data || [], lub: lub.data || [] })
      const achatCarburant = (recCarb.data || []).reduce((s, r) => s + N(r.montant), 0)
      const achatGazLub = (recGazLub.data || []).reduce((s, r) => s + N(r.montant_paiement), 0)
      const achatSuperette = (exp.data || []).filter(e => e.categorie === 'SUPERETTE').reduce((s, e) => s + N(e.montant), 0)
      setTotAchats(achatCarburant + achatGazLub + achatSuperette)
    })()
  }, [stationIdsKey, year, month])

  // "Réconciliation versements (par mois)" doit suivre les vraies périodes de versement, pas une
  // simple comparaison espèces/versé par mois calendaire — un versement clôturé le 1er du mois
  // suivant couvre des espèces du mois précédent, donnant à tort 0% de couverture ce mois-là et
  // >100% le mois suivant (signalé par l'utilisateur, vérifié faux sur des données réelles). Même
  // calcul période par période que "Manque à verser par pôle" (Aujourd'hui), mais regroupé par
  // mois du jour considéré plutôt que figé sur un seul mois sélectionné.
  useEffect(() => {
    if (!stationIdsActifs.length) return
    const from = fenetre12From, to = fenetre12To
    ;(async () => {
      const [recon, exp] = await Promise.all([
        supabase.from('v_pole_recon_jour').select('*').in('station_id', stationIdsActifs).gte('report_date', from).lte('report_date', to),
        supabase.from('expenses').select('report_date,categorie,montant,non_cash,poles').in('station_id', stationIdsActifs).gte('report_date', from).lte('report_date', to),
      ])
      const manqueByMoisPole = {}
      const ensure = (m) => manqueByMoisPole[m] || (manqueByMoisPole[m] = { carburant: 0, gaz_lub: 0, superette: 0 })
      for (const g of (recon.data || [])) {
        const m = g.report_date.slice(0, 7)
        if (!['carburant', 'gaz_lub', 'superette'].includes(g.pole_groupe)) continue
        const slot = ensure(m)
        if (N(g.nb_cloture) > 0 && g.recette_cloture != null) slot[g.pole_groupe] += N(g.recette_cloture) - N(g.verse)
        else if (!g.couvert) slot[g.pole_groupe] += N(g.espece)
      }
      for (const e of (exp.data || [])) {
        if (e.non_cash) continue
        const m = (e.report_date || '').slice(0, 7)
        const slot = ensure(m)
        if (Array.isArray(e.poles) && e.poles.length > 0) {
          for (const po of e.poles) {
            const g = po.pole === 'carburant' ? 'carburant' : (['gaz', 'lubrifiant', 'gaz_lubrifiant'].includes(po.pole) ? 'gaz_lub' : 'superette')
            slot[g] -= N(po.montant)
          }
        } else if (String(e.categorie || '').toUpperCase() === 'SUPERETTE') slot.superette -= N(e.montant)
        else slot.carburant -= N(e.montant)
      }
      const totaux = {}
      for (const [m, p] of Object.entries(manqueByMoisPole)) totaux[m] = p.carburant + p.gaz_lub + p.superette
      setManqueParMois(totaux)
    })()
  }, [stationIdsKey, fenetre12From, fenetre12To])

  // RÉSULTAT (bénéfice/perte réel, commissions + loyer + pertes — même calcul que Finance.jsx,
  // migration_v223) : le signal qui doit vraiment sauter aux yeux pour juger la santé de la
  // station, demandé par l'utilisateur en tête de Performance — le CA/les charges déclarées
  // ci-dessus ne sont qu'une approximation. resultat_mensuel() est par station (pas de version
  // consolidée) et exige view_finance (pas seulement view_dashboard) — appelée par station
  // active et sommée mois par mois ; si aucun appel ne passe (droit absent), la section reste
  // masquée plutôt que de faire échouer toute la page.
  useEffect(() => {
    if (!stationIdsActifs.length) { setResultatHisto(null); return }
    Promise.all(stationIdsActifs.map(id => supabase.rpc('resultat_mensuel', { p_station_id: id, p_mois_historique: 12 })))
      .then(results => {
        const ok = results.filter(r => !r.error && r.data)
        if (!ok.length) { setResultatHisto(null); return }
        const parMois = {}
        for (const r of ok) for (const row of r.data) {
          const p = parMois[row.mois] || (parMois[row.mois] = { mois: row.mois, resultat: 0, produits: 0, charges: 0 })
          p.resultat += N(row.resultat); p.produits += N(row.produits); p.charges += N(row.charges)
        }
        setResultatHisto(fenetre12Mois.map(m => parMois[m] || { mois: m, resultat: 0, produits: 0, charges: 0 }))
      })
  }, [stationIdsKey, fenetre12From])

  const years = useMemo(() => [...new Set([...months.map(m => m.mois.slice(0, 4)), td.slice(0, 4)])].sort(), [months])
  const fm12 = fenetre12Mois.map(mois => months.find(m => m.mois === mois) || { mois })
  const gazEtatsAgg = useMemo(() => {
    if (!vueConsolidee) return gazEtats
    const byTaille = {}
    for (const g of gazEtats) {
      const t = byTaille[g.taille] || { taille: g.taille, pleines_stock: 0, vides_stock: 0, consignees_circulation: 0, consigne_nette_f: 0 }
      t.pleines_stock += N(g.pleines_stock); t.vides_stock += N(g.vides_stock)
      t.consignees_circulation += N(g.consignees_circulation); t.consigne_nette_f += N(g.consigne_nette_f)
      byTaille[g.taille] = t
    }
    return Object.values(byTaille)
  }, [gazEtats, vueConsolidee])

  if (loading && !stock && !months.length) return <Panel><p style={{ font: '400 14px/1.25 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>Chargement…</p></Panel>
  const L = (v) => loading && !months.length ? '…' : v

  const fm = months.filter(m => (year === 'all' || m.mois.slice(0, 4) === year) && (month === 'all' || m.mois.slice(5, 7) === month))
  const sum = (k) => fm.reduce((s, m) => s + N(m[k]), 0)
  const totBon = sum('ventes_bon'), totCash = sum('recettes_especes'), totVerse = sum('total_verse')
  const caTotal = totBon + totCash
  const pctBon = caTotal ? Math.round(100 * totBon / caTotal) : null
  const pctEsp = caTotal ? Math.round(100 * totCash / caTotal) : null
  const totMarge = sum('commission_carburant')

  const REVENU_CAT = 'AUTRES_PRODUITS'
  const totChargesAuto = polePeriod.exp.filter(e => e.categorie === 'SBEE' || e.categorie === 'CARBURANT').reduce((s, e) => s + N(e.montant), 0)
  const chargeInPeriod = (m) => year === 'all' ? true : month === 'all' ? (m || '').startsWith(year) : m === `${year}-${month}`
  const totChargesManuel = charges.filter(c => c.categorie !== REVENU_CAT && chargeInPeriod(c.mois)).reduce((s, c) => s + N(c.montant), 0)
  const totChargesDeclarees = totChargesAuto + totChargesManuel

  const chart = fm12.map(m => ({ mois: m.mois.slice(2), 'Ventes bon': Math.round(N(m.ventes_bon)), 'Espèces': Math.round(N(m.recettes_especes)), 'Versé': Math.round(N(m.total_verse)) }))
  const caParPole = [
    { name: 'Carburant', value: sum('ca_carburant') }, { name: 'Gaz', value: sum('ventes_gaz') },
    { name: 'Lubrifiant', value: sum('ventes_lubrifiant') }, { name: 'Supérette', value: sum('ventes_superette') },
  ].filter(r => r.value > 0)
  const chartPoles = fm12.map(m => ({
    mois: m.mois.slice(2), Carburant: Math.round(N(m.ca_carburant)), Gaz: Math.round(N(m.ventes_gaz)),
    Lubrifiant: Math.round(N(m.ventes_lubrifiant)), Supérette: Math.round(N(m.ventes_superette)),
  }))
  const DEP_CAT_LABELS = {
    SBEE: 'SBEE (électricité)', SUPERETTE: 'Dépenses supérette (gérant)', CARBURANT: 'Carburant (prélèvement propriétaire)', AUTRE: 'Autre',
    LOYER: 'Loyer', SALAIRES: 'Salaires', PRELEVEMENT_GERANT: 'Prélèvement gérant', IMPOTS: 'Impôts', HONORAIRES: 'Honoraires',
    PRESTATIONS: 'Prestations', PERTE_VENTE_CARBURANT: 'Perte vente carburant', SONEB: 'SONEB (eau)', TELEPHONE: 'Téléphone',
  }
  const depensesParCat = (() => {
    const totals = {}
    for (const e of polePeriod.exp) { const k = (e.categorie || 'AUTRE').toUpperCase(); totals[k] = (totals[k] || 0) + N(e.montant) }
    for (const c of charges) { if (c.categorie === REVENU_CAT || !chargeInPeriod(c.mois)) continue; totals[c.categorie] = (totals[c.categorie] || 0) + N(c.montant) }
    return Object.entries(totals).filter(([, v]) => v > 0).map(([k, v]) => ({ name: DEP_CAT_LABELS[k] || k, value: v })).sort((a, b) => b.value - a.value)
  })()
  const DEP_CAT_COLORS = { 'SBEE (électricité)': 'var(--state-warn)', 'Carburant (prélèvement propriétaire)': 'var(--accent)' }

  const SUP_TOP_N = 6
  const topN = (rows) => { if (rows.length <= SUP_TOP_N) return rows; const top = rows.slice(0, SUP_TOP_N); const reste = rows.slice(SUP_TOP_N).reduce((s, r) => s + r.value, 0); return [...top, { name: 'Autres articles', value: reste }] }
  const carburantMix = (uniteMode
    ? [{ name: 'Essence', value: polePeriod.dr.reduce((s, r) => s + N(r.ess_litres), 0) }, { name: 'Gasoil', value: polePeriod.dr.reduce((s, r) => s + N(r.gas_litres), 0) }]
    : [
        { name: 'Essence', value: polePeriod.dr.reduce((s, r) => s + (N(r.ess_pu) > 0 ? N(r.ess_litres) * N(r.ess_pu) : N(r.ess_bon) + N(r.ess_espece)), 0) },
        { name: 'Gasoil', value: polePeriod.dr.reduce((s, r) => s + (N(r.gas_pu) > 0 ? N(r.gas_litres) * N(r.gas_pu) : N(r.gas_bon) + N(r.gas_espece)), 0) },
      ]).filter(r => r.value > 0)
  const CARBURANT_MIX_COLORS = { Essence: 'var(--accent)', Gasoil: 'var(--state-info)' }
  const gazMix = ['3 kg', '6 kg', '12 kg', '38 kg'].map(nom => {
    const qte = polePeriod.dr.reduce((s, r) => s + N(r['gaz_vendu_' + nom.replace(' kg', '')]), 0)
    return { name: nom, value: uniteMode ? qte : qte * N(gazPrices[nom]) }
  }).filter(r => r.value > 0)
  const superetteMix = (() => {
    const totals = {}; const field = uniteMode ? 'quantite' : 'montant'
    for (const s of polePeriod.sup) { const k = s.nom || 'Autre'; totals[k] = (totals[k] || 0) + N(s[field]) }
    return topN(Object.entries(totals).filter(([, v]) => v > 0).map(([k, v]) => ({ name: k, value: v })).sort((a, b) => b.value - a.value))
  })()
  const lubrifiantMix = (() => {
    const totals = {}
    for (const r of polePeriod.lub) { totals[r.produit] = (totals[r.produit] || 0) + Math.max(0, N(r.sortie_deduite)) }
    return topN(Object.entries(totals).map(([k, v]) => ({ name: k, value: uniteMode ? v : v * N(lubPrices[k]) })).filter(r => r.value > 0).sort((a, b) => b.value - a.value))
  })()

  const DETAIL_POLE_OPTIONS = [
    { value: 'carburant', label: 'Carburant', data: carburantMix, colors: CARBURANT_MIX_COLORS, empty: 'Pas de ventes carburant sur la période.' },
    { value: 'gaz', label: 'Gaz', data: gazMix, colors: {}, empty: 'Pas de ventes gaz sur la période.', note: !uniteMode && "Estimé : quantité vendue × prix de vente actuel (le prix historique n'est pas conservé)." },
    { value: 'superette', label: 'Supérette', data: superetteMix, colors: {}, meta: polePeriod.sup.length ? `top ${Math.min(SUP_TOP_N, superetteMix.length)}` : undefined, empty: 'Pas de vente supérette détaillée sur la période (nécessite la saisie vendeuse par article).' },
    { value: 'lubrifiant', label: 'Lubrifiant', data: lubrifiantMix, colors: {}, meta: polePeriod.lub.length ? `top ${Math.min(SUP_TOP_N, lubrifiantMix.length)}` : undefined, empty: 'Pas de consommation déduite sur la période (aucun relevé de stock lubrifiant consécutif).', note: "Déduit des relevés de stock successifs (stock veille + entrées − stock jour), pas d'une vente saisie directement." + (!uniteMode ? ' Valeur estimée au prix actuel.' : '') },
  ]
  const detail = DETAIL_POLE_OPTIONS.find(o => o.value === detailPole) || DETAIL_POLE_OPTIONS[0]

  const POLE_EVOLUTION_OPTIONS = [{ value: 'carburant', label: 'Carburant' }, { value: 'gaz', label: 'Gaz' }, { value: 'superette', label: 'Supérette' }, { value: 'lubrifiant', label: 'Lubrifiant' }]
  const POLE_EVOLUTION_UNIT = { carburant: 'L', gaz: 'bout.', superette: 'unités', lubrifiant: 'unités' }
  const chartPoleUnite = (poleEvolution === 'carburant' ? fm12.map(m => ({ mois: m.mois.slice(2), value: Math.round(N(m.litres_carburant)) })) : poleUniteSeries.map(r => ({ mois: r.mois.slice(2), value: Math.round(r.value) })))

  const reconColumns = [
    { key: 'mois', header: 'Mois' },
    { key: 'esp', header: 'Espèces', numeric: true, align: 'right', render: m => fcfa(N(m.recettes_especes)) },
    { key: 'ver', header: 'Versé', numeric: true, align: 'right', render: m => fcfa(N(m.total_verse)) },
    { key: 'ecart', header: 'Écart', numeric: true, align: 'right', render: m => { const ec = N(manqueParMois[m.mois]); return <span title="Manque réel, en suivant chaque période de versement (pas une simple différence espèces − versé du mois calendaire)" style={{ color: ec > 0.5 ? 'var(--state-alarm)' : 'var(--text-body)' }}>{fcfa(ec)}</span> } },
    { key: 'couv', header: 'Couv.', numeric: true, align: 'right', render: m => { const esp = N(m.recettes_especes), ec = N(manqueParMois[m.mois]); const cov = esp ? Math.round(100 * (esp - ec) / esp) : 0; return <span style={{ color: cov >= 90 ? 'var(--state-ok)' : cov >= 60 ? 'var(--state-warn)' : 'var(--state-alarm)' }}>{cov}%</span> } },
  ]

  // ----- "Aujourd'hui" : dérivés -----
  const manqueTotal = manque.carburant + manque.gaz_lub + manque.superette
  const joursManquants = [...new Set(alerts.filter(a => a.type === 'POINT_MANQUANT').map(a => a.report_date))].sort().reverse()
  const otherAlerts = alerts.filter(a => a.type !== 'POINT_MANQUANT')
  const topAlerts = otherAlerts.slice(0, 5)
  const nombreMachines = Math.min(MAX_MACHINES, Math.max(1, N(current?.nombre_machines) || 4))
  const pumps = machineNums(nombreMachines).map(n => ({ n, eStatus: pumpStatus(pumpRows, `e${n}`, pompeInactiveApres), gStatus: pumpStatus(pumpRows, `g${n}`, pompeInactiveApres) }))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-6)' }}>
      {vueConsolidee && (
        <AlertBanner tone="info" title="Vue consolidée">
          Chiffres additionnés sur : {stations.map(s => s.nom).join(', ')} — choisissez une station précise dans le sélecteur en haut pour revenir à une vue simple.
        </AlertBanner>
      )}

      {peutAujourdhui && peutPerformance && (
        <div style={{ display: 'flex', gap: 'var(--sp-2)' }}>
          <Button tone={vue === 'aujourdhui' ? 'dark' : 'neutral'} icon="clipboard-list" onClick={() => setVue('aujourdhui')}>Aujourd'hui</Button>
          <Button tone={vue === 'performance' ? 'dark' : 'neutral'} icon="layout-dashboard" onClick={() => setVue('performance')}>Performance</Button>
        </div>
      )}

      {/* ===== "Aujourd'hui", reprise à l'identique de l'ancien Journal de bord — l'utilisateur
          voulait la fusion avec bascule, pas un remaniement de cette vue. ===== */}
      {vue === 'aujourdhui' && peutAujourdhui && <>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'var(--sp-4)' }}>
          <Kpi label="Manque à verser (mois)" value={fcfa(manqueTotal)} status={manqueTotal > 0 ? 'alarm' : 'ok'} />
          <Kpi label="Pertes carburant (mois)" value={fcfa(N(pertes?.perte_montant))} status={N(pertes?.perte_na_montant) > 0 ? 'alarm' : 'ok'}
            sub={N(pertes?.perte_na_montant) > 0 ? `dont ${fcfa(pertes.perte_na_montant)} hors seuil (${Math.round(N(pertes.perte_na_litres)).toLocaleString('fr-FR')} L)` : 'tout dans le seuil de tolérance'} />
          <Kpi label="Bons en cours" value={stock?.bons_restant != null ? fcfa(stock.bons_restant) : '—'}
            sub={N(stock?.bons_utilises_depuis) > 0 ? `dont ${fcfa(stock.bons_utilises_depuis)} engagés en commandes` : ''}
            status={stock?.bons_restant != null && stock.bons_restant < 0 ? 'alarm' : undefined} />
          {gazEtats.length > 0 && (
            <KpiClicable ouvert={showGazDetail} onToggle={() => setShowGazDetail(v => !v)} icon="chevron-down"
              label="Bouteilles gaz" value={gazEtats.reduce((s, g) => s + N(g.pleines_stock), 0)} unit="pleines"
              sub={`${gazEtats.reduce((s, g) => s + N(g.vides_stock), 0)} vides · ${gazEtats.reduce((s, g) => s + N(g.consignees_circulation), 0)} consignées`} />
          )}
          {has('ecart_jauge') && ecartJauge && (ecartJauge.ecart_ess_cumule != null || ecartJauge.ecart_gas_cumule != null) && (
            vueConsolidee && stockParStation.length > 0 ? (
              <KpiClicable ouvert={showEcartDetail} onToggle={() => setShowEcartDetail(v => !v)} icon="chevron-down"
                label="Écart de jauge (cumulé ce mois)"
                value={`${N(ecartJauge.ecart_ess_cumule) > 0 ? '+' : ''}${Math.round(N(ecartJauge.ecart_ess_cumule))} L ess.`}
                sub={`Gasoil : ${N(ecartJauge.ecart_gas_cumule) > 0 ? '+' : ''}${Math.round(N(ecartJauge.ecart_gas_cumule))} L`}
                status={(Math.abs(N(ecartJauge.ecart_ess_cumule)) > 300 || Math.abs(N(ecartJauge.ecart_gas_cumule)) > 300) ? 'alarm' : 'ok'} />
            ) : (
              <Kpi label="Écart de jauge (cumulé ce mois)"
                value={`${N(ecartJauge.ecart_ess_cumule) > 0 ? '+' : ''}${Math.round(N(ecartJauge.ecart_ess_cumule))} L ess.`}
                sub={`Gasoil : ${N(ecartJauge.ecart_gas_cumule) > 0 ? '+' : ''}${Math.round(N(ecartJauge.ecart_gas_cumule))} L`}
                status={(Math.abs(N(ecartJauge.ecart_ess_cumule)) > 300 || Math.abs(N(ecartJauge.ecart_gas_cumule)) > 300) ? 'alarm' : 'ok'} />
            )
          )}
        </div>
        {showGazDetail && gazEtats.length > 0 && (
          <Panel title="Stock de gaz par taille" flush>
            <div style={{ padding: 'var(--gutter-panel)' }}>
              <DataTable columns={[
                { key: 'taille', header: 'Taille', render: g => g.taille },
                { key: 'pleines', header: 'Pleines', numeric: true, align: 'right', render: g => Math.round(N(g.pleines_stock)) },
                { key: 'vides', header: 'Vides', numeric: true, align: 'right', render: g => N(g.vides_stock) },
                { key: 'consignees', header: 'Consignées en circulation', numeric: true, align: 'right', render: g => N(g.consignees_circulation) },
                { key: 'consigne_f', header: 'Consigne nette (F)', numeric: true, align: 'right', render: g => fcfa(g.consigne_nette_f) },
              ]} rows={[...gazEtatsAgg].sort((a, b) => parseInt(a.taille) - parseInt(b.taille)).map(g => ({ ...g, id: g.taille }))} />
            </div>
          </Panel>
        )}
        {showEcartDetail && vueConsolidee && stockParStation.length > 0 && (
          <Panel title="Autonomie & écart de jauge par station" meta="ne s'additionnent pas, affichés séparément" flush>
            <div style={{ padding: 'var(--gutter-panel)' }}>
              <DataTable columns={[
                { key: 'station_nom', header: 'Station' },
                { key: 'jours_essence', header: 'Autonomie essence', numeric: true, align: 'right', render: r => r.jours_essence != null ? `${r.jours_essence} j` : '—' },
                { key: 'jours_gasoil', header: 'Autonomie gasoil', numeric: true, align: 'right', render: r => r.jours_gasoil != null ? `${r.jours_gasoil} j` : '—' },
                { key: 'ecart_ess_cumule', header: 'Écart jauge essence', numeric: true, align: 'right', render: r => r.ecart_ess_cumule != null ? `${N(r.ecart_ess_cumule) > 0 ? '+' : ''}${Math.round(N(r.ecart_ess_cumule))} L` : '—' },
                { key: 'ecart_gas_cumule', header: 'Écart jauge gasoil', numeric: true, align: 'right', render: r => r.ecart_gas_cumule != null ? `${N(r.ecart_gas_cumule) > 0 ? '+' : ''}${Math.round(N(r.ecart_gas_cumule))} L` : '—' },
              ]} rows={stockParStation.map(r => ({ ...r, id: r.station_id }))} />
            </div>
          </Panel>
        )}

        <div style={{ display: 'flex', gap: 'var(--sp-6)', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 280px' }}>
            <Panel title="État des cuves" style={{ height: '100%' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
                <GaugeBar value={N(forecast?.ess_stock)} max={N(current?.capacite_essence) || 20000} label="Essence" valueLabel={`${Math.round(N(forecast?.ess_stock)).toLocaleString('fr-FR')} / ${(N(current?.capacite_essence) || 20000).toLocaleString('fr-FR')} L`} />
                <GaugeBar value={N(forecast?.gas_stock)} max={N(current?.capacite_gasoil) || 20000} label="Gasoil" valueLabel={`${Math.round(N(forecast?.gas_stock)).toLocaleString('fr-FR')} / ${(N(current?.capacite_gasoil) || 20000).toLocaleString('fr-FR')} L`} />
              </div>
            </Panel>
          </div>
          <div style={{ flex: '2 1 480px' }}>
            <Panel title="Pompes" meta={`sur les ${pompeInactiveApres} derniers relevés`} style={{ height: '100%' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 'var(--sp-4)' }}>
                {pumps.map(m => (
                  <div key={m.n} style={{ padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', border: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-2)' }}><Icon name="fuel" size={13} color="var(--text-muted)" /><span style={{ font: 'var(--fw-semibold) 13px/1.25 var(--font-ui)', color: 'var(--text-muted)' }}>Machine {m.n}</span></div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span style={{ font: '400 14px/1.25 var(--font-ui)', color: 'var(--text-body)' }}>Essence (E{m.n})</span><Badge tone={m.eStatus === 'active' ? 'ok' : m.eStatus === 'inactive' ? 'alarm' : 'idle'}>{m.eStatus === 'active' ? 'Active' : m.eStatus === 'inactive' ? 'Hors service' : '—'}</Badge></div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span style={{ font: '400 14px/1.25 var(--font-ui)', color: 'var(--text-body)' }}>Gasoil (G{m.n})</span><Badge tone={m.gStatus === 'active' ? 'ok' : m.gStatus === 'inactive' ? 'alarm' : 'idle'}>{m.gStatus === 'active' ? 'Active' : m.gStatus === 'inactive' ? 'Hors service' : '—'}</Badge></div>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
        </div>

        <Panel title="Manque à verser par pôle"
          actions={<Input type="month" size="sm" value={moisManque} max={today().slice(0, 7)} onChange={e => e.target.value && setMoisManque(e.target.value)} style={{ width: 160 }} />}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
            <PoleLine label="Carburant" value={manque.carburant} />
            {depGeneral > 0 && <p style={{ font: '400 13px/1.3 var(--font-ui)', color: 'var(--text-muted)', margin: '0 0 0 var(--sp-4)' }}>dont {fcfa(depGeneral)} de dépenses payées depuis cette caisse déjà déduites</p>}
            <PoleLine label="Gaz + Lubrifiant" value={manque.gaz_lub} />
            <PoleLine label="Supérette" value={manque.superette} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'var(--sp-3) var(--sp-4)', borderTop: '1px solid var(--border-default)', marginTop: 'var(--sp-2)' }}>
              <span style={{ font: 'var(--fw-semibold) 15px/1.3 var(--font-ui)', color: 'var(--text-primary)' }}>= Cash non tracé (mois)</span>
              <span style={{ font: '600 15px/1.25 var(--font-data)', color: manqueTotal > 0 ? 'var(--state-alarm)' : 'var(--state-ok)' }}>{fcfa(manqueTotal)}</span>
            </div>
          </div>
        </Panel>

        <div style={{ display: 'flex', gap: 'var(--sp-6)', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 380px', minWidth: 0 }}>
            <Panel title="Aujourd'hui — à faire" meta={frDate(today())} style={{ height: '100%' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
                {CHECKLIST.map(c => {
                  const done = moments.has(c.key)
                  return (
                    <div key={c.key} style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--sp-4)', padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', borderLeft: 'var(--bw-accent) solid var(--state-' + (done ? 'ok' : 'warn') + ')' }}>
                      <Icon name={done ? 'check' : 'triangle-alert'} size={16} color={done ? 'var(--state-ok)' : 'var(--state-warn)'} style={{ marginTop: 2 }} />
                      <div style={{ flex: 1 }}>
                        <div style={{ font: 'var(--fw-semibold) 15px/1.2 var(--font-ui)', color: 'var(--text-primary)' }}>{c.label}</div>
                        {!done && <div style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 'var(--sp-2)' }}>{c.hint}</div>}
                      </div>
                      {done ? <Badge tone="ok">Envoyé</Badge> : <Button size="sm" tone="dark" onClick={() => nav(`/saisie?moment=${c.key}`)}>Faire</Button>}
                    </div>
                  )
                })}
                {pendingCount > 0 && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-4)', padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', borderLeft: 'var(--bw-accent) solid var(--state-info)' }}>
                    <Icon name="truck" size={16} color="var(--state-info)" />
                    <div style={{ flex: 1, font: '400 15px/1.3 var(--font-ui)', color: 'var(--text-body)' }}>{pendingCount} commande{pendingCount > 1 ? 's' : ''} en attente de réception</div>
                    <Button size="sm" tone="dark" onClick={() => nav('/saisie')}>Réceptionner</Button>
                  </div>
                )}
              </div>
            </Panel>
          </div>

          <div style={{ flex: '1 1 380px', minWidth: 0 }}>
            <Panel title="Alertes récentes" meta={`${alerts.length}`} flush style={{ height: '100%' }}>
              {(joursManquants.length || topAlerts.length)
                ? <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', padding: 'var(--gutter-panel)' }}>
                    {joursManquants.length > 0 && (
                      <AlertBanner tone="alarm" title={joursManquants.length > 1 ? `${joursManquants.length} jours sans aucune saisie` : 'Jour sans aucune saisie'}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)', marginTop: 'var(--sp-2)' }}>
                          {joursManquants.map(d => (
                            <div key={d} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--sp-3)' }}>
                              <span>{frDate(d)} — rien envoyé</span><Button size="sm" onClick={() => nav(`/saisie?date=${d}`)}>Rattraper</Button>
                            </div>
                          ))}
                        </div>
                      </AlertBanner>
                    )}
                    {topAlerts.map((a, i) => {
                      const meta = ALERT_TONES[a.type] || { label: a.type, tone: 'info' }
                      const titre = vueConsolidee ? `${meta.label} — ${nomStation(a.station_id)}` : meta.label
                      return (
                        <AlertBanner key={i} tone={meta.tone} title={titre} timestamp={frDate(a.report_date)}
                          action={a.report_date && <Button size="sm" onClick={() => { if (vueConsolidee) setStationId(a.station_id); nav(`/saisie?date=${a.report_date}`) }}>Traiter</Button>}>
                          {a.detail}
                        </AlertBanner>
                      )
                    })}
                    {otherAlerts.length > topAlerts.length && <p style={{ font: '400 14px/1.25 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>+ {otherAlerts.length - topAlerts.length} autre(s) alerte(s) — voir Alertes.</p>}
                  </div>
                : <PanelEmpty icon="check" label="Aucune alerte" />}
            </Panel>
          </div>
        </div>
      </>}

      {vue === 'performance' && peutPerformance && <>
        {resultatHisto && (
          <Panel title="RÉSULTAT" meta="12 derniers mois — produits, charges et ce qu'il en reste" status={resultatHisto.length && N(resultatHisto[resultatHisto.length - 1].resultat) < 0 ? 'alarm' : 'ok'}>
            <div style={{ width: '100%', height: 260 }}>
              <ResponsiveContainer>
                <LineChart data={resultatHisto} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <XAxis dataKey="mois" fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} />
                  <YAxis fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} width={64} tickFormatter={v => fcfa(v)} />
                  <Tooltip formatter={v => fcfa(v)} contentStyle={{ background: 'var(--surface-panel)', border: 0, borderRadius: 'var(--radius-1)', boxShadow: 'var(--shadow-pop)', font: '13px var(--font-ui)' }} />
                  <Legend wrapperStyle={{ font: '13px var(--font-ui)' }} />
                  <ReferenceLine y={0} stroke="var(--border-default)" />
                  <Line type="monotone" dataKey="produits" name="Produits" stroke="var(--vert-pump)" strokeWidth={1.5} strokeDasharray="4 3" dot={{ r: 3, fill: 'var(--vert-pump)' }} />
                  <Line type="monotone" dataKey="charges" name="Charges" stroke="var(--rouge)" strokeWidth={1.5} strokeDasharray="4 3" dot={{ r: 3, fill: 'var(--rouge)' }} />
                  <Line type="monotone" dataKey="resultat" name="Résultat" stroke="var(--nuit)" strokeWidth={3}
                    dot={({ cx, cy, payload, key }) => <circle key={key} cx={cx} cy={cy} r={5} fill={payload.resultat < 0 ? 'var(--rouge)' : 'var(--vert-pump)'} />}
                    activeDot={{ r: 7 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        )}

        <Panel title="Période pour le résumé et les répartitions ci-dessous" bodyStyle={{ display: 'none' }} actions={
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--sp-3)', paddingBottom: 'var(--gutter-panel)' }}>
            <PeriodPicker multiple={false} years={year === 'all' ? [] : [year]} months={month === 'all' ? [] : [month]}
              setYears={ys => setYear(ys[0] || 'all')} setMonths={ms => setMonth(ms[0] || 'all')} availableYears={years} />
            {(year !== 'all' || month !== 'all') && <Button size="sm" onClick={() => { setYear('all'); setMonth('all') }}>Réinitialiser</Button>}
            <Tag>{sum('jours')} jour(s)</Tag>
          </div>
        } />
        <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: '0 0 var(--sp-2)' }}>
          Ce sélecteur ne change que le résumé, les répartitions et le détail par produit ci-dessous — le RÉSULTAT et les graphiques d'évolution plus bas restent toujours sur les 12 derniers mois.
        </p>

        <SectionLabel>Résumé de la période</SectionLabel>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 'var(--sp-4)' }}>
          <Kpi label="CA total" value={L(fcfa(caTotal))} sub={`${pctEsp ?? 0}% espèces · ${pctBon ?? 0}% à bon`} />
          <Kpi label="Charges totales déclarées" value={L(fcfa(totChargesDeclarees))} sub="gérant (SBEE + carburant) + point financier" />
          <Kpi label="Versé banque" value={L(fcfa(totVerse))} />
          <Kpi label="Marge carburant" value={L(fcfa(totMarge))} sub="espèces + bon (marge réduite)" />
          <Kpi label="Achats réceptionnés" value={L(fcfa(totAchats))} sub="carburant + gaz/lubrifiant + supérette" />
        </div>

        <SectionLabel>Répartition par pôle & détail par produit</SectionLabel>
        <div style={{ display: 'flex', gap: 'var(--sp-6)', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 320px' }}>
            <Panel title="Répartition du CA par pôle" style={{ height: '100%' }}>
              {caParPole.length ? <PoleShare data={caParPole} colors={POLE_COLORS} /> : <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>Pas de ventes sur la période sélectionnée.</p>}
            </Panel>
          </div>
          <div style={{ flex: '1 1 320px' }}>
            <Panel title="Répartition des dépenses par catégorie" style={{ height: '100%' }}>
              {depensesParCat.length ? <PoleShare data={depensesParCat} colors={DEP_CAT_COLORS} /> : <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>Pas de dépense sur la période sélectionnée.</p>}
            </Panel>
          </div>
          <div style={{ flex: '1 1 320px' }}>
            <Panel title={`${detail.label} — détail`} meta={detail.meta} style={{ height: '100%' }}
              actions={<>
                <Select size="sm" value={detailPole} onChange={e => setDetailPole(e.target.value)} options={DETAIL_POLE_OPTIONS.map(o => ({ value: o.value, label: o.label }))} />
                <Button size="sm" tone={!uniteMode ? 'dark' : 'neutral'} onClick={() => setUniteMode(false)}>CFA</Button>
                <Button size="sm" tone={uniteMode ? 'dark' : 'neutral'} onClick={() => setUniteMode(true)}>Unité</Button>
              </>}>
              {detail.data.length ? <PoleShare data={detail.data} colors={detail.colors} unit={uniteMode ? POLE_EVOLUTION_UNIT[detail.value] : undefined} /> : <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>{detail.empty}</p>}
              {detail.note && <p style={{ font: '400 13px/1.3 var(--font-ui)', color: 'var(--text-muted)', margin: 'var(--sp-3) 0 0' }}>{detail.note}</p>}
            </Panel>
          </div>
        </div>

        <SectionLabel>Évolution mensuelle (12 derniers mois)</SectionLabel>
        <div style={{ display: 'flex', gap: 'var(--sp-6)', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 420px' }}>
            <Panel title="Ventes bon / espèces / versé" style={{ height: '100%' }}>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  <BarChart data={chart}>
                    <XAxis dataKey="mois" fontSize={12} stroke="var(--ardoise)" />
                    <YAxis fontSize={12} stroke="var(--ardoise)" tickFormatter={v => (v / 1e6).toFixed(0) + 'M'} />
                    <Tooltip formatter={v => fcfa(v)} contentStyle={{ background: 'var(--surface-panel)', border: 0, borderRadius: 'var(--radius-1)', boxShadow: 'var(--shadow-pop)', font: '13px var(--font-ui)' }} />
                    <Legend wrapperStyle={{ font: '13px var(--font-ui)' }} />
                    <Bar dataKey="Ventes bon" fill="var(--nuit)" radius={[5, 5, 0, 0]} /><Bar dataKey="Espèces" fill="var(--sauge)" radius={[5, 5, 0, 0]} /><Bar dataKey="Versé" fill="var(--vert-pump)" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>
          <div style={{ flex: '1 1 420px' }}>
            <Panel title="Par pôle" style={{ height: '100%' }} actions={uniteMode && <Select size="sm" value={poleEvolution} onChange={e => setPoleEvolution(e.target.value)} options={POLE_EVOLUTION_OPTIONS} />}>
              <div style={{ width: '100%', height: 280 }}>
                <ResponsiveContainer>
                  {uniteMode ? (
                    <BarChart data={chartPoleUnite}>
                      <XAxis dataKey="mois" fontSize={12} stroke="var(--ardoise)" /><YAxis fontSize={12} stroke="var(--ardoise)" />
                      <Tooltip formatter={v => `${Math.round(v).toLocaleString('fr-FR')} ${POLE_EVOLUTION_UNIT[poleEvolution]}`} contentStyle={{ background: 'var(--surface-panel)', border: 0, borderRadius: 'var(--radius-1)', boxShadow: 'var(--shadow-pop)', font: '13px var(--font-ui)' }} />
                      <Bar dataKey="value" name={POLE_EVOLUTION_OPTIONS.find(o => o.value === poleEvolution)?.label} fill={POLE_COLORS[POLE_EVOLUTION_OPTIONS.find(o => o.value === poleEvolution)?.label] || 'var(--vert-pump)'} radius={[5, 5, 0, 0]} />
                    </BarChart>
                  ) : (
                    <BarChart data={chartPoles}>
                      <XAxis dataKey="mois" fontSize={12} stroke="var(--ardoise)" /><YAxis fontSize={12} stroke="var(--ardoise)" tickFormatter={v => (v / 1e6).toFixed(0) + 'M'} />
                      <Tooltip formatter={v => fcfa(v)} contentStyle={{ background: 'var(--surface-panel)', border: 0, borderRadius: 'var(--radius-1)', boxShadow: 'var(--shadow-pop)', font: '13px var(--font-ui)' }} />
                      <Legend wrapperStyle={{ font: '13px var(--font-ui)' }} />
                      <Bar dataKey="Carburant" stackId="pole" fill={POLE_COLORS.Carburant} /><Bar dataKey="Lubrifiant" stackId="pole" fill={POLE_COLORS.Lubrifiant} />
                      <Bar dataKey="Gaz" stackId="pole" fill={POLE_COLORS.Gaz} /><Bar dataKey="Supérette" stackId="pole" fill={POLE_COLORS['Supérette']} />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>
        </div>

        <Panel title="Réconciliation versements (par mois)" meta="12 derniers mois" flush
          bodyStyle={openRecon ? undefined : { display: 'none' }}
          actions={<IconButton icon="chevron-down" size="sm" title={openRecon ? 'Masquer' : 'Afficher'} onClick={() => setOpenRecon(v => !v)} style={{ transform: openRecon ? 'rotate(180deg)' : 'none' }} />}>
          {(() => { const rows = fm12.filter(m => m.recettes_especes != null)
            return rows.length ? <DataTable columns={reconColumns} rows={rows.map(m => ({ ...m, id: m.mois }))} /> : <PanelEmpty icon="chart-column" label="Aucune donnée sur les 12 derniers mois" /> })()}
        </Panel>
      </>}
    </div>
  )
}

function SectionLabel({ children }) {
  return <div style={{ font: 'var(--fw-semibold) 14px/1.25 var(--font-ui)', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.03em', borderBottom: '1px solid var(--border-hairline)', paddingBottom: 'var(--sp-2)' }}>{children}</div>
}

function PoleLine({ label, value }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 'var(--sp-3) var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)' }}>
      <span style={{ font: '400 15px/1.3 var(--font-ui)', color: 'var(--text-body)' }}>{label}</span>
      <span style={{ font: '500 15px/1.25 var(--font-data)', color: value > 0 ? 'var(--state-alarm)' : 'var(--state-ok)' }}>{value < 0 ? '− ' + fcfa(Math.abs(value)) : fcfa(value)}</span>
    </div>
  )
}

// Camembert au-dessus, légende en dessous en vraie grille CSS (pastille | nom | valeur | %) —
// plus seulement centré/aligné proprement quelle que soit la longueur des noms (ancienne version
// côte à côte + flex "space-between" par ligne, signalée mal alignée une fois les panneaux
// resserrés à trois par ligne).
function PoleShare({ data, colors = {}, unit }) {
  const total = data.reduce((s, r) => s + r.value, 0)
  const colorOf = (r, i) => colors[r.name] || SIGNAL_PALETTE[i % SIGNAL_PALETTE.length]
  const fmt = unit ? (v => `${Math.round(v).toLocaleString('fr-FR')} ${unit}`) : fcfa
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 'var(--sp-4)' }}>
      <div style={{ width: 150, height: 150, flex: '0 0 auto' }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius={38} outerRadius={72} paddingAngle={2}>
              {data.map((r, i) => <Cell key={i} fill={colorOf(r, i)} />)}
            </Pie>
            <Tooltip formatter={v => fmt(v)} contentStyle={{ background: 'var(--surface-panel)', border: 0, borderRadius: 'var(--radius-1)', boxShadow: 'var(--shadow-pop)', font: '13px var(--font-ui)' }} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      {/* Nom sur sa propre ligne, jamais tronqué (peut passer à la ligne si besoin) — une
          grille à colonnes fixes coupait les noms longs à l'ellipse, illisible sur petit écran
          (signalé par l'utilisateur) ; valeur + part en dessous, alignées entre elles mais plus
          avec les lignes voisines — la lisibilité du nom prime sur l'alignement colonne par colonne. */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', width: '100%' }}>
        {data.map((r, i) => (
          <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-2)' }}>
              <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 'var(--radius-full)', background: colorOf(r, i), flex: '0 0 auto' }} />
              <span style={{ font: '400 14px/1.3 var(--font-ui)', color: 'var(--text-body)' }}>{r.name}</span>
            </div>
            <div style={{ paddingLeft: 'calc(10px + var(--sp-2))', font: '600 14px/1.3 var(--font-data)', color: 'var(--text-primary)', fontVariantNumeric: 'tabular-nums' }}>
              {fmt(r.value)} <span style={{ font: '400 13px/1.3 var(--font-ui)', color: 'var(--text-muted)' }}>({total ? Math.round(100 * r.value / total) : 0}%)</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
