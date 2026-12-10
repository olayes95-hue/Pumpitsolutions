# Procédure de sauvegarde et restauration — PumpIT Pro

Dette technique, Lot 4 (`docs/PLAN_DETTE_TECHNIQUE.md`). Document de procédure
uniquement — **non testée en conditions réelles** dans cette session (décision prise
avec l'utilisateur : documenter sans déclencher une vraie restauration, qui crée une
ressource Supabase temporaire avec un coût et un délai). À tester par l'utilisateur
quand il le juge utile, en suivant les étapes ci-dessous.

## État constaté le 2026-12-10

Vérifié via `supabase --experimental backups list --project-ref <ref>` sur les deux
projets :

| Projet | Réf | Sauvegardes physiques | PITR |
|---|---|---|---|
| Production (« station ») | `zawfqppfnxeukdzcczet` | Quotidiennes, complétées (8 jours visibles dans la liste) | **Désactivé** |
| Staging (« pumpit-staging ») | `evjzbereanzjjcvskktw` | Quotidiennes, complétées (8 jours visibles) | **Désactivé** |

- Sauvegarde physique quotidienne : permet de restaurer à l'état d'une des 8
  dernières nuits — pas à une minute précise dans la journée.
- PITR (point-in-time recovery) désactivé : en cas d'incident en pleine journée (ex.
  suppression accidentelle de données à 14h), la restauration la plus récente
  disponible est celle de la nuit précédente — tout ce qui s'est passé depuis serait
  perdu par une restauration.
- Pour re-vérifier cet état à tout moment :
  ```bash
  supabase --experimental backups list --project-ref zawfqppfnxeukdzcczet
  supabase --experimental backups list --project-ref evjzbereanzjjcvskktw
  ```

## Activer le PITR (à faire par l'utilisateur — choix payant)

1. Tableau de bord Supabase → projet concerné → **Database → Backups**.
2. Activer « Point in Time Recovery » (ajout payant au plan du projet — vérifier le
   coût affiché avant de confirmer).
3. Une fois activé, une fenêtre de restauration à la minute s'accumule progressivement
   (elle ne couvre pas rétroactivement les jours précédant l'activation).
4. Revérifier avec la commande ci-dessus : `pitr_enabled` doit passer à `true`.

Recommandation : au minimum sur le projet de **production** — c'est celui dont la
perte de données a un vrai coût pour les stations.

## Restaurer à partir d'une sauvegarde physique existante

1. Tableau de bord Supabase → projet concerné → **Database → Backups**.
2. Choisir la sauvegarde (une des 8 dernières nuits) dans la liste.
3. Lancer la restauration — **étape destructive et irréversible** : elle remplace
   l'état actuel de la base par celui de la sauvegarde choisie. Tout ce qui s'est
   passé entre la sauvegarde et maintenant est perdu sur ce projet.
4. Prévoir une indisponibilité de l'application pendant la restauration (durée
   variable selon la taille de la base — à mesurer lors d'un premier test réel).
5. Après restauration : vérifier que l'application se reconnecte normalement, que les
   migrations les plus récentes sont bien présentes (`select * from
   schema_migrations order by applique_le desc limit 10;` — voir Lot 4, à condition
   que la sauvegarde restaurée soit postérieure à l'application de v211), et lancer
   `scripts/check-schema-drift.sh` pour confirmer qu'aucune dérive inattendue n'a été
   introduite par la restauration elle-même.

## Restaurer à un point dans le temps (une fois le PITR activé)

1. Tableau de bord Supabase → projet concerné → **Database → Backups → Point in Time
   Recovery**.
2. Choisir l'horodatage exact à restaurer (dans la fenêtre couverte par le PITR).
3. Même avertissement que ci-dessus : destructif et irréversible sur ce projet,
   indisponibilité à prévoir, vérifications après coup identiques.

## Qui peut déclencher une restauration

Toute restauration (physique ou PITR) est une action du tableau de bord Supabase,
réservée au propriétaire du projet (l'utilisateur) — jamais déclenchée par Claude
dans ce chantier, qu'il s'agisse de staging ou de production (voir règle 2 du plan
de dette technique, qui l'interdit explicitement pour les migrations et s'applique
par principe à toute action destructive en production).

## Reste à faire

- [ ] Décider d'activer le PITR sur production (et éventuellement staging).
- [ ] Faire un premier test réel de restauration (sur staging, jamais directement en
      production) pour mesurer le délai réel et valider que la procédure ci-dessus
      fonctionne comme décrite — non fait dans cette session.
