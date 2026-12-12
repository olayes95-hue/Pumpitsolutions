// Supabase Edge Function : à appeler périodiquement (pg_cron, voir cron.job
// "purge-photos-compteur-mensuel") — supprime du Storage les photos de compteur
// (attachments.categorie='compteur', bucket "bordereaux") d'un mois (station, mois) clos
// depuis au moins 30 jours, si ce mois n'a AUCUNE alerte encore active parmi les 4 qui
// s'appuient sur les relevés compteur/cuve : ECART_STOCK, ECART_COMPTEUR,
// RELEVE_COMPTEUR_MANQUANT, DONNEES_INCOHERENTES (migration_v219). Couvre deux cas : aucune
// de ces alertes n'est jamais sortie ce mois-là, OU elles sont sorties mais ont toutes été
// marquées traitées (alert_dismissals, écran Alertes) — dans les deux cas, plus rien à
// vérifier sur ces photos. Politique de conservation, pas une correction de bug.
//
// Les lignes attachments ne sont JAMAIS supprimées — seule la photo Storage disparaît,
// photo_path passe à null et photo_purgee_le garde la trace qu'elle a existé.
//
// Déploiement :
//   supabase functions deploy purge-photos-compteur-sans-ecart
// (pas de secret supplémentaire : SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY/SUPABASE_ANON_KEY
// sont déjà fournis automatiquement à toute edge function Supabase)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
const BUCKET = "bordereaux"
const DELAI_JOURS = 30
const TYPES_ECART = ["ECART_STOCK", "ECART_COMPTEUR", "RELEVE_COMPTEUR_MANQUANT", "DONNEES_INCOHERENTES"]

function callerRole(req: Request): string | null {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "")
  const partie = token.split(".")[1]
  if (!partie) return null
  try { return JSON.parse(atob(partie.replace(/-/g, "+").replace(/_/g, "/"))).role ?? null } catch { return null }
}

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS, GET" }
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json" } })

// Dernier jour du mois "YYYY-MM", en arithmétique pure (même logique que lastDayOfMonth
// côté front, src/lib/format.js — évite un aller-retour par Date() qui peut décaler selon
// le fuseau horaire).
function dernierJourDuMois(yyyyMm: string): string {
  const [y, m] = yyyyMm.split("-").map(Number)
  const jours = [31, (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return `${yyyyMm}-${String(jours[m - 1]).padStart(2, "0")}`
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS })
  if (callerRole(req) !== "service_role") return json({ error: "Non autorisé." }, 403)
  try {
    const { data: photos, error } = await sb.from("attachments")
      .select("id, station_id, report_date, photo_path")
      .eq("categorie", "compteur").not("photo_path", "is", null)
    if (error) return json({ error: error.message }, 500)

    // Regroupe par (station, mois) — un mois clos depuis moins de 30 jours est ignoré.
    const parMois = new Map<string, { station_id: number; mois: string; items: typeof photos }>()
    for (const p of photos || []) {
      const mois = String(p.report_date).slice(0, 7)
      const finMois = new Date(dernierJourDuMois(mois) + "T00:00:00Z")
      if (Date.now() - finMois.getTime() < DELAI_JOURS * 24 * 60 * 60 * 1000) continue
      const cle = `${p.station_id}|${mois}`
      if (!parMois.has(cle)) parMois.set(cle, { station_id: p.station_id, mois, items: [] })
      parMois.get(cle)!.items.push(p)
    }

    let purges = 0
    for (const { station_id, mois, items } of parMois.values()) {
      const debut = `${mois}-01`, fin = dernierJourDuMois(mois)
      const { data: alertes, error: aErr } = await sb.from("v_alerts").select("report_date, type")
        .eq("station_id", station_id).gte("report_date", debut).lte("report_date", fin).in("type", TYPES_ECART)
      if (aErr) return json({ error: aErr.message }, 500)

      if ((alertes || []).length > 0) {
        const { data: dismiss, error: dErr } = await sb.from("alert_dismissals").select("report_date, type")
          .eq("station_id", station_id).gte("report_date", debut).lte("report_date", fin).in("type", TYPES_ECART)
        if (dErr) return json({ error: dErr.message }, 500)
        const traitees = new Set((dismiss || []).map(d => `${d.report_date}|${d.type}`))
        const encoreActives = (alertes || []).some(a => !traitees.has(`${a.report_date}|${a.type}`))
        if (encoreActives) continue // au moins une alerte pas encore traitée ce mois-ci : on garde les photos
      }

      const paths = items!.map(p => p.photo_path).filter(Boolean) as string[]
      for (let i = 0; i < paths.length; i += 100) {
        const { error: sErr } = await sb.storage.from(BUCKET).remove(paths.slice(i, i + 100))
        if (sErr) return json({ error: sErr.message }, 500)
      }
      const { error: uErr } = await sb.from("attachments")
        .update({ photo_path: null, photo_purgee_le: new Date().toISOString() })
        .in("id", items!.map(p => p.id))
      if (uErr) return json({ error: uErr.message }, 500)
      purges += paths.length
    }

    return json({ ok: true, purges })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
