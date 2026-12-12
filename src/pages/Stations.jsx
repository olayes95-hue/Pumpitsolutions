import { useEffect, useState } from 'react'
import { supabase, edgeErrorMessage } from '../lib/supabase'
import { useAuth } from '../lib/auth.jsx'
import { useOffre } from '../lib/offre.jsx'
import { Panel } from '../ds/pumpit/components/core/Panel.jsx'
import { Button } from '../ds/pumpit/components/core/Button.jsx'
import { Field } from '../ds/pumpit/components/forms/Field.jsx'
import { Input } from '../ds/pumpit/components/forms/Input.jsx'
import { Select } from '../ds/pumpit/components/forms/Select.jsx'
import { Checkbox } from '../ds/pumpit/components/forms/Checkbox.jsx'
import { AlertBanner } from '../ds/pumpit/components/feedback/AlertBanner.jsx'
import { Badge } from '../ds/pumpit/components/core/Badge.jsx'
import { DataTable } from '../ds/pumpit/components/data/DataTable.jsx'
import { Tabs } from '../ds/pumpit/components/navigation/Tabs.jsx'
import { Drawer, DrawerRow } from '../ds/pumpit/components/feedback/Drawer.jsx'
import { etatVisiteMedicale, etatContrat } from '../lib/formules.js'
import Entreprise from './Entreprise.jsx'
import { today, frDate, fcfa } from '../lib/format'

// Rôles historiques : une seule station (profiles.station_id), non modifiables/supprimables
// (gelés par trigger côté base — voir migration_v65). Tout autre rôle (directeur/comptable,
// ou un rôle créé ici) est rattachable à plusieurs stations via profile_stations.
const SINGLE_STATION_ROLES = ['gerant', 'pompiste', 'vendeuse', 'admin']

const CONTRAT_TYPES = [
  { value: 'cdi', label: 'CDI' }, { value: 'cdd', label: 'CDD' },
  { value: 'essai', label: "Période d'essai" }, { value: 'prestataire', label: 'Prestataire' },
]

const groupBy = (rows, key) => rows.reduce((m, r) => { (m[r[key] || '—'] = m[r[key] || '—'] || []).push(r); return m }, {})

export default function Stations() {
  const { isAdmin, can, session, isPlatformAdmin } = useAuth()
  const { has } = useOffre()
  const [stations, setStations] = useState([])
  const [users, setUsers] = useState([])
  const [settings, setSettings] = useState(null)
  const [roles, setRoles] = useState([])
  const [permissions, setPermissions] = useState([])
  const [rolePerms, setRolePerms] = useState([])
  const [profileStations, setProfileStations] = useState({})   // {profileId: [stationId,...]}
  const [formules, setFormules] = useState([])   // offres — pour la limite max_utilisateurs_station
  const [carburantProduits, setCarburantProduits] = useState([])   // products categorie='carburant' — catalogue multi-types (migration_v180)
  const [machines, setMachines] = useState([])   // station_machines — pompe (numero, côté) -> type de carburant (migration_v182)
  const [expenseCats, setExpenseCats] = useState([])
  const [newExpCat, setNewExpCat] = useState({ key: '', label: '', non_cash: false })
  const [bankLineCats, setBankLineCats] = useState([])
  const [newBankCat, setNewBankCat] = useState({ key: '', label: '', mots_cles: '' })
  const [selectedRole, setSelectedRole] = useState(null)
  const [newRole, setNewRole] = useState({ key: '', label: '' })
  const [msg, setMsg] = useState(''); const [err, setErr] = useState('')
  const [newName, setNewName] = useState('')
  const [rhDetailId, setRhDetailId] = useState(null)   // profil ouvert dans le Drawer Fiche RH
  const [rhForm, setRhForm] = useState({})
  const [permOverrides, setPermOverrides] = useState([])   // profile_permissions_override — toute l'organisation
  const [permDetailId, setPermDetailId] = useState(null)   // profil ouvert dans le Drawer Permissions
  // Onglets visibles selon les permissions du profil courant — Rôles/Paramètres restent
  // strictement admin, Stations/Équipe deviennent délégables via manage_stations_config/manage_team.
  const TABS = [
    (isAdmin || can('manage_stations_config')) && { value: 'stations', label: 'Stations' },
    (isAdmin || can('manage_team') || can('view_team')) && { value: 'equipe', label: 'Équipe' },
    // Rôles et permissions sont communs à tous les clients : seul l'administrateur de la plateforme les modifie.
    isPlatformAdmin && { value: 'roles', label: 'Rôles' },
    isAdmin && { value: 'parametres', label: 'Paramètres' },
    // Anciennement une page séparée (/entreprise) — fusionnée ici (demande de l'utilisateur,
    // audit des répétitions entre pages) : même accès que l'ancienne route (org || view_finance).
    (isAdmin || isPlatformAdmin || can('view_finance')) && { value: 'entreprise', label: 'Entreprise' },
  ].filter(Boolean)
  const [tab, setTab] = useState(() => TABS[0]?.value || 'stations')

  async function load() {
    const [s, u, st, r, p, rp, ppo, ps, ec, fo, bc, em, cp, sm] = await Promise.all([
      supabase.from('stations').select('*').order('id'),
      // plateforme_role IS NULL : le personnel PumpIT (super_admin compris, même testé "dans" un
      // tenant, et les agents commerciaux/support/comptable) ne doit JAMAIS apparaître dans
      // l'équipe d'un client, même quand son profil est par ailleurs visible/légitime (RLS v163)
      // — sauf exception explicite (membre_equipe_malgre_agent, migration_v164 : un agent AUSSI
      // réellement employé de cette station, ex. Loique chez YTRYFA).
      supabase.from('profiles').select('id, full_name, role, station_id, approved, contrat_type, contrat_fin, cnss_declare, assurance_maladie_fin, visite_medicale_le, visite_medicale_mois, salaire_mensuel').or('plateforme_role.is.null,membre_equipe_malgre_agent.eq.true').order('full_name'),
      supabase.from('settings').select('*').maybeSingle(),
      supabase.from('roles').select('*').order('created_at'),
      supabase.from('permissions').select('*').order('category').order('label'),
      supabase.from('role_permissions').select('*'),
      supabase.from('profile_permissions_override').select('*'),
      supabase.from('profile_stations').select('*'),
      supabase.from('expense_categories').select('*').order('ordre'),
      supabase.from('formules').select('key, label, max_utilisateurs_station'),
      supabase.from('bank_line_categories').select('*').order('ordre'),
      supabase.rpc('equipe_emails'),   // email vit dans auth.users, pas profiles — voir migration_v131
      supabase.from('products').select('id, nom, actif').eq('categorie', 'carburant').eq('statut', 'valide'),
      supabase.from('station_machines').select('*'),
    ])
    const emailById = new Map((em.data || []).map(x => [x.id, x.email]))
    setStations(s.data || []); setUsers((u.data || []).map(x => ({ ...x, email: emailById.get(x.id) || '' }))); setSettings(st.data || null)
    setRoles(r.data || []); setPermissions(p.data || []); setRolePerms(rp.data || [])
    setPermOverrides(ppo.data || [])
    setCarburantProduits(cp.data || []); setMachines(sm.data || [])
    const psm = {}; for (const x of (ps.data || [])) (psm[x.profile_id] = psm[x.profile_id] || []).push(x.station_id)
    setProfileStations(psm)
    setExpenseCats(ec.data || [])
    setFormules(fo.data || [])
    // _motsClesInput : représentation texte éditable (virgules) des mots-clés, dérivée du
    // tableau stocké en base — évite de jongler entre tableau et texte pendant la frappe.
    setBankLineCats((bc.data || []).map(c => ({ ...c, _motsClesInput: (c.mots_cles || []).join(', ') })))
    setSelectedRole(prev => prev || (r.data || [])[0]?.key || null)
  }
  useEffect(() => { load() }, [])

  const flash = (m) => { setMsg(m); setErr(''); setTimeout(() => setMsg(''), 2500) }
  const fail = (e) => { setErr(e.message || String(e)) }

  async function saveStation(s) {
    const operateurs = String(s._operateursInput ?? (s.mobile_money_operateurs || []).join(', '))
      .split(',').map(o => o.trim()).filter(Boolean)
    const { error } = await supabase.from('stations').update({
      nom: s.nom, compte_bancaire: s.compte_bancaire,
      seuil_essence: num(s.seuil_essence), seuil_gasoil: num(s.seuil_gasoil),
      seuil_gaz: num(s.seuil_gaz), seuil_lubrifiant: num(s.seuil_lubrifiant),
      capacite_essence: num(s.capacite_essence) ?? 20000, capacite_gasoil: num(s.capacite_gasoil) ?? 20000,
      nombre_machines: Math.min(10, Math.max(1, num(s.nombre_machines) ?? 4)),
      suivi_lub_gaz: s.suivi_lub_gaz || 'les_deux',
      mobile_money_actif: !!s.mobile_money_actif, mobile_money_operateurs: operateurs,
      marge_bon: num(s.marge_bon),
      loyer_sous_contrat: !!s.loyer_sous_contrat, loyer_partie_fixe: num(s.loyer_partie_fixe) ?? 0,
      loyer_taux_volume: num(s.loyer_taux_volume) ?? 0, loyer_taux_bons: num(s.loyer_taux_bons) ?? 0,
      loyer_mode_paiement: s.loyer_sous_contrat ? (s.loyer_mode_paiement || null) : null,
    }).eq('id', s.id)
    error ? fail(error) : flash('Station enregistrée')
  }
  async function addStation(e) {
    e.preventDefault(); if (!newName) return
    const { error } = await supabase.from('stations').insert({ nom: newName })
    if (error) fail(error); else { setNewName(''); load(); flash('Station ajoutée') }
  }
  // Limite d'utilisateurs par station, réglée par l'admin de la plateforme offre par offre
  // (Back-office → Offres → "Nombre max. d'utilisateurs par station", voir migration_v104).
  // null = illimité.
  const stationUserLimit = (stationId) => {
    const st = stations.find(s => s.id === stationId)
    return formules.find(f => f.key === st?.formule)?.max_utilisateurs_station ?? null
  }
  const usersAtStation = (stationId, excludeId) => users.filter(u2 => u2.id !== excludeId && u2.approved && (
    SINGLE_STATION_ROLES.includes(u2.role) ? u2.station_id === stationId : (profileStations[u2.id] || []).includes(stationId)
  )).length
  async function saveUser(u, { approve } = {}) {
    const isMulti = !SINGLE_STATION_ROLES.includes(u.role)
    if (approve) {
      const hasStation = isMulti ? (profileStations[u.id] || []).length > 0 : !!u.station_id
      if (!hasStation) { setErr('Attribue une station avant de valider ce compte.'); return }
    }
    const targetStations = isMulti ? (profileStations[u.id] || []) : (u.station_id ? [Number(u.station_id)] : [])
    for (const sid of targetStations) {
      const limit = stationUserLimit(sid)
      if (limit != null && usersAtStation(sid, u.id) + 1 > limit) {
        const st = stations.find(s => s.id === sid)
        setErr(`« ${st?.nom || sid} » a déjà atteint son maximum de ${limit} utilisateur(s) pour son offre actuelle. Change l'offre de la station, ou retire un autre compte avant d'en ajouter un nouveau.`)
        return
      }
    }
    const patch = { role: u.role, station_id: isMulti ? null : (u.station_id ? Number(u.station_id) : null) }
    if (approve) patch.approved = true
    const { error } = await supabase.from('profiles').update(patch).eq('id', u.id)
    if (error) { fail(error); return }
    if (isMulti) {
      const selected = profileStations[u.id] || []
      await supabase.from('profile_stations').delete().eq('profile_id', u.id)
      if (selected.length) await supabase.from('profile_stations').insert(selected.map(sid => ({ profile_id: u.id, station_id: sid })))
    }
    flash(approve ? 'Compte validé' : 'Membre mis à jour'); load()
  }
  function openRh(u) {
    setRhDetailId(u.id)
    setRhForm({
      contrat_type: u.contrat_type || '', contrat_fin: u.contrat_fin || '',
      cnss_declare: u.cnss_declare == null ? '' : String(u.cnss_declare),
      assurance_maladie_fin: u.assurance_maladie_fin || '', visite_medicale_le: u.visite_medicale_le || '',
      visite_medicale_mois: u.visite_medicale_mois || 12, salaire_mensuel: u.salaire_mensuel ?? '',
    })
  }
  async function saveRh() {
    const patch = {
      contrat_type: rhForm.contrat_type || null, contrat_fin: rhForm.contrat_fin || null,
      // Prestataire : jamais soumis à la CNSS — champ sans objet, on ne stocke pas une valeur
      // qui n'a pas de sens (voir aussi le Select masqué dans le formulaire ci-dessous).
      cnss_declare: rhForm.contrat_type === 'prestataire' ? null : (rhForm.cnss_declare === '' ? null : rhForm.cnss_declare === 'true'),
      assurance_maladie_fin: rhForm.assurance_maladie_fin || null, visite_medicale_le: rhForm.visite_medicale_le || null,
      visite_medicale_mois: Number(rhForm.visite_medicale_mois) || 12,
      salaire_mensuel: rhForm.salaire_mensuel === '' ? null : Number(rhForm.salaire_mensuel),
    }
    const { error } = await supabase.from('profiles').update(patch).eq('id', rhDetailId)
    if (error) { fail(error); return }
    flash('Fiche RH enregistrée'); setRhDetailId(null); load()
  }
  // Changer l'email d'un AUTRE compte nécessite l'API Admin de Supabase Auth (clé service_role,
  // jamais exposée au navigateur) — voir supabase/functions/admin-update-email et migration_v131.
  async function saveEmail(u) {
    const newEmail = (u._emailDraft || '').trim()
    if (!newEmail || newEmail === u.email) return
    const { data, error } = await supabase.functions.invoke('admin-update-email', { body: { profile_id: u.id, new_email: newEmail } })
    if (error || data?.error) { fail(data?.error || await edgeErrorMessage(error)); return }
    flash('Email mis à jour'); load()
  }
  // Retire l'accès à l'application (supprime la ligne profil) — ne supprime PAS le compte
  // email/mot de passe côté Supabase Auth (nécessiterait une clé service_role). Si ce compte
  // a déjà des données liées (saisies, dépenses...), la suppression est bloquée par
  // l'intégrité référentielle (created_by) : on retire l'accès à la place, sans perdre
  // l'historique — plutôt qu'un échec sans solution pour l'admin.
  async function deleteUser(u) {
    const { error } = await supabase.from('profiles').delete().eq('id', u.id)
    if (error) {
      if (error.code === '23503') {
        const { error: e2 } = await supabase.from('profiles').update({ approved: false, updated_at: new Date().toISOString() }).eq('id', u.id)
        if (e2) { fail(e2); return }
        flash('Ce compte a des données liées (saisies…) — suppression impossible, accès retiré à la place')
        load(); return
      }
      fail(error); return
    }
    flash('Compte supprimé — accès à l\'application retiré'); load()
  }
  // Désactivation : pour l'équipe déjà active, qui a presque toujours des données liées
  // (saisies, dépenses…) — une vraie suppression échouerait donc systématiquement. Retire
  // l'accès directement (repasse par "en attente de validation", réactivable via Valider),
  // sans même tenter une suppression qui échouerait.
  async function disableUser(u) {
    const { error } = await supabase.from('profiles').update({ approved: false, updated_at: new Date().toISOString() }).eq('id', u.id)
    if (error) { fail(error); return }
    flash('Compte désactivé — accès à l\'application retiré'); load()
  }
  function toggleUserStation(userId, stationId, checked) {
    setProfileStations(p => {
      const cur = p[userId] || []
      return { ...p, [userId]: checked ? [...cur, stationId] : cur.filter(id => id !== stationId) }
    })
  }

  async function addRole(e) {
    e.preventDefault()
    const key = (newRole.key || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_')
    if (!key || !newRole.label.trim()) { setErr('Renseignez une clé et un libellé.'); return }
    const { error } = await supabase.from('roles').insert({ key, label: newRole.label.trim(), is_system: false })
    if (error) fail(error); else { setNewRole({ key: '', label: '' }); setSelectedRole(key); load(); flash('Rôle créé') }
  }
  async function deleteRole(r) {
    const { error } = await supabase.from('roles').delete().eq('key', r.key)
    if (error) fail(error); else { if (selectedRole === r.key) setSelectedRole(null); load(); flash('Rôle supprimé') }
  }
  const hasPerm = (roleKey, permKey) => rolePerms.some(rp => rp.role_key === roleKey && rp.permission_key === permKey)
  async function togglePerm(roleKey, permKey, checked) {
    const { error } = checked
      ? await supabase.from('role_permissions').insert({ role_key: roleKey, permission_key: permKey })
      : await supabase.from('role_permissions').delete().eq('role_key', roleKey).eq('permission_key', permKey)
    error ? fail(error) : load()
  }
  // Permissions personnalisées par utilisateur (migration_v198), en plus du rôle — pour un
  // administrateur de station, sur un utilisateur précis de sa propre organisation.
  function openPerm(u) { setPermDetailId(u.id) }
  const userOverride = (userId, permKey) => permOverrides.find(o => o.user_id === userId && o.permission_key === permKey)
  // État effectif pour CET utilisateur : la surcharge si elle existe, sinon le défaut du rôle.
  const hasEffectivePerm = (u, permKey) => { const o = userOverride(u.id, permKey); return o ? o.granted : hasPerm(u.role, permKey) }
  async function toggleUserPerm(u, permKey, checked) {
    const roleDefault = hasPerm(u.role, permKey)
    // Si la case demandée correspond au défaut du rôle, on retire la surcharge (retour pur à
    // l'héritage) plutôt que de stocker une ligne redondante qui ne changerait rien.
    const { error } = checked === roleDefault
      ? await supabase.from('profile_permissions_override').delete().eq('user_id', u.id).eq('permission_key', permKey)
      : await supabase.from('profile_permissions_override').upsert({ user_id: u.id, permission_key: permKey, granted: checked })
    error ? fail(error) : load()
  }
  async function savePrices(e) {
    e.preventDefault()
    const { error } = await supabase.from('settings').update({
      taux_gaz: num(settings.taux_gaz), taux_superette: num(settings.taux_superette),
      superette_commission_reelle: !!settings.superette_commission_reelle,
      seuil_rupture: num(settings.seuil_rupture),
      bons_utilisables_commande: !!settings.bons_utilisables_commande,
      pompe_inactive_apres: num(settings.pompe_inactive_apres) ?? 5,
      jours_correction_gerant: Math.max(0, num(settings.jours_correction_gerant) ?? 2),
      deconnexion_auto_heures: Math.max(1, num(settings.deconnexion_auto_heures) ?? 24),
      photo_obligatoire: !!settings.photo_obligatoire,
    }).eq('organisation_id', settings.organisation_id)
    error ? fail(error) : flash('Prix enregistrés')
  }

  async function addExpCat(e) {
    e.preventDefault()
    const key = (newExpCat.key || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_')
    if (!key || !newExpCat.label.trim()) { setErr('Renseignez une clé et un libellé.'); return }
    const { error } = await supabase.from('expense_categories').insert({ key, label: newExpCat.label.trim(), non_cash: !!newExpCat.non_cash, is_system: false })
    if (error) fail(error); else { setNewExpCat({ key: '', label: '', non_cash: false }); load(); flash('Catégorie de dépense créée') }
  }
  async function toggleExpCatActif(c, actif) {
    const { error } = await supabase.from('expense_categories').update({ actif }).eq('id', c.id)
    error ? fail(error) : load()
  }
  async function deleteExpCat(c) {
    const { error } = await supabase.from('expense_categories').delete().eq('id', c.id)
    error ? fail(error) : (load(), flash('Catégorie supprimée'))
  }

  async function addBankCat(e) {
    e.preventDefault()
    const key = (newBankCat.key || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_')
    const motsCles = newBankCat.mots_cles.split(',').map(m => m.trim().toUpperCase()).filter(Boolean)
    if (!key || !newBankCat.label.trim()) { setErr('Renseignez une clé et un libellé.'); return }
    const { error } = await supabase.from('bank_line_categories').insert({ key, label: newBankCat.label.trim(), mots_cles: motsCles, is_system: false })
    if (error) fail(error); else { setNewBankCat({ key: '', label: '', mots_cles: '' }); load(); flash('Catégorie de relevé créée') }
  }
  const upBankCat = (id, k, v) => setBankLineCats(p => p.map(c => c.id === id ? { ...c, [k]: v } : c))
  async function saveBankCat(c) {
    const motsCles = String(c._motsClesInput || '').split(',').map(m => m.trim().toUpperCase()).filter(Boolean)
    const { error } = await supabase.from('bank_line_categories').update({ mots_cles: motsCles, label: c.label }).eq('id', c.id)
    error ? fail(error) : (load(), flash('Catégorie enregistrée'))
  }
  async function toggleBankCatActif(c, actif) {
    const { error } = await supabase.from('bank_line_categories').update({ actif }).eq('id', c.id)
    error ? fail(error) : load()
  }
  async function deleteBankCat(c) {
    const { error } = await supabase.from('bank_line_categories').delete().eq('id', c.id)
    error ? fail(error) : (load(), flash('Catégorie supprimée'))
  }

  const upS = (id, k, v) => setStations(p => p.map(s => s.id === id ? { ...s, [k]: v } : s))
  // Pompes ↔ types de carburant (migration_v182) : enregistrée tout de suite (pas de bouton
  // "Enregistrer" séparé pour un simple choix dans une liste), contrairement aux autres champs
  // de cette page qui passent par le brouillon `stations` + sauvegarde groupée.
  async function upMachine(stationId, numero, cote, produitId) {
    const { error } = await supabase.from('station_machines').upsert(
      { station_id: stationId, numero, cote, produit_id: produitId }, { onConflict: 'station_id,numero,cote' })
    if (error) { setErr(error.message); return }
    setMachines(p => {
      const i = p.findIndex(m => m.station_id === stationId && m.numero === numero && m.cote === cote)
      if (i === -1) return [...p, { station_id: stationId, numero, cote, produit_id: produitId }]
      const next = [...p]; next[i] = { ...next[i], produit_id: produitId }; return next
    })
  }
  const upU = (id, k, v) => setUsers(p => p.map(u => u.id === id ? { ...u, [k]: v } : u))

  const stationOptions = [{ value: '', label: '— toutes / aucune —' }, ...stations.map(s => ({ value: s.id, label: s.nom }))]

  // view_team (ex. directeur) : visibilité sur l'équipe sans les droits d'édition de
  // manage_team — champs en lecture, aucune action de validation/désactivation.
  const peutGererEquipe = isAdmin || can('manage_team')
  const stationCols = [
    { key: 'full_name', header: 'Nom' },
    { key: 'email', header: 'Email', render: u => !peutGererEquipe ? u.email : (
      <div style={{ display: 'flex', gap: 'var(--sp-2)', alignItems: 'center', minWidth: 220 }}>
        <Input size="sm" value={u._emailDraft ?? u.email ?? ''} onChange={e => upU(u.id, '_emailDraft', e.target.value)} style={{ flex: 1 }} />
        {(u._emailDraft ?? u.email) !== u.email && (u._emailDraft || '').trim() &&
          <Button size="sm" tone="dark" onClick={() => saveEmail(u)}>Modifier</Button>}
      </div>
    ) },
    { key: 'role', header: 'Rôle', render: u => !peutGererEquipe ? (roles.find(r => r.key === u.role)?.label || u.role)
      : <Select size="sm" value={u.role} onChange={e => upU(u.id, 'role', e.target.value)} options={roles.map(r => ({ value: r.key, label: r.label }))} style={{ width: '100%' }} /> },
    { key: 'station_id', header: 'Station(s)', render: u => {
      const noms = SINGLE_STATION_ROLES.includes(u.role)
        ? stations.find(s => s.id === u.station_id)?.nom || '—'
        : stations.filter(s => (profileStations[u.id] || []).includes(s.id)).map(s => s.nom).join(', ') || '—'
      if (!peutGererEquipe) return noms
      return SINGLE_STATION_ROLES.includes(u.role)
        ? <Select size="sm" value={u.station_id || ''} onChange={e => upU(u.id, 'station_id', e.target.value)} options={stationOptions} style={{ width: '100%' }} />
        : <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-3)' }}>
            {stations.map(s => (
              <Checkbox key={s.id} label={s.nom} checked={(profileStations[u.id] || []).includes(s.id)}
                onChange={v => toggleUserStation(u.id, s.id, v)} />
            ))}
          </div>
    } },
  ]
  const pendingColumns = [
    ...stationCols,
    ...(peutGererEquipe ? [{ key: 'actions', header: '', align: 'right', render: u => (
      <div style={{ display: 'flex', gap: 'var(--sp-2)', justifyContent: 'flex-end' }}>
        <Button size="sm" tone="dark" onClick={() => saveUser(u, { approve: true })}>Valider</Button>
        <Button size="sm" tone="danger" onClick={() => deleteUser(u)}>Supprimer</Button>
      </div>
    ) }] : []),
  ]
  const userColumns = [
    ...stationCols,
    ...(has('rh_leger') ? [{ key: 'rh', header: '', align: 'right', render: u => <Button size="sm" onClick={() => openRh(u)}>Fiche RH</Button> }] : []),
    // Réservé à isAdmin (pas manage_team) : plus sensible que d'assigner un rôle/une station.
    ...(isAdmin ? [{ key: 'perms', header: '', align: 'right', render: u => u.role !== 'admin' && <Button size="sm" onClick={() => openPerm(u)}>Permissions</Button> }] : []),
    ...(peutGererEquipe ? [{ key: 'actions', header: '', align: 'right', render: u => (
      <div style={{ display: 'flex', gap: 'var(--sp-2)', justifyContent: 'flex-end' }}>
        <Button size="sm" tone="dark" onClick={() => saveUser(u)}>OK</Button>
        <Button size="sm" tone="danger" disabled={u.id === session?.user?.id} title={u.id === session?.user?.id ? 'Vous ne pouvez pas désactiver votre propre compte' : undefined} onClick={() => disableUser(u)}>Désactiver</Button>
      </div>
    ) }] : []),
  ]
  const pendingUsers = users.filter(u => !u.approved)
  const activeUsers = users.filter(u => u.approved)
  const rhDetail = activeUsers.find(u => u.id === rhDetailId)
  const permDetail = activeUsers.find(u => u.id === permDetailId)
  const vmRh = rhDetail && etatVisiteMedicale(rhDetail, today())
  const ctRh = rhDetail && etatContrat(rhDetail, today())
  // Personnel à surveiller : visite médicale en retard, ou contrat à échéance sous 30 jours —
  // visible à qui a déjà accès à l'onglet Équipe (manage_team/view_team), direction incluse.
  const personnelASurveiller = has('rh_leger') ? activeUsers.map(u => ({
    u, vm: etatVisiteMedicale(u, today()), ct: etatContrat(u, today()),
  })).filter(x => x.vm.enRetard || x.ct.echeanceProche || x.ct.expire) : []

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-6)' }}>
      {msg && <AlertBanner tone="ok" title="Succès">{msg}</AlertBanner>}
      {err && <AlertBanner tone="alarm" title="Erreur">{err}</AlertBanner>}

      <Tabs items={TABS} value={tab} onChange={setTab} />

      {tab === 'stations' && (
      <Panel title="Stations">
        <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
          Nom, compte bancaire et seuils d'alerte de stock bas (en litres).
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
          {stations.map(s => (
            <div key={s.id} style={{ padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', border: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
              <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
                <Field label="Nom" style={{ flex: '1 1 160px' }}><Input value={s.nom || ''} onChange={e => upS(s.id, 'nom', e.target.value)} /></Field>
                <Field label="Compte bancaire" style={{ flex: '1 1 160px' }}><Input value={s.compte_bancaire || ''} onChange={e => upS(s.id, 'compte_bancaire', e.target.value)} /></Field>
              </div>
              <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
                <Field label="Seuil essence (L)" style={{ flex: '1 1 140px' }}><Input type="number" numeric value={s.seuil_essence ?? ''} onChange={e => upS(s.id, 'seuil_essence', e.target.value)} /></Field>
                <Field label="Seuil gasoil (L)" style={{ flex: '1 1 140px' }}><Input type="number" numeric value={s.seuil_gasoil ?? ''} onChange={e => upS(s.id, 'seuil_gasoil', e.target.value)} /></Field>
              </div>
              <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
                <Field label="Seuil gaz (bouteilles/type)" style={{ flex: '1 1 140px' }}><Input type="number" numeric value={s.seuil_gaz ?? ''} onChange={e => upS(s.id, 'seuil_gaz', e.target.value)} /></Field>
                <Field label="Seuil lubrifiant (unités)" style={{ flex: '1 1 140px' }}><Input type="number" numeric value={s.seuil_lubrifiant ?? ''} onChange={e => upS(s.id, 'seuil_lubrifiant', e.target.value)} /></Field>
              </div>
              <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
                <Field label="Capacité cuve essence (L)" style={{ flex: '1 1 140px' }}><Input type="number" numeric value={s.capacite_essence ?? 20000} onChange={e => upS(s.id, 'capacite_essence', e.target.value)} /></Field>
                <Field label="Capacité cuve gasoil (L)" style={{ flex: '1 1 140px' }}><Input type="number" numeric value={s.capacite_gasoil ?? 20000} onChange={e => upS(s.id, 'capacite_gasoil', e.target.value)} /></Field>
                <Field label="Nombre de machines" hint="1 à 10 — chaque machine a une pompe essence + une gasoil" style={{ flex: '1 1 140px' }}>
                  <Input type="number" numeric min={1} max={10} value={s.nombre_machines ?? 4} onChange={e => upS(s.id, 'nombre_machines', e.target.value)} />
                </Field>
              </div>
              {carburantProduits.length > 2 && (() => {
                const options = carburantProduits.filter(p => p.actif).map(p => ({ value: p.id, label: p.nom }))
                const nb = Math.min(10, Math.max(1, Number(s.nombre_machines) || 4))
                const produitDe = (numero, cote) => machines.find(m => m.station_id === s.id && m.numero === numero && m.cote === cote)?.produit_id ?? ''
                return (
                  <div>
                    <div style={{ font: 'var(--fw-semibold) 13px/1.3 var(--font-ui)', color: 'var(--text-muted)', marginBottom: 'var(--sp-2)' }}>
                      Pompes — type de carburant par côté
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                      {Array.from({ length: nb }, (_, i) => i + 1).map(numero => (
                        <div key={numero} style={{ display: 'flex', gap: 'var(--sp-3)', alignItems: 'center', flexWrap: 'wrap' }}>
                          <span style={{ font: '600 13px/1.3 var(--font-ui)', minWidth: 72 }}>Machine {numero}</span>
                          <Select size="sm" value={produitDe(numero, 'a')} onChange={e => upMachine(s.id, numero, 'a', Number(e.target.value))} options={options} style={{ flex: '1 1 160px' }} />
                          <Select size="sm" value={produitDe(numero, 'b')} onChange={e => upMachine(s.id, numero, 'b', Number(e.target.value))} options={options} style={{ flex: '1 1 160px' }} />
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })()}
              <Field label="Marge réelle sur vente à bon (F/L)" hint="Laisser vide = même marge qu'en espèces (Entreprise > marge carburant). Une partie de la marge sur bon repart souvent à la maison mère." style={{ maxWidth: 280 }}>
                <Input type="number" numeric value={s.marge_bon ?? ''} placeholder="= marge espèces" onChange={e => upS(s.id, 'marge_bon', e.target.value)} />
              </Field>
              <Field label="Gaz &amp; lubrifiant — ce que le gérant déclare" hint="Stock (matin, anti-coulage) / Vendu (16h, commission réelle) / les deux (défaut)" style={{ maxWidth: 280 }}>
                <Select value={s.suivi_lub_gaz || 'les_deux'} onChange={e => upS(s.id, 'suivi_lub_gaz', e.target.value)} style={{ width: '100%' }}
                  options={[{ value: 'les_deux', label: 'Stock + Vendu (défaut)' }, { value: 'stock', label: 'Stock seul' }, { value: 'vendu', label: 'Vendu seul' }]} />
              </Field>
              <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <Checkbox label="Mobile money activé pour cette station" checked={!!s.mobile_money_actif} onChange={v => upS(s.id, 'mobile_money_actif', v)} />
                {s.mobile_money_actif && (
                  <Field label="Opérateurs (séparés par une virgule)" style={{ flex: '1 1 240px' }}>
                    <Input value={s._operateursInput ?? (s.mobile_money_operateurs || []).join(', ')} onChange={e => upS(s.id, '_operateursInput', e.target.value)} placeholder="ex : MoMo, Moov, Celtiis" />
                  </Field>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', border: '1px solid var(--border-hairline)' }}>
                <Checkbox label="Station sous contrat de loyer (partie fixe + variable)" checked={!!s.loyer_sous_contrat} onChange={v => upS(s.id, 'loyer_sous_contrat', v)} />
                {s.loyer_sous_contrat && (<>
                  <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>
                    Calculé automatiquement chaque mois dans le Point financier : partie fixe + (taux au litre × litres carburant vendus) + (taux au litre à bon × litres vendus payés en bons). Aucune valeur par défaut imposée — à régler selon le contrat réel.
                  </p>
                  <div style={{ display: 'flex', gap: 'var(--sp-4)', flexWrap: 'wrap' }}>
                    <Field label="Partie fixe (F / mois)" style={{ flex: '1 1 160px' }}>
                      <Input type="number" numeric value={s.loyer_partie_fixe ?? ''} onChange={e => upS(s.id, 'loyer_partie_fixe', e.target.value)} />
                    </Field>
                    <Field label="Taux au litre vendu (F/L)" style={{ flex: '1 1 160px' }}>
                      <Input type="number" numeric value={s.loyer_taux_volume ?? ''} onChange={e => upS(s.id, 'loyer_taux_volume', e.target.value)} />
                    </Field>
                    <Field label="Taux au litre vendu à bon (F/L)" style={{ flex: '1 1 160px' }}>
                      <Input type="number" numeric value={s.loyer_taux_bons ?? ''} onChange={e => upS(s.id, 'loyer_taux_bons', e.target.value)} />
                    </Field>
                  </div>
                  <Field label="Mode de paiement du loyer" hint="Information seule, n'affecte pas le calcul." style={{ maxWidth: 240 }}>
                    <Select value={s.loyer_mode_paiement || ''} onChange={e => upS(s.id, 'loyer_mode_paiement', e.target.value)} style={{ width: '100%' }}
                      options={[{ value: '', label: '— non précisé —' }, { value: 'prelevement', label: 'Prélèvement bancaire' }, { value: 'virement', label: 'Virement' }, { value: 'bons', label: 'Bons mensuels' }]} />
                  </Field>
                </>)}
              </div>
              <Button tone="primary" onClick={() => saveStation(s)} style={{ alignSelf: 'flex-start' }}>Enregistrer</Button>
            </div>
          ))}
        </div>
        <form onSubmit={addStation} style={{ display: 'flex', gap: 'var(--sp-3)', marginTop: 'var(--sp-4)' }}>
          <Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="Nouvelle station…" style={{ flex: 1 }} />
          <Button type="submit" tone="primary">+ Ajouter</Button>
        </form>
      </Panel>
      )}

      {tab === 'equipe' && (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-6)' }}>
        {personnelASurveiller.length > 0 && (
          <Panel title="Personnel à surveiller" meta={`${personnelASurveiller.length}`} status="warn" flush>
            <div style={{ display: 'flex', flexDirection: 'column', margin: '0 var(--gutter-panel)' }}>
              {personnelASurveiller.map(({ u, vm, ct }) => (
                <DrawerRow key={u.id} mono={false} status={(vm.enRetard || ct.expire) ? 'alarm' : 'warn'}
                  label={u.full_name}
                  value={[
                    vm.enRetard && `Visite médicale en retard (${vm.joursRetard} j)`,
                    ct.expire && `Contrat ${ (roles.find(r=>r.key===u.role)?.label||u.role) } expiré`,
                    ct.echeanceProche && !ct.expire && `Contrat à échéance dans ${ct.joursRestants} j`,
                  ].filter(Boolean).join(' · ')} />
              ))}
            </div>
          </Panel>
        )}
        {peutGererEquipe && pendingUsers.length > 0 && (
          <Panel title="Comptes en attente de validation" meta={`${pendingUsers.length}`} status="alarm" flush>
            <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 'var(--sp-4) var(--gutter-panel) 0' }}>
              Nouvelles inscriptions ou comptes désactivés — sans accès tant qu'ils ne sont pas
              validés. Choisissez le rôle et attribuez une station, puis cliquez sur « Valider » — ou
              « Supprimer » pour un compte de test (fonctionne seulement s'il n'a encore aucune
              donnée liée ; sinon son accès est simplement retiré, comme un compte désactivé).
            </p>
            <div style={{ marginTop: 'var(--sp-4)' }}>
              <DataTable columns={pendingColumns} rows={pendingUsers} />
            </div>
          </Panel>
        )}
        <Panel title="Équipe" meta={`${activeUsers.length}`} flush>
          <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 'var(--sp-4) var(--gutter-panel) 0' }}>
            Gérant/pompiste/vendeuse/admin : rattachés à une seule station. Tout autre rôle
            (directeur, comptable, ou un rôle créé dans l'onglet Rôles) peut être rattaché à
            une ou plusieurs stations — coche celles concernées puis « OK ».
          </p>
          <div style={{ marginTop: 'var(--sp-4)' }}>
            <DataTable columns={userColumns} rows={activeUsers} />
          </div>
        </Panel>
      </div>
      )}

      <Drawer open={!!rhDetailId} onClose={() => setRhDetailId(null)} title={rhDetail?.full_name || ''}
        meta="Fiche RH" status={(vmRh?.enRetard || ctRh?.expire) ? 'alarm' : (ctRh?.echeanceProche ? 'warn' : 'ok')}
        footer={peutGererEquipe && <Button tone="primary" onClick={saveRh}>Enregistrer</Button>}>
        {rhDetail && <>
          {!peutGererEquipe ? (<>
            <DrawerRow label="Type de contrat" mono={false} value={CONTRAT_TYPES.find(c => c.value === rhDetail.contrat_type)?.label || '—'} />
            <DrawerRow label="Fin de contrat" mono={false} value={rhDetail.contrat_fin ? frDate(rhDetail.contrat_fin) : '—'}
              status={ctRh?.expire ? 'alarm' : ctRh?.echeanceProche ? 'warn' : undefined} />
            <DrawerRow label="CNSS déclaré" mono={false} value={rhDetail.contrat_type === 'prestataire' ? 'Non applicable (prestataire)' : (rhDetail.cnss_declare == null ? 'Non renseigné' : (rhDetail.cnss_declare ? 'Oui' : 'Non'))} />
            <DrawerRow label="Salaire mensuel" mono={false} value={rhDetail.salaire_mensuel ? fcfa(rhDetail.salaire_mensuel) : '—'} />
            <DrawerRow label="Assurance maladie — expiration" mono={false} value={rhDetail.assurance_maladie_fin ? frDate(rhDetail.assurance_maladie_fin) : '—'} />
            <DrawerRow label="Dernière visite médicale" mono={false} value={rhDetail.visite_medicale_le ? frDate(rhDetail.visite_medicale_le) : 'Jamais faite'}
              status={vmRh?.enRetard ? 'alarm' : undefined} />
            <DrawerRow label="Périodicité" mono={false} value={`${rhDetail.visite_medicale_mois || 12} mois`} />
            {vmRh?.enRetard && <DrawerRow label="Statut visite médicale" mono={false} status="alarm" value={`En retard de ${vmRh.joursRetard} j`} />}
          </>) : (<>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)', paddingTop: 'var(--sp-3)' }}>
              <Field label="Type de contrat">
                <Select value={rhForm.contrat_type} onChange={e => setRhForm(p => ({ ...p, contrat_type: e.target.value }))} style={{ width: '100%' }}
                  options={[{ value: '', label: '— non renseigné —' }, ...CONTRAT_TYPES]} />
              </Field>
              {rhForm.contrat_type !== 'cdi' && (
                <Field label="Fin de contrat">
                  <Input type="date" value={rhForm.contrat_fin} onChange={e => setRhForm(p => ({ ...p, contrat_fin: e.target.value }))} />
                </Field>
              )}
              {rhForm.contrat_type === 'prestataire' ? (
                <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>Un prestataire n'est pas soumis à la CNSS.</p>
              ) : (
                <Field label="CNSS déclaré">
                  <Select value={rhForm.cnss_declare} onChange={e => setRhForm(p => ({ ...p, cnss_declare: e.target.value }))} style={{ width: '100%' }}
                    options={[{ value: '', label: 'Non renseigné' }, { value: 'true', label: 'Oui' }, { value: 'false', label: 'Non' }]} />
                </Field>
              )}
              <Field label="Salaire mensuel" hint="Utilisé comme base pour la charge SALAIRES dans Point financier.">
                <Input type="number" inputMode="decimal" numeric value={rhForm.salaire_mensuel} onChange={e => setRhForm(p => ({ ...p, salaire_mensuel: e.target.value }))} />
              </Field>
              <Field label="Assurance maladie — expiration">
                <Input type="date" value={rhForm.assurance_maladie_fin} onChange={e => setRhForm(p => ({ ...p, assurance_maladie_fin: e.target.value }))} />
              </Field>
              <Field label="Dernière visite médicale">
                <Input type="date" value={rhForm.visite_medicale_le} onChange={e => setRhForm(p => ({ ...p, visite_medicale_le: e.target.value }))} />
              </Field>
              <Field label="Périodicité (mois)">
                <Input type="number" min="1" value={rhForm.visite_medicale_mois} onChange={e => setRhForm(p => ({ ...p, visite_medicale_mois: e.target.value }))} />
              </Field>
              {vmRh?.enRetard && <AlertBanner tone="alarm" title="Visite médicale en retard">{`En retard de ${vmRh.joursRetard} jour(s).`}</AlertBanner>}
              {vmRh?.jamaisFaite && <AlertBanner tone="warn" title="Visite médicale jamais faite">Aucune date renseignée.</AlertBanner>}
            </div>
          </>)}
        </>}
      </Drawer>

      <Drawer open={!!permDetailId} onClose={() => setPermDetailId(null)} title={permDetail?.full_name || ''} meta="Permissions personnalisées">
        {permDetail && <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)', paddingTop: 'var(--sp-3)' }}>
          <p style={{ font: '400 13px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>
            Par défaut, {permDetail.full_name} a les permissions de son rôle ({roles.find(r => r.key === permDetail.role)?.label || permDetail.role}).
            Cochez ou décochez pour ajuster SON accès uniquement — les autres utilisateurs du même rôle ne sont pas concernés.
            Une case marquée <b>•</b> diffère du défaut du rôle.
          </p>
          {Object.entries(groupBy(permissions, 'category')).map(([cat, perms]) => (
            <div key={cat}>
              <div style={{ font: 'var(--fw-semibold) 13px/1.25 var(--font-ui)', color: 'var(--text-muted)', marginBottom: 'var(--sp-2)' }}>{cat}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                {perms.map(p => (
                  <Checkbox key={p.key}
                    label={userOverride(permDetail.id, p.key) ? `${p.label} •` : p.label}
                    checked={hasEffectivePerm(permDetail, p.key)}
                    onChange={v => toggleUserPerm(permDetail, p.key, v)} />
                ))}
              </div>
            </div>
          ))}
        </div>}
      </Drawer>

      {tab === 'roles' && (
      <div style={{ display: 'flex', gap: 'var(--sp-5)', flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <Panel title="Rôles" flush style={{ flex: '1 1 260px' }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {roles.map(r => (
              <div key={r.key} onClick={() => setSelectedRole(r.key)}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 'var(--sp-3)', padding: 'var(--sp-3) var(--gutter-panel)', cursor: 'pointer',
                  background: selectedRole === r.key ? 'var(--accent-quiet)' : 'transparent', borderBottom: '1px solid var(--border-hairline)' }}>
                <span style={{ font: '400 15px/1.3 var(--font-ui)', color: 'var(--text-body)' }}>
                  {r.label}
                  {r.is_system && <span style={{ marginLeft: 6, color: 'var(--text-muted)', font: '400 12px/1.25 var(--font-ui)' }}>(système)</span>}
                </span>
                {!r.is_system && (
                  <Button size="sm" tone="danger" onClick={(e) => { e.stopPropagation(); deleteRole(r) }}
                    disabled={users.some(u => u.role === r.key)}
                    title={users.some(u => u.role === r.key) ? 'Encore assigné à un compte' : undefined}>Suppr.</Button>
                )}
              </div>
            ))}
          </div>
          <form onSubmit={addRole} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)', padding: 'var(--gutter-panel)', borderTop: '1px solid var(--border-hairline)' }}>
            <Field label="Nouveau rôle — clé (unique, jamais modifiable ensuite)">
              <Input value={newRole.key} onChange={e => setNewRole({ ...newRole, key: e.target.value })} placeholder="ex : responsable_achats" />
            </Field>
            <Field label="Libellé">
              <Input value={newRole.label} onChange={e => setNewRole({ ...newRole, label: e.target.value })} placeholder="ex : Responsable achats" />
            </Field>
            <Button type="submit" tone="dark" size="sm">+ Créer le rôle</Button>
          </form>
        </Panel>

        <Panel title={selectedRole ? `Permissions — ${roles.find(r => r.key === selectedRole)?.label || selectedRole}` : 'Permissions'} flush style={{ flex: '2 1 360px' }}>
          {!selectedRole ? (
            <p style={{ padding: 'var(--gutter-panel)', font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)' }}>Choisissez un rôle à gauche.</p>
          ) : selectedRole === 'admin' ? (
            <div style={{ padding: 'var(--gutter-panel)' }}>
              <AlertBanner tone="info" title="Administrateur">L'admin a toujours accès à tout, indépendamment de cette matrice — rien à cocher ici.</AlertBanner>
            </div>
          ) : (
            <div style={{ padding: 'var(--gutter-panel)', display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
              {Object.entries(groupBy(permissions, 'category')).map(([cat, perms]) => (
                <div key={cat}>
                  <div style={{ font: 'var(--fw-semibold) 13px/1.25 var(--font-ui)', color: 'var(--text-muted)', marginBottom: 'var(--sp-2)' }}>{cat}</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
                    {perms.map(p => (
                      <Checkbox key={p.key} label={p.label} checked={hasPerm(selectedRole, p.key)} onChange={v => togglePerm(selectedRole, p.key, v)} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
      )}

      {tab === 'parametres' && settings && (
        <Panel title="Prix & marge">
          <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
            Les prix carburant (essence, gasoil) se règlent désormais dans Produits & prix. Ici : commission supérette, seuils et autres réglages.
          </p>
          <form onSubmit={savePrices} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
            <FormSection title="Commission supérette">
              <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
                Gaz et lubrifiant ne sont plus estimés à un taux fixe : leur commission se
                calcule désormais réellement à partir des prix de vente/d'achat renseignés
                dans Produits et prix et des quantités vendues déclarées chaque jour. La
                supérette peut désormais faire pareil (ventes par produit déjà saisies par
                la vendeuse) — à condition que le <b>prix d'achat</b> de chaque article soit
                renseigné dans Produits et prix (sinon la marge serait surestimée). Active le
                calcul réel une fois ces prix d'achat à jour ; sinon le taux fixe ci-dessous
                continue de s'appliquer.
              </p>
              <Checkbox label="Calculer la commission supérette réellement (PV − PA par produit vendu)" checked={!!settings.superette_commission_reelle} onChange={v => setSettings({ ...settings, superette_commission_reelle: v })} />
              <Field label="Taux fixe (%) — utilisé tant que le calcul réel n'est pas activé" style={{ maxWidth: 260, marginTop: 'var(--sp-3)' }}>
                <Input type="number" numeric value={settings.taux_superette ?? ''} onChange={e => setSettings({ ...settings, taux_superette: e.target.value })} />
              </Field>
            </FormSection>
            <FormSection title="Seuil de rupture cuve (L)">
              <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
                Niveau physique en dessous duquel il n'y a plus de ventes normales (crépine de la pompe). Sert de base aux prédictions (jours d'autonomie, date de rupture, alerte « commander maintenant ») — le stock utile = stock en cuve − ce seuil.
              </p>
              <Field label="Essence + Gasoil" style={{ maxWidth: 160 }}><Input type="number" numeric value={settings.seuil_rupture ?? 250} onChange={e => setSettings({ ...settings, seuil_rupture: e.target.value })} /></Field>
            </FormSection>
            <FormSection title="Photos (compteurs, dépenses, versements)">
              <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
                Par défaut, les photos sont recommandées mais n'empêchent jamais l'envoi d'une saisie (le gérant doit pouvoir envoyer ses chiffres même si la prise de photo échoue sur son téléphone). Active cette option pour les rendre obligatoires : la saisie sera bloquée tant que la photo manque.
              </p>
              <Checkbox label="Photo obligatoire (bloquante à l'envoi)" checked={!!settings.photo_obligatoire} onChange={v => setSettings({ ...settings, photo_obligatoire: v })} />
            </FormSection>
            <FormSection title="Financement des commandes">
              <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
                Quand les bons seront virés directement en banque, désactive cette option : le formulaire de commande n'affichera plus que le chèque comme mode de paiement (carburant + gaz/lubrifiant).
              </p>
              <Checkbox label="Les bons peuvent financer une commande" checked={settings.bons_utilisables_commande !== false} onChange={v => setSettings({ ...settings, bons_utilisables_commande: v })} />
            </FormSection>
            <FormSection title="Correction des saisies par le gérant">
              <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
                Nombre de jours en arrière pendant lesquels le gérant (et la vendeuse) peuvent créer ou corriger le point d'une journée — au-delà, la journée est verrouillée et seul l'admin peut intervenir.
              </p>
              <Field label="N — jours en arrière" style={{ maxWidth: 160 }}>
                <Input type="number" numeric value={settings.jours_correction_gerant ?? 2} onChange={e => setSettings({ ...settings, jours_correction_gerant: e.target.value })} />
              </Field>
            </FormSection>
            <FormSection title="Déconnexion automatique">
              <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
                Tout utilisateur est déconnecté automatiquement N heures après sa connexion, même si l'onglet reste ouvert — utile sur les téléphones partagés en station.
              </p>
              <Field label="N — heures" hint="1 jour = 24" style={{ maxWidth: 160 }}>
                <Input type="number" numeric value={settings.deconnexion_auto_heures ?? 24} onChange={e => setSettings({ ...settings, deconnexion_auto_heures: e.target.value })} />
              </Field>
            </FormSection>
            <FormSection title="Détection pompes inactives">
              <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 0 }}>
                Une pompe (E1-E4, G1-G4) est signalée « hors service » dans le Journal de bord si son relevé 16h n'a pas bougé sur les N dernières saisies où elle a été renseignée.
              </p>
              <Field label="N — nombre de saisies" style={{ maxWidth: 160 }}>
                <Input type="number" numeric value={settings.pompe_inactive_apres ?? 5} onChange={e => setSettings({ ...settings, pompe_inactive_apres: e.target.value })} />
              </Field>
            </FormSection>
            <Button type="submit" tone="primary" style={{ alignSelf: 'flex-start' }}>Enregistrer les prix</Button>
          </form>
        </Panel>
      )}

      {tab === 'parametres' && (
        <Panel title="Catégories de dépense" flush>
          <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 'var(--sp-4) var(--gutter-panel) 0' }}>
            Liste proposée au gérant dans Saisie du jour → « Dépenses en espèces ». Les catégories système (SBEE, SONEB, SUPERETTE, CARBURANT, AUTRE) ne peuvent pas être supprimées ; tu peux en créer d'autres ou désactiver celles dont tu n'as plus besoin.
          </p>
          <div style={{ margin: 'var(--sp-4) var(--gutter-panel) 0', display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
            {expenseCats.map(c => (
              <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)', padding: 'var(--sp-3)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', border: '1px solid var(--border-hairline)' }}>
                <span style={{ flex: 1, font: '400 15px/1.3 var(--font-ui)', color: 'var(--text-body)' }}>
                  {c.label}
                  {c.is_system && <span style={{ marginLeft: 6, color: 'var(--text-muted)', font: '400 12px/1.25 var(--font-ui)' }}>(système)</span>}
                  {c.non_cash && <span style={{ marginLeft: 6, color: 'var(--text-muted)', font: '400 12px/1.25 var(--font-ui)' }}>— non-cash</span>}
                </span>
                <Checkbox label="Actif" checked={c.actif} onChange={v => toggleExpCatActif(c, v)} />
                {!c.is_system && <Button size="sm" tone="danger" onClick={() => deleteExpCat(c)}>Suppr.</Button>}
              </div>
            ))}
          </div>
          <form onSubmit={addExpCat} style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'end', padding: 'var(--gutter-panel)', marginTop: 'var(--sp-4)', borderTop: '1px solid var(--border-hairline)' }}>
            <Field label="Nouvelle catégorie — clé" style={{ flex: '1 1 160px' }}>
              <Input value={newExpCat.key} onChange={e => setNewExpCat({ ...newExpCat, key: e.target.value })} placeholder="ex : TELEPHONE" />
            </Field>
            <Field label="Libellé" style={{ flex: '1 1 200px' }}>
              <Input value={newExpCat.label} onChange={e => setNewExpCat({ ...newExpCat, label: e.target.value })} placeholder="ex : Téléphone / internet" />
            </Field>
            <Checkbox label="Non-cash (pas de justificatif requis)" checked={newExpCat.non_cash} onChange={v => setNewExpCat({ ...newExpCat, non_cash: v })} />
            <Button type="submit" tone="dark" size="sm">+ Créer</Button>
          </form>
        </Panel>
      )}

      {tab === 'parametres' && (
        <Panel title="Catégories du relevé bancaire" flush>
          <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 'var(--sp-4) var(--gutter-panel) 0' }}>
            À l'import d'un relevé (Rapprochement), chaque ligne est classée en testant ses mots-clés dans l'ordre ci-dessous (insensible aux accents/majuscules) ; "Autre" si rien ne correspond. Modifie les mots-clés à tout moment, ou crée une nouvelle catégorie (ex. "Remise de chèque").
          </p>
          <div style={{ margin: 'var(--sp-4) var(--gutter-panel) 0', display: 'flex', flexDirection: 'column', gap: 'var(--sp-2)' }}>
            {bankLineCats.map(c => (
              <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-3)', padding: 'var(--sp-3)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', border: '1px solid var(--border-hairline)', flexWrap: 'wrap' }}>
                <Input value={c.label} onChange={e => upBankCat(c.id, 'label', e.target.value)} style={{ width: 180 }} />
                {c.is_system && <span style={{ color: 'var(--text-muted)', font: '400 12px/1.25 var(--font-ui)' }}>(système)</span>}
                <Input value={c._motsClesInput} onChange={e => upBankCat(c.id, '_motsClesInput', e.target.value)} placeholder="mots-clés séparés par des virgules" style={{ flex: '1 1 260px' }} />
                <Button size="sm" tone="dark" onClick={() => saveBankCat(c)}>Enregistrer</Button>
                <Checkbox label="Actif" checked={c.actif} onChange={v => toggleBankCatActif(c, v)} />
                {!c.is_system && <Button size="sm" tone="danger" onClick={() => deleteBankCat(c)}>Suppr.</Button>}
              </div>
            ))}
          </div>
          <form onSubmit={addBankCat} style={{ display: 'flex', gap: 'var(--sp-3)', flexWrap: 'wrap', alignItems: 'end', padding: 'var(--gutter-panel)', marginTop: 'var(--sp-4)', borderTop: '1px solid var(--border-hairline)' }}>
            <Field label="Nouvelle catégorie — clé" style={{ flex: '1 1 160px' }}>
              <Input value={newBankCat.key} onChange={e => setNewBankCat({ ...newBankCat, key: e.target.value })} placeholder="ex : remise_cheque" />
            </Field>
            <Field label="Libellé" style={{ flex: '1 1 160px' }}>
              <Input value={newBankCat.label} onChange={e => setNewBankCat({ ...newBankCat, label: e.target.value })} placeholder="ex : Remise de chèque" />
            </Field>
            <Field label="Mots-clés (virgules)" style={{ flex: '1 1 220px' }}>
              <Input value={newBankCat.mots_cles} onChange={e => setNewBankCat({ ...newBankCat, mots_cles: e.target.value })} placeholder="ex : REMISE CHEQUE, REMISE CHQ" />
            </Field>
            <Button type="submit" tone="dark" size="sm">+ Créer</Button>
          </form>
        </Panel>
      )}

      {tab === 'entreprise' && <Entreprise />}
    </div>
  )
}

function FormSection({ title, children }) {
  return (
    <div style={{ padding: 'var(--sp-4)', background: 'var(--surface-raised)', borderRadius: 'var(--radius-1)', border: '1px solid var(--border-hairline)' }}>
      <div style={{ font: 'var(--fw-semibold) 13px/1.25 var(--font-ui)', color: 'var(--text-muted)', marginBottom: 'var(--sp-3)' }}>{title}</div>
      {children}
    </div>
  )
}

const num = (v) => (v === '' || v == null || isNaN(v) ? null : Number(v))
