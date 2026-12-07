#!/usr/bin/env bash
# ============================================================
#  Lot 1 (docs/PLAN_DETTE_TECHNIQUE.md) — Edge Functions refusant un appelant non autorisé.
#
#  Contrairement aux autres tests de ce dossier (SQL, transaction + rollback), une Edge
#  Function s'autorise elle-même via du code applicatif (vérification agent_can() / rôle JWT
#  décodé), pas uniquement via RLS — il faut donc l'appeler réellement en HTTP pour vérifier
#  cette protection. AUCUNE donnée n'est modifiée : chaque appel est fait avec des entrées
#  volontairement invalides/absentes, précisément pour qu'il soit rejeté avant d'agir.
#
#  Clé anon (publique, déjà embarquée dans le bundle front — pas un secret) : lue depuis
#  .secrets/staging.env si présent, sinon à exporter soi-même (STAGING_URL, STAGING_ANON_KEY).
#  Clé service_role (sensible, JAMAIS dans ce dépôt) : à exporter dans STAGING_SERVICE_ROLE_KEY
#  pour activer la moitié "doit réussir" des tests ci-dessous ; sans elle, cette moitié est
#  signalée "ignorée", pas faussement verte.
#
#  Usage : bash supabase/tests/edge_functions_autorisation.sh
# ============================================================
set -uo pipefail

if [ -f "$(dirname "$0")/../../.secrets/staging.env" ]; then
  # shellcheck disable=SC1091
  source "$(dirname "$0")/../../.secrets/staging.env"
  STAGING_URL="${STAGING_URL:-$VITE_SUPABASE_URL}"
  STAGING_ANON_KEY="${STAGING_ANON_KEY:-$VITE_SUPABASE_ANON_KEY}"
fi

if [ -z "${STAGING_URL:-}" ] || [ -z "${STAGING_ANON_KEY:-}" ]; then
  echo "STAGING_URL / STAGING_ANON_KEY manquants (ni .secrets/staging.env, ni variables exportées) — arrêt." >&2
  exit 1
fi

ECHECS=0

attendre_rejet() {
  local nom="$1" url="$2" auth_header="$3" body="$4"
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$url" \
    -H "Content-Type: application/json" -H "$auth_header" --data "$body")
  if [ "$code" = "401" ] || [ "$code" = "403" ]; then
    echo "OK  $nom — appelant non autorisé rejeté (HTTP $code)"
  else
    echo "ÉCHEC  $nom — attendu 401/403, obtenu HTTP $code : RÉGRESSION POSSIBLE sur l'autorisation de cette fonction"
    ECHECS=$((ECHECS + 1))
  fi
}

BASE="$STAGING_URL/functions/v1"
ANON_HEADER="Authorization: Bearer $STAGING_ANON_KEY"

# --- Chaque fonction doit rejeter la clé anon seule (aucun agent authentifié derrière) -----
attendre_rejet "send-notification (clé anon)" "$BASE/send-notification" "$ANON_HEADER" '{}'
# Corps bien formé (email/role présents) : admin-create-agent valide d'abord la forme du
# payload (400 si email/role absents) avant de vérifier l'autorisation — un corps vide
# teste donc la validation d'entrée, pas l'autorisation. Un e-mail de test manifestement
# fictif et un rôle qui existe réellement font atteindre le contrôle agent_can('agents').
attendre_rejet "admin-create-agent (clé anon)" "$BASE/admin-create-agent" "$ANON_HEADER" '{"email":"test-sans-autorisation@example.com","role":"support"}'
attendre_rejet "notification-poller (clé anon)" "$BASE/notification-poller" "$ANON_HEADER" '{}'
attendre_rejet "export-financier-mensuel (clé anon)" "$BASE/export-financier-mensuel" "$ANON_HEADER" '{}'

# --- Non-régression de l'escalade de privilège historique (admin-create-agent) ------------
# Rappel de l'incident corrigé cette année (voir SPECIFICATIONS_TECHNIQUES.md §4.6) : un lien
# de récupération de mot de passe était généré même pour un compte déjà existant, permettant
# à tout détenteur de la permission "agents" de reprendre le mot de passe d'un compte qui
# n'était pas censé lui appartenir. Non testable sans un agent authentifié réel (hors scope
# anon ci-dessus) — à couvrir par un test manuel documenté dans docs/PLAN_DE_TESTS.md tant
# qu'aucun compte de service "agent de test avec permission agents" n'existe sur staging.

if [ -n "${STAGING_SERVICE_ROLE_KEY:-}" ]; then
  SERVICE_HEADER="Authorization: Bearer $STAGING_SERVICE_ROLE_KEY"
  code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$BASE/notification-poller" -H "$SERVICE_HEADER")
  if [ "$code" = "200" ] || [ "$code" = "204" ]; then
    echo "OK  notification-poller (clé service_role) — autorisé comme attendu (HTTP $code)"
  else
    echo "ÉCHEC  notification-poller (clé service_role) — attendu 200/204, obtenu HTTP $code"
    ECHECS=$((ECHECS + 1))
  fi
else
  echo "IGNORÉ  moitié « doit réussir » (clé service_role) — STAGING_SERVICE_ROLE_KEY non fournie"
fi

if [ "$ECHECS" -gt 0 ]; then
  echo "$ECHECS échec(s) — voir ci-dessus."
  exit 1
fi
echo "edge_functions_autorisation.sh : tous les contrôles exécutés ont passé."
