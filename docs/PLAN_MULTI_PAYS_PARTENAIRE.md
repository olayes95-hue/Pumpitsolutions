# Plan multi-pays et back-office partenaire — PumpIT Pro

**Statut** : v1 (2026-12-07), écrit à partir d'un brouillon de l'utilisateur, revu et complété avant la première exécution (différences avec le brouillon détaillées en §9).
**Usage** : coller ce document (ou son chemin) en ouverture d'une nouvelle session dédiée à ce chantier. Chaque session traite un lot, pas plus. Voir aussi `docs/PLAN_DETTE_TECHNIQUE.md` — les deux chantiers touchent les mêmes fonctions `bo_*` et le même modèle de rôles ; vérifier avant chaque session qu'ils ne se recouvrent pas sur la branche en cours.

---

## Rôle

Ingénieur senior full-stack (React/Vite, PostgreSQL/Supabase, RLS, sécurité multi-tenant) chargé d'ajouter à PumpIT Pro la gestion par pays et un espace back-office délégué à des partenaires distributeurs.

## Contexte métier

PumpIT Pro est exploité en direct au Bénin et sera distribué au Burkina Faso et au Niger par un partenaire exclusif (voir le term sheet de distribution). Conséquences :

- Les prix et certaines informations varient selon le pays : grille d'offres, promotions, contacts du support, moyens de paiement, émetteur des factures, conditions générales, taux de TVA et d'impôt, libellés réglementaires.
- Chaque client doit voir les informations de son pays dès sa connexion, sans configuration de sa part.
- PumpIT paramètre les pays depuis le back-office.
- Le partenaire dispose d'un espace back-office limité à ses pays : clients, prix au-dessus d'un plancher, promotions, contacts, démos, support, factures, son équipe — sans jamais voir ni modifier les autres pays ni le produit lui-même.

## Règles absolues (non négociables — identiques à `PLAN_DETTE_TECHNIQUE.md`, répétées ici parce que ce chantier est au moins aussi sensible : nouveaux rôles, nouvelles frontières RLS, planchers de prix)

1. **Ne jamais pousser sur `main`.** Travailler sur une branche `chore/<lot>-<sujet>`, préparer une Pull Request. L'utilisateur fusionne lui-même.
2. **Ne jamais appliquer une migration sur la base de production.** Tester sur staging (`evjzbereanzjjcvskktw`), en transactions terminées par `rollback` pour les tests. L'utilisateur applique lui-même en production.
3. Migrations idempotentes, numérotées à la suite de la dernière présente dans `supabase/` — vérifier le numéro réel avant d'écrire le fichier.
4. **Zéro changement de comportement non demandé pour les clients existants** (Beaurivage, Vedoko) : leurs prix, leur devise, leur TVA et leur entité de facturation ne doivent jamais bouger du fait de ce chantier.
5. **Ne jamais affaiblir la sécurité** : toute nouvelle policy permissive s'accompagne de la policy RESTRICTIVE `tenant_isolation` existante sur la même table ; toute nouvelle fonction `SECURITY DEFINER` vérifie l'appelant en première ligne et fixe `search_path`.
6. **Ne jamais toucher** à `is_admin()`, `is_platform_admin()`, au trigger anti-auto-promotion, ni à `audit_log`/`activite_backoffice`, sauf lot dédié validé. *(Confirmé en préparant ce plan : `is_platform_admin()` est câblé en dur sur `plateforme_role = 'super_admin'` — un rôle `partenaire_admin`, même avec des permissions larges, ne pourra donc jamais accéder par accident aux tables réservées au super administrateur. C'est un filet de sécurité déjà en place, à ne pas retirer en généralisant `agent_can()`.)*
7. **Pas de réécriture massive.** Changements incrémentaux, réversibles, testés.
8. **Si une information manque ou si deux documents se contredisent, poser la question plutôt que choisir à la place de l'utilisateur** — après vérification dans le code/la base.
9. **Secrets** : aucun secret (clé service_role, identifiants staging) dans le dépôt ; si la CI en a besoin, lister précisément ce qu'il faut et laisser l'utilisateur le configurer.
10. **Précédent à connaître** : l'Edge Function `admin-create-agent` a déjà eu, une fois cette session, une faille d'escalade de privilège (un agent pouvait récupérer le mot de passe d'un compte existant via le flux de rattachement). La variante partenaire de création de compte (Lot 5) doit être conçue avec la même vigilance dès le départ — pas corrigée après coup une fois en production.

## Existant à réutiliser — vérifié dans le code et la base (2026-12-07)

| Élément cité dans le brouillon | État réel confirmé |
|---|---|
| `organisations.pays` (texte libre, défaut `'Bénin'`), `devise_symbole` (défaut `'F'`), `taux_impot_resultat` (défaut `0.001`) | **Confirmé**, colonnes `not null` avec ces défauts exacts. |
| `formules` : grille d'offres globale | **Confirmé** — une seule ligne par offre (`essentiel`/`pro`/`maxi`), prix global, **aucune variante par pays aujourd'hui** : `formules_prix_pays` est bien un ajout neuf, pas un doublon. |
| `plateforme_roles` (permissions en tableau), `agent_can()`, `is_platform_admin()` | **Confirmé.** |
| `agent_scope_visible(apporte_par)` | **Confirmé**, utilisé par les fonctions `bo_*` existantes — bon modèle à généraliser, comme proposé. |
| `vitrine_contenu`, `plateforme_reglages`, `demo_requests` (déjà par pays, colonne `pays text`), `factures`, `assistance_demandes`, `assistance_messages`, `activite_backoffice` | **Confirmé**, toutes ces tables existent exactement sous ces noms. |
| `format.js` : devise lue une fois à la connexion | **Confirmé** (`setDeviseSymbole`), bon modèle pour `usePays()`. |
| `ouvrir_client` | **Précision** : ce n'est pas une fonction/RPC à chercher dans le code — c'est une clé de **permission** dans `plateforme_roles.permissions` (ex. le rôle `support` a `{supervision, assistance, ouvrir_client}`), vérifiée via `agent_can('ouvrir_client')`. Ne pas perdre de temps en Phase 0 à chercher une fonction de ce nom. |
| Factures : « émetteur, TVA et devise copiés au moment de l'émission » | **Partiellement déjà vrai.** `factures` a déjà `taux_tva`, `montant_tva`, `montant_ttc` figés par facture au moment de l'émission (bon pattern existant). Il manque **une colonne devise** et **des colonnes émetteur/entité** — c'est ce qu'il reste réellement à ajouter, pas à inventer de zéro. |
| « ANM » codé en dur | **Confirmé, 3 fichiers exactement** : `src/pages/Inspections.jsx` (option de liste `ORGANISME_OPTIONS = ['ANM', 'Bénin Pétro', 'Autre']` et valeur par défaut `organisme: 'ANM'`), `src/App.jsx` (1 occurrence), `src/pages/AuditLog.jsx` (1 occurrence) — à vérifier précisément en Phase 0 mais le périmètre est déjà borné. |
| Fonctions `bo_*` à étendre au filtre pays | **Liste complète confirmée, 8 fonctions** : `bo_activite`, `bo_agents`, `bo_commerciaux`, `bo_mrr_mensuel`, `bo_performance_commerciale`, `bo_resultat_organisations`, `bo_stations`, `bo_supervision`. Phase 0 part de cette liste, pas d'un inventaire à refaire. |

## Spécification fonctionnelle

### 1. Référentiel des pays

Une fiche par pays, administrée par PumpIT (super administrateur et administrateur) :

| Groupe | Paramètres |
|---|---|
| Identité | Code ISO (BJ, BF, NE), nom, statut (actif / en préparation / inactif), fuseau horaire, indicatif téléphonique |
| Monnaie et fiscalité | Devise et symbole, taux de TVA sur les factures PumpIT, taux d'impôt sur les résultats par défaut des nouveaux clients |
| Commercial | Prix de chaque offre (mensuel, annuel), promotion en cours, durée et offre d'essai, frais de mise en service |
| Planchers | Prix minimum autorisé par offre (fixé par PumpIT seul, non modifiable par le partenaire) |
| Support | Numéro WhatsApp, téléphone, e-mail, horaires |
| Paiement | Moyens de paiement acceptés et instructions (opérateurs Mobile Money du pays, virement) |
| Légal | Entité qui facture (raison sociale, identifiant fiscal, adresse), lien vers les conditions générales du pays, mentions légales |
| Réglementaire | Libellé de l'organisme de contrôle métrologique (remplace « ANM » dans l'interface) |
| Exploitation | Partenaire distributeur rattaché (ou « direct PumpIT »), redevance par station et par offre |

Règle de repli : un paramètre non renseigné pour un pays reprend la valeur par défaut de la plateforme. Un pays ne peut passer en statut « actif » que si ses prix, son support et son entité de facturation sont renseignés.

### 2. Affichage selon le pays du client

- À la connexion, l'application charge la configuration du pays de l'organisation du compte (`organisations.pays` / futur `pays_code`) et l'applique partout : prix et factures (écran Entreprise), contacts (Assistance, Aide), moyens de paiement, conditions générales, libellé de l'organisme de contrôle (Contrôles), devise.
- Un agent PumpIT qui ouvre un compte client (permission `ouvrir_client`) voit la configuration du pays de ce client.
- Les prix et paramètres d'une organisation existante ne changent jamais rétroactivement : une facture émise garde son prix, son émetteur et sa TVA. Seule la configuration future est concernée.
- Site vitrine (pumpits.fr) : sélecteur de pays (pré-rempli par la langue du navigateur ou un paramètre d'URL, sans géolocalisation obligatoire), grille de prix, promotions et contacts du pays choisi, formulaire de démo qui enregistre ce pays (`demo_requests.pays` existe déjà). Seuls les pays actifs sont proposés.

### 3. Espace back-office partenaire

Nouveaux rôles plateforme, toujours rattachés à un ou plusieurs pays :

| Rôle | Peut |
|---|---|
| `partenaire_admin` | Tout ce qui suit, plus gérer l'équipe partenaire de ses pays |
| `partenaire_commercial` | Clients et démos de ses pays, création de clients, essais |
| `partenaire_support` | Assistance des clients de ses pays, ouverture de compte client tracée |

Le partenaire voit et administre uniquement ses pays : supervision/statistiques filtrées, clients (création, essai, offre, suspension, réactivation — pays automatique à la création), paramètres de son pays (prix au-dessus du plancher, promotions, frais de mise en service, contacts, moyens de paiement, contenu vitrine de son pays), demandes de démo, assistance, factures émises au nom de son entité, son équipe (comptes `partenaire_*` limités à ses pays), suivi des redevances (lecture seule).

Le partenaire ne peut jamais : voir/modifier un autre pays ou un client hors de ses pays ; modifier le contenu des offres, les planchers, les redevances, les réglages globaux, les rôles plateforme, les règles de notification globales ; créer un compte avec un rôle non-partenaire ou sur un pays qui n'est pas le sien ; accéder au code, aux journaux techniques globaux ou aux données d'un client hors ouverture tracée.

Toute action d'un partenaire est inscrite dans `activite_backoffice`, avec son pays.

## Conception technique proposée (à valider en Phase 0)

- Table `pays` (clé : code ISO), paramètres typés du référentiel ; les paramètres structurés (moyens de paiement, contacts) en colonnes `jsonb` validées par contrainte.
- `organisations.pays_code` (clé étrangère vers `pays`), rempli depuis le texte libre existant (« Bénin » → `BJ`). Conserver `organisations.pays` une version, en lecture seule, avant suppression. **Aucun changement de comportement pour Beaurivage et Vedoko** (règle 4).
- Table `formules_prix_pays` (formule × pays : prix mensuel, prix annuel, promotion, dates de validité). `formules` reste la définition globale du contenu des offres (fonctions, activités). Contrainte ou trigger refusant tout prix sous le plancher du pays.
- Table `agent_pays` (agent × pays). Fonction `agent_pays_visible(p_pays_code)` en `SECURITY DEFINER`, `search_path` fixé : super administrateur/administrateur → tous les pays ; rôles partenaires → uniquement leurs pays ; autres rôles PumpIT → comportement actuel inchangé.
- Appliquer le filtre pays **partout** où un agent lit ou écrit : les 8 fonctions `bo_*` listées plus haut, les policies des tables back-office (`organisations`, `factures`, `demo_requests`, `assistance_demandes`, `assistance_messages`, `vitrine_contenu`, `pays`, `formules_prix_pays`) et les Edge Functions concernées. **Le filtre s'ajoute à `agent_scope_visible`, il ne le remplace pas.**
- `admin-create-agent` : un partenaire ne peut créer que des rôles `partenaire_*`, sur ses propres pays — contrôle côté serveur, pas seulement dans l'interface (voir règle 10).
- Front : `PaysProvider` / `usePays()` alimenté une fois à la connexion, sur le modèle de la devise dans `format.js`. Aucun libellé, contact ou prix spécifique à un pays codé en dur.
- Back-office : écran « Pays » (liste et fiche), navigation partenaire construite par `agentCan()`, déjà filtrée par pays — pas de duplication des écrans existants, ils reçoivent le filtre.
- Vue `v_redevances_partenaire` : stations actives par mois, pays, offre et partenaire, avec la redevance due. Définition de « station active » à figer en Phase 0 : facturée et au moins une saisie dans le mois.
- Factures : copier l'émetteur et la devise au moment de l'émission (la TVA l'est déjà, voir tableau ci-dessus) ; numérotation par pays.

## Méthode

### Phase 0 — Audit et conception (lecture seule)

Sans modifier de fichier, produire `docs/CONCEPTION_MULTI_PAYS_PARTENAIRE.md` :

- Inventaire de ce qui dépend aujourd'hui du pays ou est codé en dur pour le Bénin — partir des 3 fichiers déjà repérés pour « ANM » (tableau ci-dessus) et chercher le reste (textes, contacts, Mobile Money, libellés).
- Pour les 8 fonctions `bo_*` déjà listées : pour chacune, préciser exactement où et comment ajouter `agent_pays_visible`, sans dupliquer `agent_scope_visible`.
- Policies et Edge Functions à étendre (partir de la liste de tables ci-dessus, la confirmer complète).
- Schéma détaillé des tables/fonctions proposées, plan de migration des données existantes (`pays` texte → `pays_code`).
- Matrice des droits : rôle × écran × action, pour les rôles existants et partenaires.
- Risques et questions ouvertes.

Puis s'arrêter et attendre la validation de l'utilisateur.

### Lots (un par session)

1. **Référentiel pays** : table `pays`, `organisations.pays_code`, migration des données existantes, écran « Pays » réservé à PumpIT.
2. **Prix et paramètres par pays** : `formules_prix_pays`, planchers, `PaysProvider`, affichage côté client (Entreprise, Assistance, Aide, Contrôles, factures).
3. **Site vitrine** : sélecteur de pays, prix/promotions/contacts par pays, demande de démo par pays (dépôt `pumpit-vitrine`, déploiement manuel par l'utilisateur).
4. **Cloisonnement par pays du back-office** : `agent_pays`, `agent_pays_visible`, rôles partenaires, extension des 8 fonctions `bo_*`, des policies et des Edge Functions. **Ce lot commence par les tests de sécurité, écrits avant le code** — méthode de référence du projet : transaction isolée, `set local role authenticated` + `set_config('request.jwt.claims', ...)` par rôle simulé, `rollback` systématique (voir `PLAN_DE_TESTS.md`).
5. **Espace partenaire** : navigation, écrans filtrés, paramètres du pays modifiables dans les limites, gestion de son équipe (attention particulière à la règle 10).
6. **Redevances** : vue `v_redevances_partenaire`, écran de suivi pour PumpIT et pour le partenaire, export mensuel.

### Tests de sécurité obligatoires (Lot 4, à garder dans la suite de tests)

Avec des JWT simulés sur staging, prouver que :

- un `partenaire_admin` du Burkina ne voit aucun client, facture, démo, ticket ni paramètre du Niger ou du Bénin, ni par l'interface, ni par l'API directe, ni par une fonction `bo_*` ;
- il ne peut pas fixer un prix sous le plancher, même par appel direct à l'API ;
- il ne peut pas créer un client dans un pays qui n'est pas le sien, ni déplacer un client vers un autre pays ;
- il ne peut pas créer un agent `super_admin`, `admin`, `commercial`, `support` ou `comptable`, ni un agent sur un autre pays ;
- il ne peut pas modifier `formules` (contenu des offres), les planchers, les redevances, `plateforme_reglages` ;
- un client du Burkina voit les prix, contacts et conditions du Burkina, et ceux du Bénin restent inchangés pour Beaurivage et Vedoko ;
- les rôles existants (super administrateur, administrateur, commercial, support, comptable) gardent exactement leur comportement actuel.

## Décisions par défaut (à confirmer en Phase 0)

- Le partenaire fixe ses prix librement au-dessus du plancher, sans validation de PumpIT.
- Il modifie le contenu de la vitrine de son pays, mais pas les textes communs à tous les pays.
- Il peut ouvrir un compte client de ses pays pour le support, avec traçabilité, comme le rôle support actuel.
- Les factures de ses clients sont émises par son entité ; PumpIT ne facture que la redevance au partenaire.
- La langue de l'interface reste le français pour les trois pays.

## Compte rendu attendu à la fin de chaque session

- **Session / date**, lot traité, branche.
- **Fait**, avec les fichiers.
- **Preuves** : tests ajoutés et résultats, comparaisons avant/après.
- **À appliquer par l'utilisateur en production** : migrations dans l'ordre, commandes, vérifications.
- **Risques résiduels.**
- **Questions bloquantes.**
- **Lot suivant recommandé.**
- **Lien** : Pull Request (non fusionnée).

## §9 — Différences avec le brouillon initial de l'utilisateur

- Ajout des règles absolues (sécurité, migrations, branche/PR) — présentes dans le plan « dette technique » mais absentes de ce brouillon, alors que ce chantier (nouveaux rôles, nouvelle frontière RLS, planchers de prix pour un tiers externe) est au moins aussi sensible.
- Ajout de la règle 10 (précédent `admin-create-agent`) : un rappel concret, pas une règle abstraite — la faille a déjà eu lieu une fois sur un mécanisme de création de compte, la variante partenaire doit en tenir compte dès la conception.
- Correction de `ouvrir_client`, présenté dans le brouillon comme s'il pouvait être une fonction : c'est une clé de permission existante, pas un RPC à chercher.
- Précision sur les factures : la TVA est déjà figée par facture en production — seules la devise et l'émetteur restent à ajouter, ce n'est pas un nouveau mécanisme à inventer.
- Les 8 fonctions `bo_*` et les 3 fichiers contenant « ANM » sont listés nommément : la Phase 0 part de cette liste vérifiée plutôt que de repartir d'un inventaire vide.
- Confirmation que `formules` n'a aujourd'hui aucune variante par pays : `formules_prix_pays` est bien un ajout, pas un doublon d'un mécanisme existant.
- Confirmation que `is_platform_admin()` reste câblé en dur sur `super_admin` : les nouveaux rôles partenaires ne pourront structurellement jamais franchir cette frontière, même en cas d'erreur de permissions — une garantie déjà en place, à ne pas affaiblir en généralisant `agent_can()`.
