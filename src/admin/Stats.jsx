import { useEffect, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { supabase } from '../lib/supabase'
import { usePlateforme } from '../lib/plateforme'
import { fcfa } from '../lib/format'
import { etatClient, il_y_a, moisDe, libelleMois, derniersMois } from './outils'
import { Panel, PanelEmpty } from '../ds/pumpit/components/core/Panel.jsx'
import { Badge } from '../ds/pumpit/components/core/Badge.jsx'
import { Tabs } from '../ds/pumpit/components/navigation/Tabs.jsx'
import { PeriodPicker } from '../ds/pumpit/components/forms/PeriodPicker.jsx'
import { MetricTile } from '../ds/pumpit/components/data/MetricTile.jsx'
import { DataTable } from '../ds/pumpit/components/data/DataTable.jsx'
import { Pagination } from '../ds/pumpit/components/data/Pagination.jsx'
import { AlertBanner } from '../ds/pumpit/components/feedback/AlertBanner.jsx'

const ETAT_STATION = {
  a_jour: { label: 'À jour', tone: 'ok', aide: 'saisie envoyée aujourd\'hui' },
  recent: { label: 'Pas encore aujourd\'hui', tone: 'idle', aide: 'dernière saisie hier ou avant-hier — normal tôt dans la journée' },
  en_retard: { label: 'En retard', tone: 'warn', aide: 'dernière saisie entre 3 et 7 jours' },
  inactive: { label: 'Inactive', tone: 'alarm', aide: 'aucune saisie depuis plus de 7 jours' },
}

// Statistiques de la plateforme : clients, stations et leur état, activité, répartition par offre.
export default function Stats() {
  const reglages = usePlateforme()
  const [clients, setClients] = useState([])
  const [stations, setStations] = useState([])
  const [activite, setActivite] = useState([])
  const [formules, setFormules] = useState([])
  const [mrr, setMrr] = useState([])
  const [commerciaux, setCommerciaux] = useState([])
  const [resultats, setResultats] = useState([])
  const [filtre, setFiltre] = useState('toutes')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [err, setErr] = useState('')
  // Résultat par station : un mois précis, ou l'année entière (agrégée) si mois vide — même
  // principe que le sélecteur mois/année de Finance.jsx. Par défaut, mois en cours.
  const [annee, setAnnee] = useState(new Date().toISOString().slice(0, 4))
  const [mois, setMois] = useState(new Date().toISOString().slice(0, 7))

  useEffect(() => { setPage(1) }, [filtre])
  useEffect(() => {
    Promise.all([
      supabase.rpc('bo_supervision'), supabase.rpc('bo_stations'), supabase.rpc('bo_activite', { p_jours: 30 }), supabase.from('formules').select('*').order('ordre'),
      supabase.rpc('bo_mrr_mensuel', { p_mois: 12 }), supabase.rpc('bo_performance_commerciale'),
    ])
      .then(([c, s, a, f, m, co]) => {
        const e = c.error || s.error || a.error
        if (e) setErr(e.message)
        setClients(c.data || []); setStations(s.data || []); setActivite(a.data || []); setFormules(f.data || [])
        setMrr(m.data || []); setCommerciaux(co.data || [])
      })
  }, [])
  useEffect(() => {
    supabase.rpc('bo_resultat_stations', { p_mois: mois || null, p_annee: annee }).then(({ data, error }) => {
      if (error) { setErr(error.message); return }
      setResultats(data || [])
    })
  }, [mois, annee])

  const etats = clients.map(c => etatClient(c, reglages).cle)
  const compte = (cle) => etats.filter(e => e === cle).length
  const sansAcces = compte('suspendu') + clients.filter(c => etatClient(c, reglages).cle === 'essai_termine' && c.acces === false).length
  const parEtat = (e) => stations.filter(s => s.etat === e).length
  const comptes = clients.reduce((s, c) => s + Number(c.nb_comptes || 0), 0)
  const taux = stations.length ? Math.round(parEtat('a_jour') / stations.length * 100) : 0

  // Chaque station a sa propre offre : la répartition se compte en stations. Le revenu ne retient
  // que les stations des clients qui paient (ni en essai, ni sans accès).
  const cleClient = Object.fromEntries(clients.map(c => [c.id, etatClient(c, reglages).cle]))
  const parOffre = formules.map(f => {
    const st = stations.filter(s => s.formule === f.key)
    return { id: f.key, offre: f.label, stations: st.length, clients: new Set(st.map(s => s.organisation_id)).size,
      essai: st.filter(s => cleClient[s.organisation_id] === 'essai').length,
      revenu: st.filter(s => ['actif', 'retard'].includes(cleClient[s.organisation_id])).reduce((t, s) => t + Number(s.prix_mensuel || 0), 0) }
  })
  const nouveaux = derniersMois(6).map(m => ({ mois: libelleMois(m), Clients: clients.filter(c => moisDe(c.created_at) === m).length }))
  const jours = activite.map(a => ({ jour: a.jour.slice(8, 10) + '/' + a.jour.slice(5, 7), Stations: Number(a.stations), Saisies: Number(a.saisies) }))

  // Revenu réellement facturé (factures), mois par mois — distinct de "Répartition par offre"
  // (une photo du revenu théorique actuel) : ici, l'historique de ce qui a vraiment été émis.
  const mrrChart = mrr.map(m => ({ mois: libelleMois(m.mois), 'Revenu HT': Math.round(Number(m.montant_ht)) }))

  // Conversion essai → payant, par mois de création (cohorte) — seuls les clients ayant eu un
  // essai (essai_jusqu_au renseigné) comptent ; "converti" = actif ou en retard de paiement
  // aujourd'hui (pas suspendu, pas encore en essai, pas essai terminé sans payer).
  const conversionEssai = derniersMois(6).map(m => {
    const cohortec = clients.filter(c => c.essai_jusqu_au && moisDe(c.created_at) === m)
    const convertis = cohortec.filter(c => ['actif', 'retard'].includes(cleClient[c.id]))
    return { mois: libelleMois(m), total: cohortec.length, convertis: convertis.length, taux: cohortec.length ? Math.round(100 * convertis.length / cohortec.length) : null }
  })

  // Répartition par pays — maintenant que chaque client en a un (par défaut Bénin).
  const parPays = Object.values(clients.reduce((acc, c) => {
    const p = c.pays || 'Bénin'
    const st = stations.filter(s => s.organisation_id === c.id)
    acc[p] = acc[p] || { pays: p, clients: 0, stations: 0, revenu: 0 }
    acc[p].clients += 1
    acc[p].stations += st.length
    if (['actif', 'retard'].includes(cleClient[c.id])) acc[p].revenu += st.reduce((t, s) => t + Number(s.prix_mensuel || 0), 0)
    return acc
  }, {})).sort((a, b) => b.clients - a.clients)

  // Clients en résultat positif/négatif (produits − charges du mois en cours, même formule que
  // le Point financier de chaque client — voir bo_resultat_organisations).
  const nbPositif = resultats.filter(r => Number(r.resultat) > 0).length
  const nbNegatif = resultats.filter(r => Number(r.resultat) < 0).length
  const nbNul = resultats.length - nbPositif - nbNegatif
  // L'avertissement "mois pas encore terminé" n'a de sens que pour le mois EN COURS — un mois
  // passé ou une vue annuelle sont déjà complets, les charges fixes ont eu le temps de
  // s'accumuler autant que les produits.
  const moisCourant = new Date().toISOString().slice(0, 7)
  const voitMoisEnCours = mois === moisCourant
  const jourDuMois = new Date().getDate()
  const joursDansLeMois = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate()
  const periodeLabel = mois ? libelleMois(mois) : `année ${annee}`
  const liste = filtre === 'toutes' ? stations : stations.filter(s => s.etat === filtre)
  const tooltip = { background: 'var(--surface-panel)', border: 0, borderRadius: 'var(--radius-1)', boxShadow: 'var(--shadow-pop)', font: '13px var(--font-ui)' }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
      {err && <AlertBanner tone="alarm" title="Statistiques indisponibles" onDismiss={() => setErr('')}>{err}</AlertBanner>}

      <div className="pi-bo-kpis">
        <MetricTile label="Clients" value={clients.length} sub={`${compte('actif') + compte('retard')} avec abonnement, ${compte('essai')} en essai, ${sansAcces} sans accès`} />
        <MetricTile label="Stations" value={stations.length} sub={`${parEtat('a_jour') + parEtat('recent')} à jour ou récentes, ${parEtat('en_retard')} en retard, ${parEtat('inactive')} inactive${parEtat('inactive') > 1 ? 's' : ''}`} status={parEtat('inactive') ? 'warn' : undefined} />
        <MetricTile label="Stations à jour aujourd'hui" value={taux} unit="%" sub={`${parEtat('a_jour')} sur ${stations.length}`} status={taux >= 80 ? 'ok' : 'warn'} />
        <MetricTile label="Comptes utilisateurs" value={comptes} sub="validés, hors agents PumpIT" />
      </div>

      <Panel title="Stations ayant saisi, par jour" meta="30 derniers jours">
        <div style={{ width: '100%', height: 240 }}>
          <ResponsiveContainer>
            <BarChart data={jours} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <XAxis dataKey="jour" fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} interval={4} />
              <YAxis fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} width={32} allowDecimals={false} />
              <Tooltip contentStyle={tooltip} cursor={{ fill: 'var(--brume)' }} />
              <Bar dataKey="Stations" fill="var(--vert-pump)" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <div className="pi-bo-2col pi-bo-large">
        <Panel title="Répartition par offre" flush>
          {parOffre.length ? <DataTable zebra={false} rows={parOffre} columns={[
            { key: 'offre', header: 'Offre', render: l => <b style={{ fontWeight: 600 }}>{l.offre}</b> },
            { key: 'stations', header: 'Stations', numeric: true, align: 'right' },
            { key: 'essai', header: 'Dont essai', numeric: true, align: 'right', optional: '1' },
            { key: 'clients', header: 'Clients', numeric: true, align: 'right' },
            { key: 'revenu', header: 'Revenu mensuel', numeric: true, align: 'right', render: l => fcfa(l.revenu) },
          ]} footer={{ offre: 'Total', clients: clients.length, essai: parOffre.reduce((s, l) => s + l.essai, 0), stations: stations.length, revenu: fcfa(parOffre.reduce((s, l) => s + l.revenu, 0)) }} />
            : <PanelEmpty icon="package" label="Aucune offre." />}
        </Panel>
        <Panel title="Nouveaux clients" meta="6 derniers mois">
          <div style={{ width: '100%', height: 200 }}>
            <ResponsiveContainer>
              <BarChart data={nouveaux} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <XAxis dataKey="mois" fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} />
                <YAxis fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} width={32} allowDecimals={false} />
                <Tooltip contentStyle={tooltip} cursor={{ fill: 'var(--brume)' }} />
                <Bar dataKey="Clients" fill="var(--nuit)" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel title="Revenu facturé (MRR)" meta="12 derniers mois">
        {mrrChart.length ? (
          <div style={{ width: '100%', height: 220 }}>
            <ResponsiveContainer>
              <BarChart data={mrrChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <XAxis dataKey="mois" fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} />
                <YAxis fontSize={12} stroke="var(--ardoise)" tickLine={false} axisLine={false} width={48} tickFormatter={v => (v / 1e6).toFixed(1) + 'M'} />
                <Tooltip contentStyle={tooltip} cursor={{ fill: 'var(--brume)' }} formatter={v => fcfa(v)} />
                <Bar dataKey="Revenu HT" fill="var(--vert-pump)" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : <PanelEmpty icon="wallet" label="Aucune facture émise sur la période." />}
      </Panel>

      <div className="pi-bo-2col pi-bo-large">
        <Panel title="Conversion essai → payant" meta="par mois de création" flush>
          {conversionEssai.some(c => c.total > 0) ? <DataTable zebra={false} rows={conversionEssai.map(c => ({ ...c, id: c.mois }))} columns={[
            { key: 'mois', header: 'Mois' },
            { key: 'total', header: 'Essais démarrés', numeric: true, align: 'right' },
            { key: 'convertis', header: 'Convertis', numeric: true, align: 'right' },
            { key: 'taux', header: 'Taux', numeric: true, align: 'right', render: l => l.taux == null ? '—' : <span style={{ color: l.taux >= 50 ? 'var(--state-ok)' : 'var(--state-warn)' }}>{l.taux}%</span> },
          ]} /> : <PanelEmpty icon="trending-up" label="Aucun essai démarré sur la période." />}
        </Panel>
        <Panel title="Répartition par pays" flush>
          {parPays.length ? <DataTable zebra={false} rows={parPays.map(p => ({ ...p, id: p.pays }))} columns={[
            { key: 'pays', header: 'Pays', render: l => <b style={{ fontWeight: 600 }}>{l.pays}</b> },
            { key: 'clients', header: 'Clients', numeric: true, align: 'right' },
            { key: 'stations', header: 'Stations', numeric: true, align: 'right' },
            { key: 'revenu', header: 'Revenu mensuel', numeric: true, align: 'right', render: l => fcfa(l.revenu) },
          ]} /> : <PanelEmpty icon="map-pin" label="Aucun client." />}
        </Panel>
      </div>

      {commerciaux.length > 0 && (
        <Panel title="Performance commerciale" flush>
          <DataTable zebra={false} rows={commerciaux.map(c => ({ ...c, id: c.agent_id }))} columns={[
            { key: 'full_name', header: 'Commercial', render: l => <b style={{ fontWeight: 600 }}>{l.full_name}</b> },
            { key: 'nb_clients', header: 'Clients apportés', numeric: true, align: 'right' },
            { key: 'revenu_mensuel', header: 'Revenu mensuel généré', numeric: true, align: 'right', render: l => fcfa(l.revenu_mensuel) },
            { key: 'total_du', header: 'Commission due', numeric: true, align: 'right', render: l => fcfa(l.total_du) },
            { key: 'total_verse', header: 'Commission versée', numeric: true, align: 'right', render: l => fcfa(l.total_verse) },
            { key: 'solde_du', header: 'Solde dû', numeric: true, align: 'right', render: l => <span style={{ color: Number(l.solde_du) > 0 ? 'var(--state-warn)' : 'var(--text-body)' }}>{fcfa(l.solde_du)}</span> },
          ]} />
        </Panel>
      )}

      <Panel title="Résultat par station" meta={voitMoisEnCours ? `${periodeLabel} — ${jourDuMois} sur ${joursDansLeMois} jours écoulés` : periodeLabel} flush
        actions={<PeriodPicker multiple={false} years={[annee]} months={mois ? [mois.slice(5, 7)] : []}
          setYears={ys => { setAnnee(ys[0] || annee); setMois('') }}
          setMonths={ms => setMois(ms.length ? `${annee}-${ms[0]}` : '')} availableYears={derniersMois(24).map(m => m.slice(0, 4)).filter((y, i, a) => a.indexOf(y) === i)} />}>
        {voitMoisEnCours && (
          <p style={{ font: '400 13px/1.45 var(--font-ui)', color: 'var(--text-muted)', margin: 0, padding: 'var(--gutter-panel)', paddingBottom: 0 }}>
            Mois pas encore terminé : les charges fixes (loyer…) sont souvent saisies en une fois
            tôt dans le mois, alors que les produits s'accumulent jour après jour — un résultat
            négatif en milieu de mois ne veut pas dire la même chose qu'en fin de mois clos.
          </p>
        )}
        <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap', padding: 'var(--gutter-panel)', paddingBottom: 0 }}>
          <Badge tone="ok">{nbPositif} en positif</Badge>
          <Badge tone="alarm">{nbNegatif} en négatif</Badge>
          {nbNul > 0 && <Badge tone="idle">{nbNul} à zéro / pas de données</Badge>}
        </div>
        {resultats.length ? <DataTable zebra={false} rows={resultats.map(r => ({ ...r, id: r.station_id }))} columns={[
          { key: 'station_nom', header: 'Station', render: l => <b style={{ fontWeight: 600 }}>{l.station_nom}</b> },
          { key: 'organisation_nom', header: 'Client' },
          { key: 'pays', header: 'Pays', optional: '1' },
          { key: 'produits', header: 'Produits', numeric: true, align: 'right', render: l => fcfa(l.produits) },
          { key: 'charges', header: 'Charges', numeric: true, align: 'right', render: l => fcfa(l.charges) },
          { key: 'resultat', header: 'Résultat', numeric: true, align: 'right', render: l => <span style={{ fontWeight: 600, color: Number(l.resultat) < 0 ? 'var(--state-alarm)' : 'var(--state-ok)' }}>{fcfa(l.resultat)}</span> },
        ]} /> : <PanelEmpty icon="wallet" label="Aucune donnée pour le mois en cours." />}
      </Panel>

      <Panel title="État des stations" meta={`${liste.length}`} flush>
        <div style={{ padding: '0 var(--gutter-panel) var(--sp-4)' }}>
          <Tabs value={filtre} onChange={setFiltre} style={{ background: 'var(--brume)', borderRadius: 'var(--radius-full)', display: 'inline-flex' }} items={[
            { value: 'toutes', label: 'Toutes', count: stations.length }, { value: 'a_jour', label: 'À jour', count: parEtat('a_jour') },
            { value: 'recent', label: 'Pas encore aujourd\'hui', count: parEtat('recent') },
            { value: 'en_retard', label: 'En retard', count: parEtat('en_retard') }, { value: 'inactive', label: 'Inactives', count: parEtat('inactive') }]} />
        </div>
        {liste.length ? <>
          <DataTable zebra={false} rows={liste.slice((page - 1) * pageSize, page * pageSize).map(s => ({ ...s, id: s.station_id }))} rowStatus={s => s.etat === 'inactive' ? 'alarm' : s.etat === 'en_retard' ? 'warn' : null} columns={[
            { key: 'station_nom', header: 'Station', render: s => <b style={{ fontWeight: 600 }}>{s.station_nom}</b> },
            { key: 'organisation_nom', header: 'Client' },
            { key: 'formule', header: 'Offre', optional: '1', render: s => formules.find(f => f.key === s.formule)?.label || s.formule },
            { key: 'etat', header: 'État', render: s => { const e = ETAT_STATION[s.etat] || ETAT_STATION.inactive; return <Badge tone={e.tone} title={e.aide}>{e.label}</Badge> } },
            { key: 'derniere_saisie', header: 'Dernière saisie', muted: true, optional: '1', render: s => il_y_a(s.derniere_saisie) },
            { key: 'saisies_7j', header: 'Saisies sur 7 j', numeric: true, align: 'right', optional: '1' },
          ]} />
          <Pagination page={Math.min(page, Math.max(1, Math.ceil(liste.length / pageSize)))}
            pageCount={Math.max(1, Math.ceil(liste.length / pageSize))} total={liste.length} pageSize={pageSize}
            onPage={setPage} onPageSize={s => { setPageSize(s); setPage(1) }} />
        </> : <PanelEmpty icon="fuel" label="Aucune station dans cet état." />}
        <p style={{ font: '400 13px/1.45 var(--font-ui)', color: 'var(--text-muted)', margin: 0, padding: 'var(--sp-4) var(--gutter-panel)' }}>
          À jour : saisie envoyée aujourd'hui. Pas encore aujourd'hui : dernière saisie hier ou avant-hier, rien d'anormal tôt dans la journée. En retard : dernière saisie entre 3 et 7 jours. Inactive : aucune saisie depuis plus de 7 jours.
        </p>
      </Panel>
    </div>
  )
}
