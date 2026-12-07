# Audit de la dette technique — PumpIT Pro

**Phase 0** du `PLAN_DETTE_TECHNIQUE.md`, lecture seule, exécuté le 2026-12-07. Aucun fichier du dépôt n'a été modifié pour produire ce document ; toutes les affirmations ci-dessous ont été vérifiées contre le code réel et/ou la base de production (lecture seule), pas supposées.

---

## 1. Lot 1 — Filet de sécurité : CI et tests

| Point | État réel | Gravité | Effort | Risque de régression |
|---|---|---|---|---|
| Aucun workflow GitHub Actions | **Confirmé** — `.github/workflows/` n'existe pas. | Haute | S | Aucun (ajout pur) |
| Aucune config ESLint/Prettier | **Confirmé** — aucun fichier `.eslintrc*`/`.prettierrc*`/`eslint.config.*`, aucune dépendance correspondante dans `package.json`. | Moyenne | S | Aucun si non bloquant au départ (comme prévu dans le plan) |
| Test icône manquante dans `Icon.jsx` | **À faire, mais aucun bug actif aujourd'hui.** Comparaison exhaustive entre chaque `<Icon name="...">` littéral de `src/**/*.jsx` et `REGISTRY` (67 clés) : **zéro icône manquante actuellement**. Les deux incidents cités (`history`, `calendar-clock`) sont déjà corrigés. Le test proposé est donc préventif, pas correctif. | Basse (préventif) | S | Aucun |
| Tests de sécurité DB (isolation, rôles, Edge Functions) | **À écrire**, aucun script `.sql` de ce type n'existe dans le dépôt aujourd'hui (seuls les tests Vitest `tests/*.test.js` existent). La méthode de référence (transaction + rollback + JWT simulé) est bien établie dans `PLAN_DE_TESTS.md`, réutilisable directement. | Haute | M | Aucun (ajout pur), mais consomme du temps d'exécution si lancé en CI sur staging |
| Edge Functions à couvrir | **Liste confirmée à jour, 6 fonctions exactement**, identique à `SPECIFICATIONS_TECHNIQUES.md` §6 : `ocr-bordereau`, `admin-update-email`, `admin-create-agent`, `send-notification`, `notification-poller`, `export-financier-mensuel`. Aucune dérive entre code et documentation sur ce point. | — | — | — |
| Tests de non-régression des calculs financiers | **À écrire.** Aucun jeu de données figé ni test de ce type actuellement — seuls `tests/bankImport.test.js`, `tests/orderReception.test.js`, `tests/pumpStatus.test.js` touchent à de la logique métier, mais pas aux formules de commission/Point financier elles-mêmes. | Critique | M | Aucun (ajout pur) |

**Lot proposé : 1 (confirmé).**

## 2. Lot 2 — Exactitude et cohérence des données

### 2.1 Piège `settings.id = 1`

**Confirmé, périmètre exact établi** — 9 occurrences de `.eq('id', 1)` sur `settings`, toutes identifiées précisément :

| Fichier | Ligne | Colonnes lues |
|---|---|---|
| `src/lib/auth.jsx` | 154 | `deconnexion_auto_heures` |
| `src/pages/Prevision.jsx` | 45 | `essence_pa,gasoil_pa` |
| `src/pages/Journal.jsx` | 77 | `pompe_inactive_apres` |
| `src/pages/Stations.jsx` | 74 | `*` |
| `src/pages/Aide.jsx` | 64 | `jours_correction_gerant` |
| `src/pages/Submit.jsx` | 191 | `*` |
| `src/pages/Products.jsx` | 90 | `*` |
| `src/pages/Finance.jsx` | 115 | `*` |
| `src/pages/Orders.jsx` | 145 | `*` |

Aucune autre occurrence ailleurs dans `src/`. Le mécanisme qui rend ça inoffensif aujourd'hui (policy `tenant_isolation` restrictive sur `settings`, qui filtre déjà par organisation avant que `id=1` ne s'applique) a été revérifié et tient toujours. **Gravité : Moyenne** (correct aujourd'hui, fragile sous un futur contexte `SECURITY DEFINER`/`service_role` qui bypasserait RLS). **Effort : S** (remplacer `.eq('id', 1)` par rien — la policy suffit déjà à retourner la bonne ligne — ou par `.eq('organisation_id', orgId)` si une clause explicite est préférée). **Lot 2.**

### 2.2 Doublon `lubrifiant_types` / `products(categorie='lubrifiant')`

**Confirmé, et plus simple que prévu.** La table `lubrifiant_types` existe en production avec **15 lignes**, mais :
- **Zéro usage dans `src/` ou `supabase/functions/`** (recherche exhaustive, aucune occurrence).
- **Zéro contrainte de clé étrangère** pointant vers elle.
- **Zéro vue ou fonction** qui en dépend.

C'est une table orpheline, pas un doublon activement entretenu en double écriture comme le laissait supposer le plan initial — personne ne la lit ni ne l'écrit depuis le code aujourd'hui. **Gravité : Basse** (aucun risque fonctionnel actif). **Effort : S** (confirmer avec l'utilisateur qu'elle est bien obsolète, puis la supprimer directement — pas besoin de plan de migration progressif, il n'y a rien à migrer). **Lot 2** (mais plus simple que prévu, peut être traité en quelques minutes dans un lot plus large plutôt qu'un sous-chantier séparé).

### 2.3 Fonctions `SECURITY DEFINER` : `search_path` et vérification de l'appelant

**Vérification exhaustive faite sur les 53 fonctions `SECURITY DEFINER`** (`plpgsql`/`sql`) du schéma `public` :

- **`search_path` : 53/53 le fixent explicitement.** Aucune exception. Ce point du Lot 2 est **déjà entièrement couvert**, rien à corriger.
- **Vérification de l'appelant** : 24 fonctions l'expriment par un `raise exception` explicite (toutes les `bo_*`, `agent_definir`, `enregistrer_saisie_jour`, etc.). Les 29 restantes n'ont pas de `raise exception`, mais l'inspection montre que c'est, dans chaque cas vérifié, soit :
  - une fonction « à propos de moi » (`is_admin`, `my_role`, `my_station`, `current_org_id`, `agent_can`, `my_permissions`, `my_accessible_stations`, `mes_permissions_plateforme`, `organisation_accessible`, `has_permission`, `has_station_access`, `is_agent`, `is_platform_admin`, `mois_verrouille`, `jours_correction_gerant`) — safe par construction, elle ne renvoie jamais que des informations sur l'appelant lui-même ;
  - une fonction trigger (`audit_trigger`, `log_activite_backoffice`, `log_product_price_history`, `log_settings_price_history`, `notify_missing`, `set_organisation_id`, `handle_new_user`, `apply_price_request`) — non appelable directement avec un effet utile via `rpc()`, l'autorisation réelle vient de la policy RLS de la table qui déclenche le trigger ;
  - une vérification exprimée en clause `WHERE`/`CASE` plutôt qu'en `raise exception`, mais **vérifiée fonctionnellement correcte** : `assistance_role()` (renvoie `NULL` si l'appelant n'a ni la permission plateforme ni le lien avec la demande), `assistance_marquer_lu()` (ne fait rien si `assistance_role()` renvoie `NULL`), `bo_commerciaux()` (renvoie un ensemble vide si l'appelant n'a pas `agent_can('clients')`) — ces trois-là **fonctionnent correctement mais de façon moins visible/cohérente** que le pattern `raise exception` des autres `bo_*` : un appelant non autorisé reçoit un résultat vide plutôt qu'une erreur explicite. **Signalé comme point de cohérence, pas de sécurité.**
  - **`profil_tenant_par_email(p_email)` — seule fonction sans aucune vérification interne ET prise au sérieux** : vérifié qu'elle n'est **PAS accessible aux rôles `authenticated`/`anon`/`PUBLIC`** (`GRANT EXECUTE` limité à `postgres` et `service_role` uniquement). Son unique appelant dans le code est l'Edge Function `admin-create-agent`, server-side, avec la clé `service_role`. **Aucun utilisateur connecté ne peut l'appeler depuis le navigateur.** Confirmé sûr.

**Conclusion de ce point** : contrairement à ce que le plan laissait craindre, **aucune fonction `SECURITY DEFINER` n'a de faille d'autorisation active aujourd'hui.** Gravité réévaluée à **Basse** (un seul point de cohérence stylistique à corriger si on veut, `bo_commerciaux`). **Effort : S.** **Lot 2**, mais sans urgence réelle.

### 2.4 Couverture RESTRICTIVE `tenant_isolation`

**Dette réelle trouvée, non listée dans le brouillon initial.** Inventaire automatique (comme demandé) : 3 tables portent `organisation_id` mais n'ont **pas** de policy nommée `tenant_isolation` : `assistance_demandes`, `assistance_messages`, `factures`.

Vérification de leurs policies réelles : dans les trois cas, l'isolation par organisation est bien appliquée **aujourd'hui**, mais elle est **intégrée à l'intérieur de chaque policy PERMISSIVE** (`... OR (organisation_id = my_organisation_id() AND ...)`) plutôt qu'imposée par une policy RESTRICTIVE séparée comme c'est le pattern systématique ailleurs dans le projet. Concrètement : `factures` et `assistance_demandes`/`assistance_messages` ne sont **pas** exploitables aujourd'hui pour une fuite inter-organisation (vérifié), mais elles n'ont pas le filet de sécurité structurel qui empêcherait une future policy ajoutée par erreur (sans la clause organisation_id) d'en créer une — ce que la policy RESTRICTIVE garantirait automatiquement partout ailleurs.

**Gravité : Moyenne** (pas une faille actuelle, mais une incohérence d'architecture de sécurité qui retire un filet de sécurité sur 3 tables sensibles — facturation et support client). **Effort : S-M** (ajouter la policy RESTRICTIVE `tenant_isolation` sur les 3 tables, avec tests de non-régression RLS avant/après — règle 5 du plan). **Lot 2**, à ajouter explicitement (absent du brouillon initial).

## 3. Lot 3 — Carburant multi-types (fin du chantier)

**Confirmé conforme à la description du plan.** Le commentaire de `supabase/migration_v183_carburant_saisie_extra.sql` dit explicitement : *« MÊME marge au litre que le reste du carburant (...), pas encore de marge dédiée par type »* — c'est une simplification documentée et délibérée, pas un oubli découvert par l'audit. Les trois sous-points du Lot 3 (marge dédiée par type, relevés compteur liés à `station_machines`, cuve/commandes fournisseur pour tout type) restent, tels que décrits dans le plan, non commencés.

**Gravité : Basse** (fonctionnel aujourd'hui pour Essence/Gasoil, limitation connue et assumée pour les types additionnels — aucun client n'utilise encore un type au-delà d'Essence/Gasoil en production). **Effort : L** (les trois sous-points ensemble). **Lot 3, inchangé.**

## 4. Lot 4 — Industrialisation des migrations et des environnements

**Les trois sous-points sont confirmés comme un terrain vierge :**
- Aucun outil de comparaison de schéma staging/production.
- Aucune table `schema_migrations` ou équivalent — à ce jour, savoir ce qui est réellement appliqué en production dépend de la mémoire/des notes, pas d'un registre interrogeable.
- `STAGING.md` (19 lignes au total) ne documente **aucune** procédure de sauvegarde/restauration ; rien ne permet de savoir si la sauvegarde point-in-time Supabase est activée côté production sans se connecter au dashboard.

**Gravité : Haute** (l'absence de registre de migrations est le risque le plus concret à ce stade du projet : plus de 180 fichiers de migration existent, et rien ne garantit formellement que l'état réel de la production correspond à ce que les fichiers locaux laissent croire). **Effort : M.** **Lot 4, inchangé, mais à prioriser tôt** — ce n'est pas qu'un confort d'outillage, c'est ce qui permettrait de vérifier objectivement l'état réel de la base avant chaque nouveau lot des DEUX plans en cours (dette technique et multi-pays/partenaire), qui touchent tous les deux des migrations et des `bo_*`.

## 5. Lot 5 — Typage progressif

Aucune configuration `checkJs`/JSDoc, aucun type généré depuis Supabase, aucun fichier `.ts`/`.tsx` dans `src/` (confirmé — projet 100 % `.jsx`/`.js`). Conforme à la description du plan, rien à ajouter. **Gravité : Basse** (confort de développement, pas un risque actif). **Effort : L** (progressif par nature). **Lot 5, inchangé — à ne traiter qu'après les Lots 1 et 2.**

## 6. Lot 6 — Mise aux normes « produit vendable »

| Sous-point | État réel | Gravité | Effort |
|---|---|---|---|
| Observabilité (Sentry ou équivalent) | **Confirmé absent** — aucune dépendance de ce type dans `package.json`, aucune capture d'erreur centralisée trouvée. | Haute | M |
| Registre des traitements de données personnelles | **Confirmé nécessaire et sous-estimé en volume** : seuls les champs RH de `src/pages/Stations.jsx` représentent déjà 16 occurrences de champs personnels (`salaire_mensuel`, `cnss_declare`, `visite_medicale_le`, etc.) — sans compter les photos, les journaux de connexion (`connexions_plateforme`) et les profils eux-mêmes. `docs/REGISTRE_TRAITEMENTS.md` n'existe pas. | Haute | M |
| Résiliation client (export/suppression) | **Confirmé absent** — aucune fonction ou procédure d'export complet / suppression contrôlée d'une organisation trouvée dans le code ou les migrations. | Moyenne | M |
| En-têtes de sécurité HTTP (CSP, HSTS, X-Frame-Options) | **Confirmé absent** — `vercel.json` de `pumpit-app` (et de `pumpit-vitrine`, vérifié aussi) ne contient qu'une règle de rewrite SPA, aucun en-tête. | Moyenne | S |
| Limitation des tentatives de connexion | **Non vérifiable depuis ce dépôt** (paramètre du dashboard Supabase Auth, pas du code) — à vérifier manuellement, conformément à la mise en garde déjà présente dans le plan (ne pas dupliquer ce que Supabase fournit déjà). | — | — |
| URLs signées du bucket bordereaux | **Non auditée dans cette session** (nécessite d'inspecter la configuration Storage, hors du périmètre lecture-code de cette Phase 0) — à faire en Lot 6. | À déterminer | S |
| Internationalisation préparatoire | **Confirmé non fait** — aucun fichier de traductions, tous les textes sont en dur en français dans le JSX. Cohérent avec l'état actuel (un seul marché linguistique). | Basse | M |
| Accessibilité / performance mobile | **Non auditée dans cette session** (nécessite Lighthouse en conditions réelles, hors du périmètre lecture-code). | À déterminer | M |

**Lot 6, confirmé dans son ensemble, rien à retirer.**

## 7. Dette supplémentaire découverte (non listée dans le plan initial)

1. **Couverture `tenant_isolation`** (§2.4 ci-dessus) — la seule vraie découverte de sécurité de cet audit, à ajouter explicitement au Lot 2.
2. **Absence de tout registre de migrations appliquées** (déjà dans le Lot 4 du plan, mais son urgence réelle est plus haute que sa position dans la liste ne le suggère — voir §4).
3. **`bo_commerciaux()` renvoie un ensemble vide plutôt qu'une exception** pour un appelant non autorisé, par incohérence avec les 7 autres fonctions `bo_*` — cosmétique, pas un risque, mais facile à corriger en même temps que le Lot 1/2.
4. **Fichier `supabase/migration_v141_nettoyage_doublons_saisie.sql` non suivi par git** (`git status` le montre en `??` depuis plusieurs sessions) — à committer ou supprimer explicitement ; son statut d'application en production est inconnu de ce fait, ce qui est exactement le genre de situation que le registre de migrations du Lot 4 est censé rendre impossible.
5. **Dossier `.archify/`** créé par l'outil de diagrammes installé cette session — actuellement non suivi par git (`??`) ; sans rapport avec la dette technique métier, mais à nettoyer ou ajouter à `.gitignore` pour ne pas polluer les futurs `git status`.

## 8. Contradictions documentaires

Les trois écarts initialement signalés ont déjà été vérifiés et traités en préparant `PLAN_DETTE_TECHNIQUE.md` lui-même (voir son §8) : deux étaient de vraies fautes de frappe/numérotation, déjà corrigées ; le troisième (l'offre Essentiel incluant déjà `alertes_completes` en base, contrairement à l'argumentaire commercial de `PLAN_COMMERCIAL.md`) **reste une décision commerciale ouverte, non technique** — cette Phase 0 ne tranche pas à la place de l'utilisateur, conformément à la règle 8 du plan.

Aucune nouvelle contradiction documentaire n'a été trouvée pendant cette Phase 0 au-delà de celle déjà connue.

## 9. Synthèse et recommandation de priorisation

| Lot | Gravité dominante | Effort | Commentaire |
|---|---|---|---|
| 1 — CI et tests | Haute | M | Confirmé priorité absolue, terrain vierge, aucune surprise. |
| 2 — Exactitude des données | Moyenne (révisée à la baisse sur les fonctions `SECURITY DEFINER`, à la hausse sur `tenant_isolation`) | S-M | Plus rapide que prévu dans l'ensemble — le point `SECURITY DEFINER` s'avère déjà sain, le point `tenant_isolation` (nouveau) compense. |
| 3 — Carburant multi-types | Basse | L | Pas urgent, aucun client concerné aujourd'hui. |
| 4 — Migrations/environnements | Haute (révisée à la hausse) | M | À avancer plus tôt que sa position dans la liste — utile aux deux plans en cours. |
| 5 — Typage | Basse | L | À faire en dernier, progressif par nature. |
| 6 — Produit vendable | Haute sur observabilité/RGPD, Moyenne sur le reste | M | Nécessaire avant tout client externe réel, mais peut suivre le Lot 1. |

**Aucun point Critique isolé trouvé** — le point le plus proche (tests de non-régression des calculs financiers absents, Lot 1) est une absence de filet de sécurité, pas un bug actif constaté.

Cette Phase 0 s'arrête ici. En attente de la validation du plan par l'utilisateur avant de démarrer le Lot 1.
