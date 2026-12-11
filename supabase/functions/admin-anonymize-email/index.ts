// Supabase Edge Function : anonymise l'email auth.users d'un compte, dans le cadre d'une
// résiliation client (dette technique, Lot 6). Nécessite l'API Admin de Supabase Auth
// (clé service_role), comme admin-update-email (migration_v131) — mais celle-ci est gated
// is_admin() (même organisation que l'appelant) alors qu'ici l'appelant est un admin
// PLATEFORME agissant sur N'IMPORTE QUELLE organisation (celle qui résilie), jamais la
// sienne : on ne peut donc pas réutiliser la même vérification de visibilité RLS par
// profil (tenant_isolation la bloquerait). La fonction SQL anonymiser_organisation()
// (migration_v212) a déjà fait toute la vérification d'autorisation et de confirmation
// avant de renvoyer les profile_id à traiter ici — cette edge function ne revérifie que
// « l'appelant est bien admin plateforme », pas la visibilité de CE profil précis.
//
// Déploiement :
//   supabase functions deploy admin-anonymize-email
// (pas de secret supplémentaire : SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY/SUPABASE_ANON_KEY
// sont déjà fournis automatiquement à toute edge function Supabase)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "content-type": "application/json" } })

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS })
  try {
    const { profile_id } = await req.json()
    if (!profile_id) return json({ error: "profile_id requis" }, 400)

    const asCaller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    })
    const { data: suisJeAdminPlateforme } = await asCaller.rpc("is_platform_admin")
    if (!suisJeAdminPlateforme) return json({ error: "Réservé à l'administrateur de la plateforme." }, 403)

    // Adresse générée, jamais fournie par l'appelant — déterministe (préfixe des 8
    // premiers caractères de l'uuid) pour rester lisible dans les journaux sans jamais
    // révéler l'adresse d'origine.
    const emailAnonymise = `anonymise-${String(profile_id).slice(0, 8)}@pumpits.invalid`
    const { error } = await sb.auth.admin.updateUserById(profile_id, { email: emailAnonymise, email_confirm: true })
    if (error) return json({ error: error.message }, 400)

    return json({ ok: true, email: emailAnonymise })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
