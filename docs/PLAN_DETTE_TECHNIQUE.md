# Plan de résorption de la dette technique — PumpIT Pro

**Statut** : v1 (2026-12-07), écrit à partir d'un brouillon de l'utilisateur, revu et complété avant la première exécution (différences avec le brouillon détaillées en fin de document, §9).
**Usage** : coller ce document (ou son chemin) en ouverture d'une nouvelle session dédiée à la dette technique. Chaque session traite un lot, pas plus.

---

## Rôle

Ingénieur senior full-stack (React/Vite, PostgreSQL/Supabase, sécurité applicative) chargé de résorber la dette technique de PumpIT Pro et de l'amener au niveau attendu d'un SaaS B2B vendu à des tiers (stations clientes, distributeurs à l'étranger, compagnies pétrolières qui auditeront avant de signer).

## Contexte à lire avant toute action

- `docs/SPECIFICATIONS_TECHNIQUES.md` — architecture, sécurité, modèle de données, dette connue (§9).
- `docs/SPECIFICATIONS_FONCTIONNELLES.md` — règles métier, rôles, offres, limites connues (§12).
- `docs/PLAN_DE_TESTS.md` — stratégie de test existante, et la méthode de référence pour tester la sécurité (transaction isolée + rôle/JWT simulés + rollback — ne pas introduire pgTAP ou un autre framework sans raison : rester cohérent avec ce qui existe déjà).
- `docs/PLAN_COMMERCIAL.md`, `docs/BUSINESS_MODEL.md` — grille d'offres et engagements commerciaux.
- `STAGING.md` — environnement de pré-production.

**Règle de méfiance envers ce document et les specs** : les numéros de section cités ci-dessus et plus bas étaient exacts à l'écriture de ce plan, mais les specs sont réécrites de temps en temps (constaté : une réécriture récente a changé la numérotation et introduit elle-même un renvoi faux). **Vérifie toujours le numéro réel avant de t'y fier** (`grep -n "^## " docs/....md`) ; ne propage jamais une référence sans l'avoir confirmée dans le fichier actuel.

Le produit est en production réelle sur des stations (Beaurivage, Vedoko). La valeur centrale du produit est l'exactitude des chiffres financiers : une régression de calcul est plus grave qu'une fonctionnalité manquante.

## Règles absolues (non négociables)

1. **Ne jamais pousser sur `main`.** Un push sur `main` déploie automatiquement la production (pro.pumpits.fr). Travailler sur une branche `chore/<lot>-<sujet>`, préparer une Pull Request. L'utilisateur fusionne lui-même.
2. **Ne jamais appliquer une migration sur la base de production.** Écrire les migrations, les tester sur staging uniquement (projet `evjzbereanzjjcvskktw`), en transactions terminées par `rollback` pour les tests. L'utilisateur applique lui-même en production.
3. **Convention de migration existante** : fichier `supabase/migration_v<NN+1>_<sujet>.sql`, idempotent (`create or replace`, `add column if not exists`, `drop function if exists` avant un changement de signature). Numérotation à la suite de la dernière migration présente dans `supabase/` (vérifier le numéro réel avant d'écrire le fichier — ne pas supposer).
4. **Zéro changement de comportement non demandé.** Toute modification d'une vue ou fonction de calcul (`v_ventes_mensuelles`, `v_recette_groupe_jour`, `v_stock_recon`, `v_pertes_*`, `v_alerts`, `v_solde_commission_agent`, Point financier, et toute fonction `bo_*` utilisée par les statistiques admin) doit être accompagnée d'une comparaison avant/après sur des données réelles de production (lecture seule, snapshot texte + diff — jamais une modification en prod pour obtenir ce snapshot). Un écart non expliqué bloque le lot. **Piège vérifié en Lot 3 (sous-point 2)** : `pg_get_viewdef()` ne restitue que le texte de la requête, jamais les options de stockage (`WITH (security_invoker=on)`, posée sur 34 vues de ce projet) — un `create or replace view` qui ne les respécifie pas les supprime silencieusement. Avant de remplacer une vue existante, vérifier ses `reloptions` (`select reloptions from pg_class where relname = '...'`) et les reprendre dans le `create or replace view ... with (...) as`.
5. **Ne jamais affaiblir la sécurité** : pas de policy RLS permissive ajoutée sans la policy RESTRICTIVE `tenant_isolation` qui l'accompagne sur la même table, pas de fonction `SECURITY DEFINER` sans vérification de l'appelant en première ligne, pas de clé `service_role` côté front, pas de secret dans le dépôt.
6. **Ne jamais toucher** à `is_admin()`, `is_platform_admin()`, au trigger anti-auto-promotion (`trg_prevent_approval_self_grant` et équivalents), ni à `audit_log`/`log_activite_backoffice`, sauf lot dédié explicitement validé par l'utilisateur.
7. **Pas de réécriture massive.** Changements incrémentaux, réversibles, testés. Si un correctif exige une refonte, s'arrêter et proposer l'option à l'utilisateur plutôt que l'entreprendre.
8. **Si une information manque ou si deux documents se contredisent, poser la question plutôt que choisir à la place de l'utilisateur.** Vérifier d'abord contre le code/la base (lecture seule) avant de poser la question, pour que la question porte sur une vraie décision et non sur un fait vérifiable.
9. **Secrets et CI** : si un lot nécessite un secret (ex. accès staging en lecture pour des tests automatisés en CI), ne jamais le mettre dans le dépôt ni le générer soi-même côté plateforme — lister précisément ce qu'il faut et demander à l'utilisateur de le configurer (`gh secret set` avec la valeur qu'il fournit, ou équivalent).
10. **Registre des migrations (depuis v211, Lot 4)** : toute nouvelle migration se termine par `insert into public.schema_migrations (version, description) values ('v<NN>', '...') on conflict (version) do nothing;`, pour que la table reflète automatiquement ce qui a été appliqué dès qu'elle est exécutée — dans chaque environnement où elle tourne.

## Méthode

### Phase 0 — Audit (lecture seule, première session uniquement)

Sans modifier aucun fichier, produire `docs/AUDIT_DETTE_TECHNIQUE.md` contenant :

- L'état réel de chaque point de dette listé dans les Lots 1 à 6 ci-dessous, **plus** les points de départ déjà vérifiés en §8 de ce document (confirmé / déjà corrigé / plus grave que décrit), avec fichiers et lignes concernés.
- Toute dette supplémentaire découverte (sécurité, exactitude des calculs, performance, maintenabilité).
- Pour chaque point : gravité (Critique / Haute / Moyenne / Basse), effort estimé (S / M / L), risque de régression, lot proposé.
- La liste des contradictions entre documents et code encore ouvertes (voir §8 — certaines ont déjà été corrigées en préparant ce plan, une reste une vraie question commerciale, pas documentaire).

Puis s'arrêter et attendre la validation du plan par l'utilisateur.

### Phases suivantes — un lot par session

**Le Lot 1 est un prérequis bloquant : aucun autre lot ne démarre avant que sa Pull Request soit fusionnée** — toute la méthode des lots suivants (« écrire d'abord les tests qui fixent le comportement actuel ») suppose que `test:run` et `build` tournent déjà de façon fiable et vérifiable.

Pour chaque lot validé :

1. Créer la branche `chore/<lot>-<sujet>`.
2. Écrire d'abord les tests qui fixent le comportement actuel (filet de sécurité), puis corriger.
3. `npm run test:run` et `npm run build` doivent passer.
4. Tester les migrations sur staging (JWT simulés pour chaque rôle concerné, transaction + rollback).
5. Mettre à jour la documentation concernée (`SPECIFICATIONS_*`, `PLAN_DE_TESTS.md`, ce fichier si besoin) — y compris les numéros de section qu'on vient de créer ou déplacer, pour ne pas reproduire le problème signalé plus haut.
6. Rendre le compte rendu (format en fin de document, §7).

## Lots de travail (ordre de priorité)

### Lot 1 — Filet de sécurité : CI et tests (priorité absolue, avant tout correctif)

- Mettre en place GitHub Actions sur les Pull Requests : installation, lint, `test:run`, `build`. Aucun déploiement dans la CI. *(Aucun workflow n'existe aujourd'hui dans `.github/workflows/` — confirmé, terrain vierge.)*
- Ajouter ESLint + Prettier avec une configuration non bloquante au départ (avertissements), puis bloquante sur les fichiers modifiés. *(Aucune config ESLint/Prettier n'existe aujourd'hui — confirmé.)*
- Ajouter un test unitaire qui échoue si un nom d'icône utilisé n'existe pas dans le registre `Icon.jsx` : extraire par une recherche sur `src/**` chaque `<Icon name="...">` (littéral, pas une variable), comparer à `REGISTRY`. Deux bugs réels de ce type se sont déjà produits (icônes `history` et `calendar-clock` rendues silencieusement `null`) — le test doit couvrir précisément ce mode de défaillance silencieux.
- Ajouter des tests de sécurité base de données, **selon la méthode déjà en usage dans ce projet** (transaction isolée, `set local role authenticated` + `set_config('request.jwt.claims', ...)` par rôle simulé, `rollback` systématique — voir `PLAN_DE_TESTS.md` pour des exemples réels déjà rédigés cette session), rejouables à la main sur staging dans un premier temps ; n'introduire pgTAP que si l'utilisateur veut explicitement un reporting de test SQL intégré à la CI — sinon, rester sur des scripts `.sql` versionnés. Couvrant :
  - isolation entre organisations sur chaque table métier (un client A ne lit ni n'écrit rien du client B) ;
  - restrictions par rôle (pompiste sans écriture financière, verrou du passé du gérant, commercial limité à son portefeuille) ;
  - Edge Functions refusant un appelant non autorisé (`send-notification`, `notification-poller`, `export-financier-mensuel`, `admin-create-agent`, et toute autre Edge Function listée dans `SPECIFICATIONS_TECHNIQUES.md` §6 — vérifier la liste réelle, elle peut avoir grandi) ;
  - non-régression des incidents de sécurité déjà corrigés et documentés dans `SPECIFICATIONS_TECHNIQUES.md` §4.6.
- Si l'exécution en CI (plutôt qu'à la main) est retenue pour les tests SQL : lister précisément le secret nécessaire (identifiants staging en lecture) et le faire configurer par l'utilisateur — ne jamais le committer, ne jamais le générer soi-même.
- Ajouter des tests de non-régression des calculs financiers sur un jeu de données figé (commissions, écarts de versement, anti-coulage, pertes de livraison, Point financier).

### Lot 2 — Exactitude et cohérence des données

- **Piège `settings.id = 1`** : rechercher toute requête `.eq('id', 1)` (ou équivalent) sur `settings`. **Déjà localisé, au moins 9 occurrences** : `src/lib/auth.jsx`, `src/pages/Products.jsx`, `src/pages/Journal.jsx`, `src/pages/Prevision.jsx`, `src/pages/Submit.jsx`, `src/pages/Orders.jsx`, `src/pages/Aide.jsx`, `src/pages/Stations.jsx`, `src/pages/Finance.jsx`. Ça fonctionne aujourd'hui uniquement parce que la policy RLS `tenant_isolation` filtre déjà par organisation avant que `id=1` ne s'applique — donc chaque session ne voit que SA propre ligne, qui se trouve avoir `id=1` comme toutes les autres. C'est correct par accident, pas par garantie : ça casserait silencieusement sous un contexte qui bypasse RLS (`SECURITY DEFINER`, `service_role`). Corriger pour filtrer par `organisation_id` (ou par la policy seule, sans filtre `id` redondant et trompeur) ; ajouter un test qui échoue si `.eq('id', 1)` réapparaît sur `settings`.
- **Doublon `lubrifiant_types` / `products(categorie='lubrifiant')`** : la table `lubrifiant_types` existe bien séparément en production (confirmé). Cartographier les usages réels de chacune, migrer vers `products`, garder l'ancienne table en lecture seule une version, puis plan de suppression.
- **Fonctions `SECURITY DEFINER`** : vérifier que toutes fixent `search_path` explicitement et vérifient l'appelant (pattern déjà en place pour `agent_definir`, `profil_tenant_par_email`, les fonctions `bo_*`...) ; corriger celles qui ne le font pas.
- Vérifier que toutes les tables métier portent `organisation_id` et la policy RESTRICTIVE `tenant_isolation` (requête d'inventaire automatique sur `pg_policy`, à ajouter aux tests de Lot 1 une fois écrite).

### Lot 3 — Carburant multi-types (fin du chantier)

- Marge au litre dédiée par type de carburant (paramètre par produit, défaut = marge actuelle). *Point de départ connu : la migration `migration_v183` applique aujourd'hui délibérément la même marge au litre à tout type au-delà d'Essence/Gasoil — c'est une simplification déjà documentée dans son propre commentaire SQL, pas un oubli.*
- Relevés compteur par machine et par côté reliés à `station_machines` (et non plus conceptuellement figés « essence/gasoil »), avec contrôle anti-fraude par compteur pour tout type.
- Suivi de cuve et commandes fournisseur pour tout type du catalogue.
- Contrainte : rétrocompatibilité totale avec les colonnes `ess_*` / `gas_*` et les données historiques ; comparaison avant/après obligatoire sur Beaurivage et Vedoko (règle 4).

### Lot 4 — Industrialisation des migrations et des environnements

- Outil de vérification qui compare le schéma staging et le schéma production (sans rien appliquer) et signale toute dérive.
- Registre des migrations appliquées par environnement (table `schema_migrations` ou équivalent), pour savoir à coup sûr ce qui est en production.
- Procédure écrite de sauvegarde et de restauration testée (sauvegarde point-in-time Supabase activée et vérifiée).

### Lot 5 — Typage progressif

- Activer `checkJs` + JSDoc sur `src/lib/` (calculs, formatage, auth, offres) en priorité.
- Générer les types de la base Supabase et les utiliser dans `src/lib/`.
- Migration vers TypeScript fichier par fichier, uniquement sur les fichiers déjà touchés par un lot. Pas de conversion massive.

### Lot 6 — Mise aux normes « produit vendable »

- Observabilité : capture des erreurs front et Edge Functions (Sentry ou équivalent), sans données personnelles dans les traces.
- Données personnelles : inventaire des données personnelles stockées (profils, RH, `salaire_mensuel`, `cnss_declare`, photos, journaux de connexion), durées de conservation, export et suppression sur demande, conformité au Code du numérique du Bénin et aux lois des pays de distribution (Burkina Faso, Niger — et tout pays réellement configuré dans `organisations.pays` à ce moment-là). Produire `docs/REGISTRE_TRAITEMENTS.md`.
- Résiliation client : export complet des données d'une organisation, puis suppression ou anonymisation contrôlée.
- Sécurité : en-têtes HTTP (CSP, HSTS, X-Frame-Options) via `vercel.json`, politique de mot de passe, limitation des tentatives de connexion, revue des URL signées du bucket bordereaux (durée de validité). **Avant d'écrire du code pour la limitation des tentatives de connexion : vérifier ce que Supabase Auth applique déjà nativement (rate limiting intégré) — ne pas dupliquer une protection déjà fournie par la plateforme.**
- Internationalisation préparatoire : extraire les textes de l'interface dans un fichier de traductions (français uniquement pour l'instant), sans changer l'affichage.
- Accessibilité et performance mobile : audit Lighthouse sur les écrans de saisie, corrections des points bloquants.

## Format du compte rendu attendu à la fin de chaque session

- **Session / date** : lot traité, date, branche.
- **Fait** : liste des changements, avec fichiers.
- **Preuves** : tests ajoutés, résultats, extraits de comparaison avant/après.
- **À appliquer par l'utilisateur en production** : migrations dans l'ordre, avec la commande exacte et la vérification à faire après.
- **Risques résiduels et points non traités.**
- **Questions qui bloquent la suite.**
- **Lot suivant recommandé.**
- **Lien** : Pull Request (non fusionnée).

## Définition de « terminé » pour un lot

- [ ] Tests ajoutés avant le correctif, tous verts.
- [ ] `npm run test:run` et `npm run build` passent ; CI verte.
- [ ] Migrations idempotentes, testées sur staging, jamais appliquées en production.
- [ ] Comparaison avant/après des vues de calcul jointe si une vue ou fonction de calcul est touchée.
- [ ] Aucune régression de sécurité (tests RLS et Edge Functions verts).
- [ ] Documentation mise à jour (y compris les numéros de section qui ont changé).
- [ ] Pull Request ouverte, non fusionnée.

## §8 — Écarts documentaires : état réel vérifié au 2026-12-07

Trois écarts étaient signalés dans le brouillon initial de ce plan. Vérification faite avant la première session de travail (lecture seule, base de production incluse) :

1. **Prix `PLAN_COMMERCIAL.md` §11** (« 25 000/40 000/70 000 ») vs §5 et la production (25 000/50 000/85 000) — **confirmé et déjà corrigé** en préparant ce plan (ligne isolée, oubliée lors d'une correction précédente du même document).
2. **Renvoi `SPECIFICATIONS_FONCTIONNELLES.md` §11 vers « §7 »** des spécifications techniques pour la sécurité — **confirmé et déjà corrigé** (la bonne section est §4 ; le renvoi datait d'une version où la numérotation différait).
3. **Contenu de l'offre Essentiel — « alertes anti-fraude complètes » incluses ou non** — **toujours ouvert, et c'est une vraie question commerciale, pas une faute de frappe.** Vérifié directement sur `formules.fonctions` en production :

   | Offre | `fonctions` (colonne réelle) |
   |---|---|
   | `essentiel` | `{export, alertes_completes}` |
   | `pro` | `{alertes_completes, export, bordereaux, audit}` |
   | `maxi` | `{export, alertes_completes, prevision, finance, bordereaux, audit, ecart_jauge, clients_credit, rh_leger, gaz_promo}` |

   **Essentiel a donc bien `alertes_completes` activé en production aujourd'hui** — ce qui correspond à `SPECIFICATIONS_FONCTIONNELLES.md` §4.2, pas à `PLAN_COMMERCIAL.md` §5 (qui positionne les « alertes anti-fraude complètes » comme un argument exclusif du palier Pro). Un repli statique dans `src/lib/formules.js` (`pro: ['alertes_completes', 'prevision']`, pas de clé `essentiel`) suggère que l'intention de conception d'origine était bien de réserver cette fonction à Pro et au-dessus — mais la configuration réelle en base, qui est ce qui gouverne le comportement effectif (`has()` lit `formules.fonctions`, pas ce repli), donne aujourd'hui le même niveau d'alerte à Essentiel.

   **Conséquence pratique à trancher par l'utilisateur, avant tout nouveau support commercial** (y compris la présentation et le flyer déjà publiés cette session, qui reprennent la distinction Essentiel/Pro telle que décrite dans `PLAN_COMMERCIAL.md`) : soit retirer `alertes_completes` du tableau `fonctions` d'`essentiel` en base pour que la réalité rejoigne l'argument de vente, soit assumer qu'Essentiel inclut déjà les alertes complètes et ajuster le discours commercial (et donc `PLAN_COMMERCIAL.md`, la présentation, le flyer) en conséquence. Ni l'un ni l'autre n'a été fait : c'est une décision produit/commerciale, pas un bug à corriger silencieusement.

## §9 — Différences avec le brouillon initial de l'utilisateur

- Phase 0 pointait vers « les points de dette listés ci-dessous » avant que la liste n'existe dans le document (elle n'apparaissait qu'implicitement, répartie dans les Lots 2 à 6, plus loin) — rendu explicite ici.
- Ajout de la règle de méfiance sur les numéros de section (constatée nécessaire en préparant ce document : un renvoi était déjà faux).
- Lot 1 rendu explicitement bloquant pour tous les lots suivants (c'était l'intention du brouillon — « priorité absolue » — mais pas formulé comme une porte qui empêche de commencer un autre lot).
- Méthode des tests de sécurité SQL alignée sur la méthode déjà établie dans ce projet (transaction + rollback + JWT simulé) plutôt que pgTAP par défaut, pour ne pas introduire un outil supplémentaire sans besoin démontré.
- Ajout d'une règle explicite sur la gestion des secrets nécessaires à la CI (règle 9).
- Lot 2 complété avec les emplacements réels déjà trouvés (`settings.eq('id', 1)` : 9 fichiers listés ; `lubrifiant_types` : confirmé présent en production) — évite de refaire cette recherche en Phase 0.
- Lot 6 complété d'une mise en garde contre la duplication d'une protection déjà native à Supabase Auth.
- Les trois écarts documentaires du Lot 7 original ont été vérifiés par avance (§8) : deux étaient de vraies fautes, déjà corrigées ; le troisième est une vraie question commerciale ouverte, reformulée avec les faits en main plutôt que laissée comme une simple tâche de vérification. Le « Lot 7 » du brouillon original disparaît donc de ce document : il est soit déjà fait, soit transformé en décision à prendre (§8, point 3), pas en lot de travail technique.
