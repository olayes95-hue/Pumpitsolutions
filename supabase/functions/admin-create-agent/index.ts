// Supabase Edge Function : crée directement un compte agent PumpIT (équipe plateforme), sans
// passer par l'écran de connexion public (qui rattache toujours le compte à une organisation —
// voir handle_new_user — et demande un code entreprise, pensé pour les clients, pas l'équipe).
//
// Nécessite l'API Admin de Supabase Auth (clé service_role) — impossible depuis le navigateur,
// donc impossible en direct depuis Agents.jsx (même raison que admin-update-email).
//
// Déploiement :
//   supabase functions deploy admin-create-agent
// (pas de secret supplémentaire à poser : SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY/
// SUPABASE_ANON_KEY sont déjà fournis automatiquement à toute edge function Supabase)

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
    const { email, role } = await req.json()
    if (!email || !role) return json({ error: "email et role requis" }, 400)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Adresse email invalide." }, 400)

    // Contrôle d'accès avec le jeton de l'APPELANT (même pattern que admin-update-email) :
    // `sb` utilise service_role et contourne tout, donc on vérifie nous-mêmes la permission
    // avant d'agir — sinon n'importe quel compte connecté pourrait se créer des collègues.
    const asCaller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    })
    const { data: autorise } = await asCaller.rpc("agent_can", { p_permission: "agents" })
    if (!autorise) return json({ error: "Permission « équipe » requise." }, 403)
    const { data: roleExiste } = await asCaller.from("plateforme_roles").select("key").eq("key", role).maybeSingle()
    if (!roleExiste) return json({ error: `Rôle inconnu : ${role}` }, 400)

    const { data: created, error: createErr } = await sb.auth.admin.createUser({
      email, email_confirm: true, password: crypto.randomUUID(),
    })
    if (createErr) {
      // Compte déjà existant (ancien client, agent déjà créé puis retiré…) : même résultat que
      // "Rattacher un compte existant" (agent_definir, déjà protégé par agent_can('agents')) —
      // pas besoin que l'admin sache si le compte existait déjà, "Créer un nouvel agent"
      // marche dans les deux cas.
      //
      // Faille trouvée en revue de sécurité : NE JAMAIS générer de lien de récupération de mot
      // de passe ici. Un compte "déjà existant" peut être celui de N'IMPORTE QUI dans toute la
      // plateforme (le gérant d'un client, par exemple) — rien ne garantit que l'appelant en est
      // le propriétaire légitime. Renvoyer un lien de réinitialisation permettrait à n'importe
      // quel agent ayant la permission "agents" de prendre le contrôle d'un compte existant
      // arbitraire en tapant juste son e-mail, en plus de le rattacher à l'équipe PumpIT. Le
      // rattachement seul (agent_definir) ne touche jamais au mot de passe — on s'arrête là.
      if (!/already.*registered/i.test(createErr.message)) return json({ error: createErr.message }, 400)

      // Signalement utilisateur : un agent créé ainsi s'est retrouvé rattaché au client dont il
      // était déjà gérant, sans que l'admin le sache (agent_definir ne touche jamais à
      // l'organisation/au rôle tenant — comportement voulu pour un vrai double rôle, mais
      // silencieux). On regarde donc AVANT d'agir si ce compte a déjà des données tenant, pour
      // le dire clairement à l'admin plutôt que de laisser la surprise.
      const { data: existant } = await sb.rpc("profil_tenant_par_email", { p_email: email })
      const info = existant?.[0]

      const { error: defErr } = await asCaller.rpc("agent_definir", { p_email: email, p_role: role })
      if (defErr) return json({ error: defErr.message }, 400)
      return json({
        ok: true, deja_existant: true,
        rattachement_tenant: info?.organisation_id ? { organisation: info.organisation_nom, role: info.role } : null,
      })
    }

    // handle_new_user (trigger sur auth.users) vient de rattacher ce compte à une organisation
    // par défaut et de lui donner le rôle "gerant" — on efface ça : un agent plateforme n'est
    // rattaché à aucune station ni organisation.
    const { error: updErr } = await sb.from("profiles").update({
      organisation_id: null, station_id: null, plateforme_role: role, approved: true,
    }).eq("id", created.user.id)
    if (updErr) return json({ error: updErr.message }, 400)

    // Lien pour que l'agent choisisse son mot de passe — UNIQUEMENT ici, un compte tout juste
    // créé par cet appel (aucune donnée ni accès préexistants à protéger). L'admin le transmet à
    // la main (WhatsApp, email…), pas d'hypothèse sur un fournisseur d'email.
    // redirectTo = pro.pumpits.fr : SANS ça, le lien renvoie vers l'URL "Site URL" par défaut du
    // projet Supabase (générique, pas forcément configurée) au lieu de l'app — exactement comme
    // resetPasswordForEmail côté app normale (voir lib/auth.jsx), sinon l'événement
    // PASSWORD_RECOVERY n'est jamais détecté et l'écran "nouveau mot de passe" ne s'affiche pas.
    const { data: link, error: linkErr } = await sb.auth.admin.generateLink({
      type: "recovery", email, options: { redirectTo: "https://pro.pumpits.fr" },
    })
    if (linkErr) return json({ error: linkErr.message }, 400)

    return json({ ok: true, deja_existant: false, action_link: link.properties?.action_link })
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
