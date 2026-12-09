// Supabase Edge Function : le 1er de chaque mois, envoie à chaque directeur (role='directeur',
// stations via profile_stations — même source que station.jsx côté app) un e-mail avec le
// compte de résultat du mois précédent pour sa ou ses stations (un seul e-mail groupé par
// directeur, demandé explicitement), résumé dans le corps + détail en pièce jointe CSV.
//
// Mêmes formules que le calcul mono-station de Finance.jsx (produits/totCharges/resultat),
// rejouées ici par station — pas une logique inventée. Volontairement limité au compte de
// résultat (pas le bilan, cumulatif et bien plus complexe — voir migration_v173).
//
// Programmée via Supabase Cron (1x/jour suffit, ex. 06:00 UTC) — ne fait rien si on n'est
// pas le 1er du mois, sauf appel manuel avec { force: true } (test depuis le dashboard/CLI).
//
// Déploiement :
//   supabase functions deploy export-financier-mensuel
// (secrets déjà posés pour notification-poller : BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NOM)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const BREVO_API_KEY = Deno.env.get("BREVO_API_KEY")!
const SENDER_EMAIL = Deno.env.get("BREVO_SENDER_EMAIL") ?? "notifications@pumpit.app"
const SENDER_NOM = Deno.env.get("BREVO_SENDER_NOM") ?? "PumpIT"
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)

// Même protection que notification-poller : le gateway a déjà vérifié la signature du JWT, reste
// à vérifier qu'il s'agit bien de la clé service_role (le planificateur l'utilisera en
// Authorization, voir pg_cron) — pas la clé publique "anon", exposée dans le bundle front-end.
function callerRole(req: Request): string | null {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "")
  const partie = token.split(".")[1]
  if (!partie) return null
  try { return JSON.parse(atob(partie.replace(/-/g, "+").replace(/_/g, "/"))).role ?? null } catch { return null }
}

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS, GET" }
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json" } })
const N = (v: unknown) => (v ? Number(v) : 0)
// Devise résolue par organisation (pays.devise_symbole via organisations.pays_code, repli
// "F" si l'organisation n'a pas encore de pays_code — Lot 2 multi-pays) — plus de "F" fixe.
const fcfa = (devise: string) => (v: number) => Math.round(v).toLocaleString("fr-FR") + " " + devise

async function deviseDeOrganisation(organisationId: number, cache: Map<number, string>): Promise<string> {
  if (cache.has(organisationId)) return cache.get(organisationId)!
  const { data: o } = await sb.from("organisations").select("pays_code, devise_symbole").eq("id", organisationId).maybeSingle()
  let devise = o?.devise_symbole || "F"
  if (o?.pays_code) {
    const { data: p } = await sb.from("pays").select("devise_symbole").eq("code", o.pays_code).maybeSingle()
    if (p?.devise_symbole) devise = p.devise_symbole
  }
  cache.set(organisationId, devise)
  return devise
}

const REVENU_CAT = "AUTRES_PRODUITS"
const CAT_IMPOT_RESULTAT = "IMPOT_RESULTAT"
const LOGO_URL = "https://pumpit-app.vercel.app/brand/pumpit-logo-principal.png"

function csvCell(v: unknown): string {
  const s = String(v ?? "")
  return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
function enveloppeEmail(corpsHtml: string): string {
  return `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;padding:24px;color:#0B1F17;line-height:1.5">
  <div style="margin-bottom:24px"><img src="${LOGO_URL}" alt="PumpIT" style="height:32px;display:block"></div>
  <p style="margin:0 0 16px">Bonjour,</p>
  <div style="margin:0 0 20px">${corpsHtml}</div>
  <p style="margin:0">Cordialement,<br>L'équipe PumpIT</p>
  <hr style="border:none;border-top:1px solid #DCE5E0;margin:24px 0">
  <p style="font-size:12px;color:#6b7a72;margin:0">Cet e-mail est envoyé automatiquement, le 1er de chaque mois, par votre back-office PumpIT.</p>
</div>`.trim()
}

type LigneStation = {
  station_id: number; nom: string
  commCarb: number; commGazLub: number; commSuperette: number; autresProduits: number
  totAuto: number; totManuel: number; perteMontant: number; rembClients: number
  produits: number; totCharges: number; resultat: number
}

// Même calcul que Finance.jsx (per-station) pour la période "periode" (YYYY-MM) donnée.
async function calculerStation(stationId: number, organisationId: number, periode: string, settingsCache: Map<number, any>): Promise<LigneStation> {
  if (!settingsCache.has(organisationId)) {
    const { data } = await sb.from("settings").select("taux_superette, superette_commission_reelle").eq("organisation_id", organisationId).maybeSingle()
    settingsCache.set(organisationId, data || { taux_superette: 0, superette_commission_reelle: false })
  }
  const settings = settingsCache.get(organisationId)

  const [v, cr, cs, exp, pe, ch, crm, st] = await Promise.all([
    sb.from("v_ventes_mensuelles").select("commission_carburant, ventes_superette").eq("station_id", stationId).eq("mois", periode),
    sb.from("v_commission_reelle_mensuelle").select("commission_gaz, commission_lubrifiant, commission_gaz_promo").eq("station_id", stationId).eq("mois", periode),
    sb.from("v_commission_superette_mensuelle").select("commission_superette").eq("station_id", stationId).eq("mois", periode),
    sb.from("expenses").select("categorie, montant").eq("station_id", stationId).gte("report_date", `${periode}-01`).lte("report_date", `${periode}-31`),
    sb.from("v_pertes_mensuelles").select("perte_montant").eq("station_id", stationId).eq("mois", periode),
    sb.from("charges").select("categorie, montant").eq("station_id", stationId).eq("mois", periode),
    sb.from("client_remboursements").select("montant").eq("station_id", stationId).gte("report_date", `${periode}-01`).lte("report_date", `${periode}-31`),
    sb.from("stations").select("nom").eq("id", stationId).maybeSingle(),
  ])

  const commCarb = (v.data || []).reduce((s, r) => s + N(r.commission_carburant), 0)
  const commGazLub = (cr.data || []).reduce((s, r) => s + N(r.commission_gaz) + N(r.commission_lubrifiant) + N(r.commission_gaz_promo), 0)
  const commSuperette = settings.superette_commission_reelle
    ? (cs.data || []).reduce((s, r) => s + N(r.commission_superette), 0)
    : (v.data || []).reduce((s, r) => s + N(r.ventes_superette), 0) * N(settings.taux_superette) / 100
  const autresProduits = (ch.data || []).filter(c => c.categorie === REVENU_CAT).reduce((s, c) => s + N(c.montant), 0)
  const totManuel = (ch.data || []).filter(c => c.categorie !== REVENU_CAT && c.categorie !== CAT_IMPOT_RESULTAT).reduce((s, c) => s + N(c.montant), 0)
  // Correctif : toutes les catégories de dépenses comptent — ne filtrait auparavant que
  // SBEE/CARBURANT, laissant SONEB/SUPERETTE/AUTRE (ex. le loyer) invisibles de l'export
  // envoyé aux directeurs, quel que soit le moyen de paiement (bons ou espèces).
  // SUPERETTE exclue à nouveau ensuite (comme le mono-station Finance.jsx) : la commission
  // supérette est un pourcentage des ventes, pas une marge nette — compter aussi le coût
  // réel des achats double-déduisait le coût d'achat, plombant artificiellement le résultat
  // (vérifié avec l'utilisateur sur un vrai cas : -448 921 F sur la seule activité supérette
  // un mois donné). Même traitement que le carburant, jamais compté ici non plus.
  const totAuto = (exp.data || []).filter(e => e.categorie !== 'SUPERETTE').reduce((s, e) => s + N(e.montant), 0)
  const perteMontant = (pe.data || []).reduce((s, r) => s + N(r.perte_montant), 0)
  const rembClients = (crm.data || []).reduce((s, r) => s + N(r.montant), 0)
  const produits = commCarb + commGazLub + commSuperette + autresProduits
  const totCharges = totAuto + totManuel + perteMontant - rembClients

  return { station_id: stationId, nom: st.data?.nom || `Station ${stationId}`, commCarb, commGazLub, commSuperette, autresProduits, totAuto, totManuel, perteMontant, rembClients, produits, totCharges, resultat: produits - totCharges }
}

function construireEmail(periode: string, lignes: LigneStation[], devise: string) {
  const fmt = fcfa(devise)
  const [an, m] = periode.split("-")
  const moisLabel = new Date(Number(an), Number(m) - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" })
  const total = lignes.reduce((acc, l) => ({ produits: acc.produits + l.produits, totCharges: acc.totCharges + l.totCharges, resultat: acc.resultat + l.resultat }), { produits: 0, totCharges: 0, resultat: 0 })

  const tableau = lignes.map(l => `
    <tr>
      <td style="padding:6px 10px;border-bottom:1px solid #DCE5E0">${l.nom}</td>
      <td style="padding:6px 10px;border-bottom:1px solid #DCE5E0;text-align:right">${fmt(l.produits)}</td>
      <td style="padding:6px 10px;border-bottom:1px solid #DCE5E0;text-align:right">${fmt(l.totCharges)}</td>
      <td style="padding:6px 10px;border-bottom:1px solid #DCE5E0;text-align:right;font-weight:700;color:${l.resultat < 0 ? "#B3261E" : "#0B1F17"}">${fmt(l.resultat)}</td>
    </tr>`).join("")
  const ligneTotal = lignes.length > 1 ? `
    <tr>
      <td style="padding:8px 10px;font-weight:700">Total</td>
      <td style="padding:8px 10px;text-align:right;font-weight:700">${fmt(total.produits)}</td>
      <td style="padding:8px 10px;text-align:right;font-weight:700">${fmt(total.totCharges)}</td>
      <td style="padding:8px 10px;text-align:right;font-weight:700;color:${total.resultat < 0 ? "#B3261E" : "#0B1F17"}">${fmt(total.resultat)}</td>
    </tr>` : ""

  const corps = `
    <p style="margin:0 0 16px">Voici le compte de résultat de <b>${moisLabel}</b>${lignes.length > 1 ? " pour vos stations" : ` pour ${lignes[0].nom}`} — le détail complet (par poste) est en pièce jointe (CSV).</p>
    <table style="border-collapse:collapse;width:100%;font-size:14px">
      <thead><tr>
        <th style="padding:6px 10px;text-align:left;border-bottom:2px solid #0B1F17">Station</th>
        <th style="padding:6px 10px;text-align:right;border-bottom:2px solid #0B1F17">Produits</th>
        <th style="padding:6px 10px;text-align:right;border-bottom:2px solid #0B1F17">Charges</th>
        <th style="padding:6px 10px;text-align:right;border-bottom:2px solid #0B1F17">Résultat</th>
      </tr></thead>
      <tbody>${tableau}${ligneTotal}</tbody>
    </table>`
  const sujet = lignes.length > 1 ? `Compte de résultat — ${moisLabel} (${lignes.length} stations)` : `Compte de résultat — ${lignes[0].nom} — ${moisLabel}`

  const csvRows = [["Station", "Poste", "Montant"]]
  for (const l of lignes) {
    csvRows.push(
      [l.nom, "Commission carburant", String(Math.round(l.commCarb))],
      [l.nom, "Commission gaz + lubrifiant", String(Math.round(l.commGazLub))],
      [l.nom, "Commission supérette", String(Math.round(l.commSuperette))],
      [l.nom, "Autres produits", String(Math.round(l.autresProduits))],
      [l.nom, "= PRODUITS", String(Math.round(l.produits))],
      [l.nom, "Dépenses quotidiennes (auto, toutes catégories)", String(Math.round(l.totAuto))],
      [l.nom, "Pertes livraison (auto)", String(Math.round(l.perteMontant))],
      [l.nom, "Charges fixes", String(Math.round(l.totManuel))],
      [l.nom, "Remboursements clients (déduits)", String(-Math.round(l.rembClients))],
      [l.nom, "= CHARGES", String(Math.round(l.totCharges))],
      [l.nom, "RÉSULTAT", String(Math.round(l.resultat))],
    )
  }
  const csv = csvRows.map(r => r.map(csvCell).join(";")).join("\n")
  return { sujet, html: enveloppeEmail(corps), csv }
}

async function envoyerEmail(email: string, sujet: string, html: string, csv: string, periode: string) {
  const csvB64 = btoa(unescape(encodeURIComponent(csv)))
  const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: SENDER_EMAIL, name: SENDER_NOM }, to: [{ email }], subject: sujet, htmlContent: html,
      attachment: [{ name: `compte-resultat-${periode}.csv`, content: csvB64 }],
    }),
  })
  return { ok: resp.ok, body: await resp.json().catch(() => ({})) }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS })
  // Sans ce contrôle, n'importe qui connaissant la clé publique "anon" pourrait déclencher
  // cette fonction — et avec { force: true }, renvoyer l'export à tous les directeurs, même déjà
  // envoyé, autant de fois qu'il veut.
  if (callerRole(req) !== "service_role") return json({ error: "Non autorisé." }, 403)
  try {
    const body = await req.json().catch(() => ({}))
    const force = !!body.force
    const today = new Date()
    if (!force && today.getUTCDate() !== 1) return json({ ok: true, skip: "pas le 1er du mois" })

    // Période = le mois qui vient de se terminer (on est le 1er).
    const periode = body.periode || (() => {
      const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1))
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
    })()

    const { data: rows, error } = await sb.rpc("directeurs_stations_pour_export")
    if (error) return json({ error: error.message }, 500)

    const parDirecteur = new Map<string, { email: string; full_name: string; stations: { station_id: number; organisation_id: number }[] }>()
    for (const r of (rows || [])) {
      const e = parDirecteur.get(r.profile_id) || { email: r.email, full_name: r.full_name, stations: [] }
      e.stations.push({ station_id: r.station_id, organisation_id: r.organisation_id })
      parDirecteur.set(r.profile_id, e)
    }

    const settingsCache = new Map<number, any>()
    const deviseCache = new Map<number, string>()
    const resultats: Record<string, string> = {}
    for (const [profileId, d] of parDirecteur) {
      if (!force) {
        const { data: deja } = await sb.from("export_financier_envois").select("id").eq("type", "mensuel").eq("periode", periode).eq("profile_id", profileId).maybeSingle()
        if (deja) { resultats[d.email] = "déjà envoyé"; continue }
      }
      try {
        const lignes = await Promise.all(d.stations.map(s => calculerStation(s.station_id, s.organisation_id, periode, settingsCache)))
        // Un directeur a ses stations dans UNE organisation — la devise de la première suffit.
        const devise = await deviseDeOrganisation(d.stations[0].organisation_id, deviseCache)
        const { sujet, html, csv } = construireEmail(periode, lignes, devise)
        const { ok, body: brevoBody } = await envoyerEmail(d.email, sujet, html, csv, periode)
        await sb.from("export_financier_envois").upsert({
          type: "mensuel", periode, profile_id: profileId, statut: ok ? "envoye" : "echec",
          erreur: ok ? null : JSON.stringify(brevoBody),
        }, { onConflict: "type,periode,profile_id" })
        resultats[d.email] = ok ? "envoyé" : "échec: " + JSON.stringify(brevoBody)
      } catch (e) {
        await sb.from("export_financier_envois").upsert({ type: "mensuel", periode, profile_id: profileId, statut: "echec", erreur: String(e) }, { onConflict: "type,periode,profile_id" })
        resultats[d.email] = "erreur: " + String(e)
      }
    }

    return json({ ok: true, periode, resultats })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
