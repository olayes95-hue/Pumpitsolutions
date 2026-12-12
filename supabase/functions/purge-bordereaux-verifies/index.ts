// Supabase Edge Function : à appeler périodiquement (pg_cron, voir cron.job
// "purge-bordereaux-verifies-mensuel") — supprime du Storage les photos de bordereaux de
// versement (deposits.photo_path, bucket "bordereaux") une fois qu'ils sont vérifiés depuis
// plus de 30 jours (migration_v218). Politique de conservation, pas une correction de bug :
// réduit le volume de photos stockées indéfiniment, une fois la vérification jugée assez
// ancienne pour ne plus avoir besoin d'être annulée ("Dévérifier", BankRecon.jsx).
//
// La ligne deposits elle-même n'est JAMAIS supprimée — seule la photo Storage disparaît,
// photo_path passe à null et photo_purgee_le garde la trace que la photo a existé.
//
// Déploiement :
//   supabase functions deploy purge-bordereaux-verifies
// (pas de secret supplémentaire : SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY/SUPABASE_ANON_KEY
// sont déjà fournis automatiquement à toute edge function Supabase)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)
const BUCKET = "bordereaux"
const DELAI_JOURS = 30

// Même contrôle d'accès que notification-poller : le planificateur (pg_cron, via
// net.http_post) appelle avec la clé service_role en Authorization ; un appel avec la clé
// publique "anon" aurait role:"anon", pas "service_role" — rejeté.
function callerRole(req: Request): string | null {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "")
  const partie = token.split(".")[1]
  if (!partie) return null
  try { return JSON.parse(atob(partie.replace(/-/g, "+").replace(/_/g, "/"))).role ?? null } catch { return null }
}

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS, GET" }
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json" } })

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS })
  if (callerRole(req) !== "service_role") return json({ error: "Non autorisé." }, 403)
  try {
    const seuil = new Date(Date.now() - DELAI_JOURS * 24 * 60 * 60 * 1000).toISOString()
    const { data: rows, error } = await sb.from("deposits").select("id, photo_path")
      .eq("verifie", true).not("photo_path", "is", null).lt("verifie_at", seuil)
    if (error) return json({ error: error.message }, 500)

    const aPurger = rows || []
    const paths = aPurger.map(r => r.photo_path).filter(Boolean)
    for (let i = 0; i < paths.length; i += 100) {
      const { error: sErr } = await sb.storage.from(BUCKET).remove(paths.slice(i, i + 100))
      if (sErr) return json({ error: sErr.message }, 500)
    }
    if (aPurger.length) {
      const { error: uErr } = await sb.from("deposits")
        .update({ photo_path: null, photo_purgee_le: new Date().toISOString() })
        .in("id", aPurger.map(r => r.id))
      if (uErr) return json({ error: uErr.message }, 500)
    }

    return json({ ok: true, purges: aPurger.length })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
