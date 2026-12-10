#!/usr/bin/env bash
# Compare le schéma staging et production (lecture seule — ne modifie jamais rien).
# Dette technique, Lot 4 (docs/PLAN_DETTE_TECHNIQUE.md).
#
# Usage :
#   STAGING_DB_URL="postgresql://..." PRODUCTION_DB_URL="postgresql://..." ./scripts/check-schema-drift.sh
#
# Les URL ne sont JAMAIS en dur ici — toujours passées par variable d'environnement
# (ou un .env local, jamais commité). Sortie : un diff texte ; vide = schémas
# identiques. Utile avant/après une fusion de migration pour confirmer qu'aucune
# dérive imprévue ne s'est glissée entre les deux environnements.
set -euo pipefail

if [[ -z "${STAGING_DB_URL:-}" || -z "${PRODUCTION_DB_URL:-}" ]]; then
  echo "Erreur : définir STAGING_DB_URL et PRODUCTION_DB_URL (variables d'environnement)." >&2
  exit 1
fi

tmp_dir=$(mktemp -d)
trap 'rm -rf "$tmp_dir"' EXIT

# pg_dump direct (pas "supabase db dump", qui nécessite Docker/Podman — pas toujours
# disponible). --no-owner/--no-privileges/--no-comments : on compare la STRUCTURE
# (tables, colonnes, fonctions, policies, vues), pas les rôles propriétaires qui
# diffèrent légitimement d'un projet Supabase à l'autre.
echo "Dump du schéma staging..." >&2
pg_dump --schema-only --no-owner --no-privileges --no-comments --schema=public "$STAGING_DB_URL" > "$tmp_dir/staging.sql"

echo "Dump du schéma production..." >&2
pg_dump --schema-only --no-owner --no-privileges --no-comments --schema=public "$PRODUCTION_DB_URL" > "$tmp_dir/production.sql"

echo "--- Dérive staging → production (lignes présentes d'un côté, absentes de l'autre) ---"
if diff -u "$tmp_dir/staging.sql" "$tmp_dir/production.sql"; then
  echo "Aucune dérive : les deux schémas sont identiques."
fi
