import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth.jsx'

// Logo PumpIT, ou celui du pays si un partenaire l'a personnalisé (Lot 9). "principal" =
// foncé sur fond clair, "inverse" = clair sur fond foncé (navigation, back-office) — les
// deux variantes déjà utilisées partout dans l'app, inchangées par défaut.
const DEFAUT = { principal: '/brand/pumpit-logo-principal.png', inverse: '/brand/pumpit-logo-inverse.png' }

// Même règle que appliquerTheme() : le pays du client (tenant) s'il existe, sinon celui
// de l'agent connecté s'il en a exactement un — jamais une devinette sur plusieurs pays.
function paysEffectif(pays, agentPays) {
  if (pays) return pays
  if (agentPays?.length === 1) return agentPays[0]
  return null
}

export default function Logo({ variant = 'principal', ...props }) {
  const { pays, agentPays } = useAuth()
  const p = paysEffectif(pays, agentPays)
  const chemin = variant === 'inverse' ? p?.logo_inverse : p?.logo_principal
  const src = chemin ? supabase.storage.from('vitrine').getPublicUrl(chemin).data.publicUrl : DEFAUT[variant]
  return <img src={src} alt="PumpIT" {...props} />
}
