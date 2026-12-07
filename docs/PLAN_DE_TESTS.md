# Plan de tests — PumpIT Pro

Document de référence de la stratégie de test de l'application : tests **fonctionnels**
et tests de **sécurité**, couvrant l'état réel de l'application à ce jour (SaaS multi-
tenant, multi-pays, multi-pôles). Il complète `docs/SPECIFICATIONS_FONCTIONNELLES.md`
(ce que l'application fait) et `docs/SPECIFICATIONS_TECHNIQUES.md` (comment elle est
construite) : ce document décrit comment **vérifier** que les deux tiennent leurs
promesses.

**Portée du document** : stratégie, scénarios et checklists de test. Ce n'est **pas**
un rapport d'exécution ni une suite de tests automatisés nouvelle — la seule couche
réellement automatisée à ce jour est l'unitaire (§1). Les sections fonctionnelles et
sécurité (§2 à §5) sont des **scénarios de référence à exécuter manuellement** (par
l'équipe PumpIT ou un testeur externe) selon la méthode décrite en §4, et une base pour
une automatisation future si elle est décidée (voir §6, feuille de route).

Stack testée : React 18 + Vite + react-router-dom + Supabase JS (Postgres + Auth +
Edge Functions + Storage) + Recharts, UI en français, déployée sur Vercel avec deux
environnements Supabase strictement séparés (staging / production).

---

## 1. Tests unitaires automatisés (en place, Vitest)

| Élément | Valeur |
|---|---|
| Lanceur de tests | **Vitest** (`vitest.config.js`) |
| Environnement DOM | **jsdom** |
| Rendu composants | **@testing-library/react** + **@testing-library/jest-dom** |
| Setup global | `tests/setup.js` (import jest-dom, `cleanup()` après chaque test) |
| Emplacement | `tests/**/*.{test,spec}.{js,jsx}` (+ `src/**/__tests__/**`) |

```bash
npm run test        # mode watch (développement)
npm run test:run    # exécution unique headless (CI)
npm run coverage    # rapport de couverture (nécessite @vitest/coverage-v8)
```

### Fichiers en place (9, tous verts)

| Fichier | Couvre | Points notables |
|---|---|---|
| `tests/format.test.js` | `fcfa`, `num`, `today`, `numFR`, `frDate`, `ALERT_LABELS` | Cas limites : vide, `null`, `NaN`, formats FR (`"4.277.213,50"`), texte non numérique → `null`. |
| `tests/image.test.js` | `compressImage` | Branches non bloquantes : non-image, GIF, `null`, repli sur l'original si canvas indisponible. |
| `tests/NotifBanner.test.jsx` | Composant `NotifBanner` | Supabase et le contexte station **mockés** (`vi.mock`). |
| `tests/bankImport.test.js` | `parseCsv`, `detectColumns`, `parseMontant`, `parseDateFR`, `buildBankLines`, `categoriser` | Séparateur `;`/`,` auto-détecté, champs entre guillemets, montants FR (espace/point milliers), dates `JJ/MM/AAAA`. |
| `tests/orderReception.test.js` | `N`, `prixAchat`, `ecartWarning` | Seuil plancher de 50 L sur l'écart réception, `force=true` ignore l'écart, prix par défaut si réglages absents. |
| `tests/pumpStatus.test.js` | `pumpStatus` (`src/pages/Journal.jsx`) | Détection pompe "inactive" sur relevés identiques, ignore les jours sans saisie (relevé nul), fenêtre glissante des N dernières valeurs non nulles. |
| `tests/tones.test.js` | `ALERT_TONES`, `STOCK_MOVEMENT_TONES`, `ORDER_STATUS_TONES` | Exhaustivité : les 14 types d'alerte connus, les 6 statuts de commande — un type ajouté en base sans son ton casse le test (garde-fou volontaire). Corrigé au Lot 1 (CI) : le test référençait encore 15 types et une clé `VERSEMENT_MANQUANT` renommée `VERSEMENT_INCOMPLET` depuis le commit 386834b — dérive non détectée faute de CI, exactement ce que le Lot 1 corrige structurellement. |
| `tests/iconRegistry.test.js` | `REGISTRY` (`src/ds/pumpit/components/core/Icon.jsx`) | Ajouté au Lot 1. Compare chaque `<Icon name="...">` littéral trouvé dans `src/**/*.jsx` aux clés réellement exportées par `Icon.jsx` — détecte le mode de défaillance silencieux (`Icon()` renvoie `null` sans erreur) déjà responsable de deux régressions visuelles (icônes `history`, `calendar-clock`). |
| `tests/settingsNoIdFilter.test.js` | — | Ajouté au Lot 2. Empêche la réintroduction de `.eq('id', 1)` sur `settings` (la vraie clé primaire est `organisation_id` — voir §3.1) ; ne concerne pas `plateforme_reglages`/`vitrine_contenu`, vrais singletons `CHECK(id=1)`. |

Règle appliquée : **on ne simule jamais** le comportement d'une base réelle (RLS,
triggers, vues, fonctions SECURITY DEFINER) dans un test unitaire. Toute logique qui en
dépend est vérifiée par la méthode d'intégration décrite en §4, jamais par un mock qui
masquerait une vraie policy RLS cassée.

---

## 2. Tests fonctionnels — scénarios de référence

Organisés par module, dans l'ordre d'usage réel d'un gérant puis d'un directeur, suivi
du back-office PumpIT. Chaque scénario liste le **cas nominal** et les **cas limites /
erreurs** identifiés dans l'historique réel du projet (bugs déjà rencontrés et corrigés
— revérifier qu'ils ne reviennent pas est aussi important que le cas nominal).

Contrôle d'accès transverse à vérifier sur CHAQUE module : l'application ne porte plus
de rôles figés (admin/pompiste/vendeuse/gérant) câblés dans le routeur — chaque route
est gardée par une **permission** (`can('view_finance')`, `can('manage_orders')`…),
elle-même déterminée par la table `role_permissions` du rôle du profil connecté
(`src/App.jsx`, fonction `guard`). Un rôle personnalisé créé depuis Stations & équipe →
Rôles doit donner accès EXACTEMENT aux routes correspondant aux permissions cochées —
ni plus (fuite d'accès), ni moins (régression d'usage). Vérifier aussi que certaines
routes exigent en plus une **activité d'offre** (`has('finance')`, `has('prevision')`…)
— une permission accordée sans l'offre correspondante ne doit PAS débloquer l'écran.

### 2.1 Authentification et accès

- Connexion e-mail/mot de passe : cas nominal, mot de passe erroné (message FR, et
  l'échec doit être tracé dans `connexions_log`, voir §3.3), compte non approuvé.
- Mot de passe oublié (self-service) : lien reçu, redirige vers `/reinitialiser`
  (jamais une URL générique Supabase — régression déjà rencontrée, voir le commit
  "Fix : lien de mot de passe du nouvel agent renvoyait vers une URL générique").
- Règles de mot de passe (`src/lib/password.js`) : 8 caractères, majuscule, minuscule,
  chiffre — à l'inscription ET au changement ; rappel que c'est une barrière **client**,
  la vraie barrière doit aussi être réglée côté Supabase Auth (politique de mot de
  passe du projet).
- Retour sur l'onglet après mise en veille : la session ne doit PAS perdre la station
  sélectionnée ni redémarrer l'app au complet (régression réelle déjà corrigée deux
  fois : `TOKEN_REFRESHED`/`USER_UPDATED` ne doivent pas remettre l'app en état de
  chargement).

### 2.2 Saisie du jour (carburant, gaz, lubrifiant, dépenses, versements)

- Relevés compteur matin et 16h, par machine (1 à 10 selon `stations.nombre_machines`),
  avec photo-preuve par pompe ; obligatoire au moment "Matin"/"16h" selon le moment
  actif. Photo bloquante uniquement si `settings.photo_obligatoire` est activé.
- **Carburant mono-type (Essence/Gasoil)** : prix de vente toujours lu depuis
  `settings.essence_pv`/`gasoil_pv` au moment de la saisie — jamais une valeur figée
  côté formulaire (régression réelle : un prix changé dans Produits et prix après
  création du brouillon du jour divergeait silencieusement de l'écart affiché, corrigé
  par la bascule sur la valeur live).
- **Carburant multi-types (Super 95, etc., migration_v180-183)** : une section
  Litres/Bon/Espèces dédiée n'apparaît QUE si un type est à la fois (a) présent dans le
  catalogue `products` catégorie carburant et (b) assigné à au moins une pompe de la
  station via `station_machines` — vérifier l'absence totale de section pour une
  station qui n'a pas ce type (non-régression explicite pour la majorité des clients).
  Le prix retenu est celui du catalogue (`products.prix_vente`), jamais ressaisi.
- Vérification en temps réel (non bloquante) : litres × prix attendu vs bon+espèces
  déclarés, avec écart affiché en F et en rouge au-delà de 1 F de tolérance — à vérifier
  pour Essence, Gasoil, et chaque type supplémentaire.
- Écart décalage compteur : un index du matin inférieur au dernier relevé connu doit
  bloquer l'envoi, **pompe par pompe** (pas seulement sur le total — régression réelle :
  une pompe en baisse pouvait être masquée par une autre pompe en hausse dans la somme
  globale).
- Gaz : bouteilles vendues par taille, consigne (perçue/remboursée), retours de
  bouteilles vides ; gaz en dépôt-vente (promo) suivi en caisse séparée (jamais mélangée
  à `gaz_espece`). Mode de suivi par station (stock seul / vendu seul / les deux).
- Garde anti double-clic : un double-tap sur "Envoyer" (réseau lent, téléphone bas de
  gamme) ne doit produire qu'UN enregistrement, jamais un doublon de dépense/versement/
  livraison/mouvement de stock (couvert par `enregistrer_saisie_jour`, transactionnel —
  voir §3.1 pour la vérification du cloisonnement RLS de cette fonction).
- Brouillon local (localStorage) : une saisie en cours doit survivre à un rechargement
  inattendu de l'onglet (cas réel : la prise de photo native sur mobile peut recharger
  l'onglet) — vérifier la restauration silencieuse, sans bannière alarmante.
- Versement en double : même pôle + période + montant, dans la même saisie ou un autre
  jour → avertissement avec possibilité de forcer si ce sont deux versements distincts.

### 2.3 Supérette — inventaire et vente

- Saisie quotidienne (vendu/reçu/périmé) avec commission réelle paramétrable par
  station.
- Inventaire complet multi-articles en un seul lot (pas article par article) —
  l'écart (compté − théorique) doit être calculé à l'affichage et l'enregistrement ne
  doit toucher QUE les articles réellement comptés.
- Création d'article à la volée pendant l'inventaire : un profil `manage_products`
  crée directement (statut `valide`) ; un autre profil crée en `en_attente` et notifie
  la hiérarchie (table `notifications`, affichée par `NotifBanner`) — vérifier les deux
  chemins, et le lot par article validé/rejeté par la hiérarchie.

### 2.4 Commandes, réceptions, prévision

- Commande multi-produits (carburant, gaz — recharge seule/recharge+consigne/consigne
  seule —, lubrifiant, supérette), réception partielle puis totale.
- Validateur de commande : correction des champs (quantité, bons/chèque, montant) dans
  le même appel que la validation ; refus avec motif obligatoire, visible côté chef de
  piste.
- Écart à la réception : alerte `PERTE_LIVRAISON` au-delà du seuil (vérifier le seuil
  plancher et le cas `force=true`, couverts par `tests/orderReception.test.js` côté
  calcul pur — vérifier ici le déclenchement réel de l'alerte en base).
- Suppression d'une commande : une suppression refusée par la RLS doit afficher une
  erreur explicite, jamais fermer silencieusement le tiroir comme si elle avait réussi
  (régression réelle déjà corrigée).
- Prévision de commande (carburant/gaz/lubrifiant/supérette) : intervalle min–max qui
  tient compte de ce qui est déjà en commande, pas seulement du seuil et du stock
  courant.

### 2.5 Alertes, historique, journal d'audit

- Génération des 14 types d'alerte connus (`ALERT_TONES`) sur les scénarios qui les
  déclenchent : écart de caisse, versement manquant/incomplet, stock bas, écart cuve
  (anti-coulage), écart compteur, perte de livraison. Traitement (passage en "Traité")
  et persistance du traitement.
- Historique : détail jour par jour par pôle (CA, espèces, versé, écart), tiroir avec
  relevés/dépenses/photos, export CSV avec colonne Dépenses et totaux.
- Journal d'audit : toute modification sensible doit produire une entrée avec diff
  lisible — vérifier au moins une modification par module majeur (prix, rôle, station).

### 2.6 Point financier, rapprochement bancaire

- Produits/charges/résultat : charges récurrentes + dépenses quotidiennes converties en
  charges, report d'un mois sur l'autre, calcul du résultat et de l'impôt sur les
  résultats (taux configurable par organisation depuis la migration multi-pays, voir
  §2.8 — vérifier que le taux appliqué est bien celui de l'organisation du client, pas
  une valeur par défaut globale).
- Rapprochement bancaire : import CSV (formats FR réels, voir `tests/bankImport.test.js`
  pour la partie calcul pur), appariement versement ↔ relevé (tolérance configurée,
  fenêtre de jours), gestion des doublons de versement, virements/frais bancaires,
  comparaison avec le Point financier.
- Synchronisation Point financier ↔ Rapprochement : une mise à jour bloquée par la RLS
  (mois verrouillé) doit être détectée et signalée, jamais annoncée comme réussie à
  tort (régression réelle déjà corrigée : absence de `.select()` après l'update).

### 2.7 Back-office PumpIT (équipe interne)

- **Supervision/Statistiques** (`agent_can('supervision')`) : chiffres par client
  (stations, factures impayées, activité) ; MRR mensuel réel (`bo_mrr_mensuel`),
  conversion essai → payant (calculée côté front depuis les données déjà chargées),
  répartition par pays, résultat des clients positif/négatif (`bo_resultat_organisations`,
  même formule que le Point financier client, agrégée par organisation) — vérifier la
  cohérence chiffrée entre le Point financier d'un client donné et sa ligne dans cette
  vue agrégée.
- **Clients** : fiche client, demandes de démo (sous-onglet, pas une page séparée),
  pays/devise/taux d'impôt éditables.
- **Équipe PumpIT / Agents** : création directe d'un compte agent (sans compte tenant
  préalable), et rattachement d'un compte déjà existant — vérifier que le lien de
  récupération de mot de passe n'est généré QUE pour un compte neuf (voir §3.2, c'est
  avant tout un test de sécurité). Avertissement explicite quand "Créer un nouvel
  agent" tombe sur un e-mail déjà attaché à un client (pas une surprise silencieuse).
- **Performance commerciale** : clients apportés par agent, revenu généré, commission
  due/versée (`v_solde_commission_agent`) — vérifier qu'un agent ne peut PAS s'attribuer
  à lui-même un taux de commission (`prevent_agent_rh_self_edit`, voir §3.2).
- **Journal d'activité** : onglets Journal back-office / Connexions / Activité clients
  — connexions réussies ET échouées tracées, visibles uniquement avec `agent_can('agents')`.
- **Offres** : paliers (Essentiel/Pro/Maxi), activités incluses par palier, promotions
  par formule affichées sur le site vitrine (pumpits.fr) sans flash de contenu obsolète
  au chargement (régression réelle déjà corrigée : distinguer "en cours de chargement"
  de "aucune donnée").

### 2.8 Multi-pays et multi-devise

- Un nouveau client créé avec un `pays` différent de la valeur par défaut doit afficher
  son symbole de devise partout dans l'app (formatage `fcfa()`, qui lit
  `organisation.devise_symbole`) — vérifier qu'aucun montant n'affiche "F" en dur quelque
  part dans l'UI pour ce client.
- Taux d'impôt sur les résultats : configurable par organisation, répercuté dans le
  Point financier ET dans son export (vérifier les 3 emplacements qui affichaient le
  taux : libellé du compte de résultat, export CSV, paragraphe explicatif).

### 2.9 Non-régression inter-rôles et inter-offres

- Un profil `vendeuse` : navigation strictement limitée à ses écrans (Stock vue
  Supérette), jamais Tableau de bord/Finance même par URL directe.
- Un profil `directeur` (ou tout rôle personnalisé avec `view_history` mais pas
  `view_finance`) : accès lecture Historique, aucun accès Finance — vérifier l'absence
  totale (pas juste masqué dans le menu, l'URL directe doit aussi être bloquée côté
  route `guard`).
- Désactivation d'une offre (`has('prevision')` par ex.) : l'écran correspondant doit
  disparaître immédiatement pour tous les profils de ce client, même ceux qui ont la
  permission — l'offre prime sur la permission.

---

## 3. Tests de sécurité — checklist de référence

Checklist structurée façon revue de sécurité applicative, organisée autour des familles
de risque réellement rencontrées sur ce projet (chaque point cite l'incident réel
correspondant quand il existe — ce ne sont pas des risques théoriques). L'objectif de
chaque test est de **confirmer qu'une faille déjà corrigée ne revient pas**, et de
vérifier la même famille de risque sur tout nouveau module.

### 3.1 Isolation multi-tenant (cloisonnement entre clients)

Risque central de l'application depuis le passage multi-clients (migration_v96) :
aucune donnée d'une organisation ne doit jamais être lisible ou modifiable par un
utilisateur d'une autre organisation, ni par un visiteur anonyme.

Incidents réels déjà trouvés et corrigés — à revérifier explicitement, un par un :
- `assistance_messages` (lecture) : la policy ne vérifiait que l'existence de la
  demande parente, pas son appartenance — n'importe quel client pouvait lire les
  messages (et pièces jointes, téléphone de rappel) de n'importe quel autre client en
  itérant les identifiants. **Test** : en tant que client A, tenter de lire un message
  dont l'id de demande appartient au client B → doit renvoyer 0 ligne.
- `stock_movements` : policy jamais étendue au support multi-stations
  (`profile_stations`) contrairement à `daily_reports`/`charges`/`expenses` — un
  directeur multi-stations non-admin obtenait silencieusement 0 ligne sur toute station
  autre que la sienne. **Test** : profil directeur avec accès à 2 stations via
  `profile_stations`, vérifier la lecture des deux, pas seulement `station_id` du
  profil.
- `roles` / `role_permissions` (écriture) : tables globales hors cloisonnement
  organisation, mais la policy utilisait `is_admin()` — vrai pour l'admin de N'IMPORTE
  QUEL client, qui pouvait donc modifier le catalogue plateforme de rôles/permissions
  via un appel API direct (l'écran étant lui-même réservé côté UI, l'écart UI/RLS était
  le vrai trou). **Test** : en tant qu'admin d'un client, appeler directement l'API
  REST sur `role_permissions` (pas via l'UI) → doit être rejeté.
- Isolation des données d'un commercial référent (`organisations.apporte_par`) :
  vérifier qu'un agent commercial ne voit QUE les clients qu'il a apportés, jamais
  les autres, dans Performance commerciale ET dans toute vue de supervision qui filtre
  par `agent_scope_visible`.
- Personnel PumpIT (`profiles.plateforme_role` non nul) : ne doit JAMAIS apparaître
  dans une liste d'équipe côté client (Stations & équipe, Demandes d'explication,
  Congés & absences, Dettes du personnel), même si RLS l'autoriserait par ailleurs (cas
  légitime d'un agent aussi réellement employé d'un client, via
  `membre_equipe_malgre_agent`, exception explicite à tester aussi dans l'autre sens :
  CE cas précis doit, lui, apparaître).

**Méthode de test de référence** (utilisée tout au long du projet, à reproduire pour
toute nouvelle table/fonction sensible) : une transaction SQL isolée, jamais exécutée
contre la production sans être d'abord validée sur staging :

```sql
begin;
-- si la table a un trigger anti-triche qui empêcherait la mise en place du scénario
-- de test lui-même (ex. trg_prevent_approval_self_grant), le désactiver UNIQUEMENT
-- dans cette transaction, le temps de préparer les données :
alter table profiles disable trigger trg_prevent_approval_self_grant;
insert into auth.users (id, email) values ('<uuid-test>', 'test@example.com');
insert into profiles (id, organisation_id, role, approved) values ('<uuid-test>', <org_id>, 'gerant', true);
alter table profiles enable trigger trg_prevent_approval_self_grant;

-- se place dans la session comme le ferait PostgREST pour cet utilisateur :
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', '<uuid-test>', 'role', 'authenticated')::text, true);

-- la vraie requête à tester, exactement comme le ferait le front :
select * from daily_reports where station_id = <station_d_une_autre_organisation>;
-- doit renvoyer 0 ligne

rollback;  -- rien n'est jamais persisté par un test de sécurité
```

Chaque test doit couvrir un **cas positif** (l'accès légitime fonctionne) ET un **cas
négatif** (l'accès illégitime est rejeté) — un cas négatif qui réussit par accident
(ex. parce que le profil de test a été créé admin par erreur) est le piège le plus
fréquent de cette méthode.

### 3.2 Élévation de privilèges

- `admin-create-agent` (Edge Function) : quand l'e-mail saisi correspond à un compte
  déjà existant (n'importe lequel sur la plateforme), AUCUN lien de récupération de mot
  de passe ne doit être généré — seul le cas "compte neuf" en génère un. **Incident
  réel** : avant correction, n'importe quel agent avec la permission `agents` pouvait
  prendre le contrôle d'un compte client arbitraire en tapant simplement son e-mail.
  **Test** : appeler la fonction avec l'e-mail d'un gérant client existant → vérifier
  `deja_existant: true` et l'absence de `action_link` dans la réponse.
- `agent_definir` : un compte déjà attaché à un tenant qui devient aussi agent PumpIT
  doit conserver son rattachement client existant si c'est légitime (double rôle), mais
  l'admin appelant doit être explicitement averti de ce rattachement préexistant
  (`profil_tenant_par_email`) — jamais un rattachement silencieux et surprenant.
- `prevent_agent_rh_self_edit` (trigger) : un agent ne peut pas s'attribuer lui-même un
  salaire ou un taux de commission. **Test** : en tant qu'agent, tenter de modifier son
  propre `commission_taux` → doit être rejeté, même avec la permission `agents`.
- `prevent_demande_tampering` (trigger) : un employé répondant à une demande
  d'explication ne peut modifier QUE sa réponse, jamais le motif ni la date limite fixés
  par le manager. **Test** : tenter une mise à jour incluant le champ `motif` depuis le
  compte de l'employé → doit être rejeté ou silencieusement ignoré selon la policy.
- Rôles plateforme dérivés (`admin` dérivé de `super_admin`) : vérifier qu'un rôle
  `admin` ne peut JAMAIS accéder à ce qui est strictement réservé à `super_admin` par
  `is_platform_admin()` (littéralement `plateforme_role = 'super_admin'`, jamais
  contournable par le tableau `permissions` d'un rôle dérivé) — `plateforme_roles`,
  `roles`, `permissions`, `role_permissions`, `notification_rules`, `vitrine_contenu`
  (écriture), `factures` (lecture). **Test** : en tant qu'agent `admin` (dérivé) avec
  toutes les permissions cochées, tenter chacun de ces accès → doit rester rejeté.
- `enregistrer_saisie_jour` et les autres fonctions SECURITY DEFINER qui écrivent pour
  le compte de l'appelant (réception de commande, vente supérette) : chacune doit
  reproduire EXACTEMENT la policy RLS qu'elle contourne, en tête de fonction (admin, ou
  la station de l'appelant dans la fenêtre de correction autorisée) — un SECURITY
  DEFINER sans ce contrôle explicite supprime silencieusement la protection RLS pour
  TOUT appelant. **Test** : appeler la fonction avec `p_station_id` d'une autre station
  que celle de l'appelant → doit lever l'exception "Non autorisé".

### 3.3 Authentification et traçabilité des accès

- Connexions réussies ET échouées tracées dans `connexions_log` (table dédiée — le
  journal d'auth intégré de Supabase, `auth.audit_log_entries`, n'est PAS peuplé sur ce
  projet malgré des connexions réelles, vérifié explicitement : RLS actif, aucune
  policy, 0 ligne). Lecture réservée à `agent_can('agents')`.
- Lien de réinitialisation de mot de passe : doit toujours rediriger vers le domaine de
  l'application (`https://pro.pumpits.fr`), jamais une URL par défaut Supabase
  générique et peu compréhensible pour un gérant.
- Politique de mot de passe Supabase Auth (configuration projet, pas seulement la
  vérification côté client dans `src/lib/password.js`) : à contrôler périodiquement,
  ce n'est pas versionné dans le code.

### 3.4 Autorisation des Edge Functions

Risque spécifique : le gateway Supabase (`verify_jwt`) ne vérifie qu'un JWT signé
valide — la clé publique `anon`, présente dans le bundle front-end de toute
application, EN EST UN. Toute fonction gardée uniquement par `verify_jwt` est donc
appelable par n'importe qui connaissant simplement l'URL publique du projet.

- `send-notification` : **incident réel** — aucun contrôle d'accès, destinataire/
  sujet/corps venaient entièrement de l'appelant ; n'importe qui pouvait s'en servir
  comme relais d'e-mail ouvert avec la réputation d'expéditeur PumpIT (risque de
  blacklist du domaine pour tous les e-mails transactionnels, y compris les vrais mots
  de passe oubliés). Corrigé par un contrôle `agent_can('notifications')` avec le jeton
  de l'appelant. **Test** : appeler avec la clé `anon` seule (sans session agent) →
  doit être rejeté.
- `notification-poller`, `export-financier-mensuel` : fonctions appelées par un
  planificateur (cron), pas par un utilisateur — **incident réel** : appelables avec la
  seule clé `anon`, ce qui permettait de déclencher le traitement en avance/en boucle
  et d'avancer les curseurs prématurément (alertes réelles qui arrivent juste après
  silencieusement sautées). Corrigées en vérifiant que le rôle du JWT appelant est bien
  `service_role` (décodage du payload du jeton déjà signé par le gateway), sans secret
  partagé supplémentaire. **Test** : appeler avec la clé `anon` → doit être rejeté ;
  avec le jeton `service_role` → doit fonctionner.
- `admin-update-email`, `admin-create-agent` : vérifient, avec le jeton de l'APPELANT
  (pas un secret statique), qu'il a la permission requise ET (pour update-email) que le
  membre ciblé lui est visible, avant d'utiliser l'API Admin Supabase (clé
  `service_role`, jamais exposée au navigateur). **Test** : appeler avec un jeton d'un
  profil sans la permission → doit être rejeté.
- Toute NOUVELLE Edge Function doit répondre à la question : "si quelqu'un l'appelle
  avec seulement la clé `anon`, que peut-il faire ?" avant mise en production — c'est la
  question qui a révélé les 3 incidents ci-dessus.

### 3.5 Stockage (Storage) et pièces jointes

- Bucket `bordereaux` : limité en taille (10 Mo) et en types MIME (images réellement
  utilisées) au niveau Storage, pas seulement par une suggestion `accept="image/*>` côté
  formulaire (qui n'est qu'une aide de navigateur, pas une barrière).
- Policies de bucket cloisonnées par organisation/station — **incident réel évité** :
  un fichier `storage_policies.sql` orphelin (non référencé par aucune migration
  numérotée) contenait des policies NON cloisonnées (`bucket_id = 'bordereaux'` sans
  vérification d'organisation), supprimé avant d'avoir été exécuté par erreur.
  **Test** : vérifier qu'aucun fichier SQL de policies de ce type ne traîne hors du
  dossier de migrations numérotées.
- URLs signées (photos de bordereaux/compteurs) : durée de validité limitée, jamais
  d'URL publique permanente sur un document contenant potentiellement des informations
  sensibles.

### 3.6 Intégrité transactionnelle (argent et stock)

- `enregistrer_saisie_jour`, `receptionner_commande`, `enregistrer_vente_superette_jour` :
  chacune regroupe une séquence d'écritures multi-tables en UNE SEULE transaction
  Postgres (migration_v122) — **incident réel évité** : avant, ces séquences étaient
  plusieurs appels PostgREST séparés depuis le navigateur, et un timeout/une coupure
  réseau en plein milieu pouvait laisser une incohérence argent/stock (cas réel
  documenté : réception enregistrée mais stock jamais mis à jour, bloqué par RLS en
  silence). **Test** : simuler un payload qui échoue à mi-parcours (ex. contrainte
  violée sur une des tables cibles) → vérifier qu'AUCUNE des tables n'est modifiée
  (atomicité réelle, pas seulement en théorie).
- Idempotence : un second appel identique (double-clic, retry réseau) ne doit jamais
  dupliquer une ligne — vérifié par delete-puis-insert dans la même transaction.

### 3.7 Validation des entrées côté RPC

- Toute fonction SECURITY DEFINER qui accepte un `jsonb` arbitraire en entrée
  (`p_payload`, `p_expenses`, `p_deliveries`...) le convertit via `jsonb_populate_record`
  / `jsonb_to_recordset` puis liste EXPLICITEMENT les colonnes effectivement insérées —
  jamais un `insert into ... select * from jsonb_populate_record(...)` qui permettrait à
  l'appelant d'écrire dans une colonne non prévue (ex. `organisation_id`,
  `created_by`) simplement en l'ajoutant au payload JSON envoyé depuis le navigateur.
  **Test** : envoyer un payload contenant une clé `organisation_id` ou `created_by`
  différente de la session de l'appelant → doit être ignorée (pas écrite).
- Catégories/types texte libres acceptés par une fonction (ex. `categorie`,
  `pole`) : vérifier qu'ils retombent sur une valeur par défaut connue
  (`coalesce(x.categorie, 'AUTRE')`) plutôt que d'accepter une valeur arbitraire qui
  casserait un filtre ailleurs dans l'application.

---

### 3.8 Scripts versionnés (Lot 1/2 — début de l'automatisation prévue en §6, point 2)

Les scripts suivants, ajoutés sous `supabase/tests/`, rejouent une partie de la checklist
ci-dessus et des tests de non-régression des calculs financiers (voir aussi §2.6) sous
forme de transactions SQL versionnées, selon la méthode du §4 — chacun se termine par un
`rollback`, rien n'est jamais persisté. **Tous exécutés et vérifiés verts sur staging.**

| Fichier | Couvre |
|---|---|
| `supabase/tests/isolation_multitenant.sql` | §3.1 — une organisation de test B : vérifie qu'un gérant de l'organisation 1 ne voit ni ne peut écrire sur l'organisation/station/dépense/facture/demande d'assistance de B, ET qu'un super_admin voit toujours tout (non-régression de la migration_v185, Lot 2). A révélé et permis de corriger une faille active (migration_v184, voir ci-dessous). |
| `supabase/tests/roles_permissions.sql` | §3.1/§3.2/§2.9 — verrou du passé du gérant (date hors fenêtre de correction), portefeuille vide d'un commercial sans client apporté (`bo_supervision()`), absence des permissions `validate_orders`/`view_finance` sur le rôle `pompiste` (rôle système global, pas par organisation — `roles`/`role_permissions` n'ont pas de colonne `organisation_id`, contrairement à une première hypothèse corrigée en exécutant ce test). |
| `supabase/tests/calculs_financiers.sql` | §2.6/§2.2 — commission carburant et écart de caisse (`v_ventes_mensuelles`, `v_recette_groupe_jour`) sur un jeu figé daté `current_date` (jamais une date en dur, qui se périmerait hors de la fenêtre de correction du gérant), avec et sans type de carburant au-delà d'Essence/Gasoil (non-régression migration_v183). |
| `supabase/tests/edge_functions_autorisation.sh` | §3.4 — appelle réellement les Edge Functions de staging avec la seule clé `anon` (doit être rejeté, 401/403, avec un corps de requête bien formé pour atteindre le contrôle d'autorisation plutôt que la validation d'entrée) ; la moitié "doit réussir" avec `service_role` est ignorée si `STAGING_SERVICE_ROLE_KEY` n'est pas fournie (jamais lue depuis un fichier du dépôt). |

**Faille critique trouvée en écrivant `isolation_multitenant.sql` (migration_v184)** :
`agent_scope_visible()`, conçue pour un agent back-office, était utilisée directement dans
la policy RLS `p_org_sel` d'`organisations` — sa branche « pas un commercial → voit tout »
s'activait pour N'IMPORTE QUEL utilisateur côté client (`plateforme_role` NULL,
`NULL IS DISTINCT FROM 'commercial'` vaut vrai en SQL). Un gérant pouvait lire la ligne
`organisations` de n'importe quel autre client (nom, formule, abonnement, essai, pays,
devise, code d'invitation d'équipe). Corrigée par une garde explicite ; confirmé sans
impact sur les 4 fonctions `bo_*` qui appellent la même fonction (déjà protégées par leur
propre `agent_can()` en amont) ni sur l'écriture d'`organisations`.

Non couvert par ces scripts, à ajouter dans un lot ultérieur : l'escalade de privilège
historique sur `admin-create-agent` (§3.2) reste un test manuel documenté — elle dépend
d'un agent authentifié réel avec la permission `agents`, pas rejouable avec la seule clé
`anon`.

## 4. Méthode et environnements de test

- **Jamais directement en production.** Toute vérification fonctionnelle ou de
  sécurité passe d'abord par l'environnement **staging** (projet Supabase séparé), y
  compris pour une migration SQL déjà validée par relecture — l'exécution réelle est le
  seul test qui compte.
- **Comparaison avant/après sur des données réelles** pour toute migration qui modifie
  une fonction ou une vue déjà utilisée en production (ex. `v_ventes_mensuelles`) :
  capturer la sortie avant la migration, rejouer la même requête après, `diff` — un
  écart signale une régression même sur des cas non anticipés par les scénarios ci-
  dessus.
- **Transactions de test toujours terminées par `rollback`** (sécurité) sauf quand un
  profil de test synthétique doit être réutilisé entre plusieurs vérifications dans la
  même session de travail — dans ce cas, le créer explicitement hors transaction sur
  **staging uniquement**, jamais en production.
- **Comptes de test** : utiliser des UUID et e-mails manifestement fictifs
  (`test-xxx@example.com`), jamais une donnée pouvant être confondue avec un vrai
  client.

---

## 5. Couverture actuelle vs manquante (synthèse)

| Catégorie | Couverture |
|---|---|
| Unitaire (logique pure) | **Automatisée**, 8 fichiers, CI (`npm run test:run`), GitHub Actions ajouté au Lot 1 (`.github/workflows/ci.yml`). |
| Fonctionnel | **Scénarios documentés (§2)**, exécution manuelle. Aucune automatisation E2E en place. |
| Sécurité (RLS, élévation de privilèges, Edge Functions) | **Checklist documentée (§3)**, vérifiée au cas par cas lors de chaque changement touchant une zone sensible (méthode §4). Début de version SQL rejouable au Lot 1 (§3.8, `supabase/tests/*.sql`) — écrite, **pas encore exécutée sur staging**, à valider avant la prochaine session. |
| Intégration (RPC contre une vraie base) | Vérifiée ponctuellement avant chaque déploiement sensible (méthode §4), pas de suite versionnée rejouable. |

## 6. Pistes d'automatisation future (non engagées)

Si une automatisation est décidée un jour, l'ordre de priorité recommandé, du plus
rentable au moins rentable compte tenu de ce qui existe déjà :

1. **Extraire en fonctions pures** la logique métier encore enfouie dans les pages
   (écarts caisse/compteur/cuve non encore extraits) pour l'ajouter à la couche
   unitaire déjà en place — coût faible, bénéfice immédiat.
2. **Rejouer la checklist sécurité (§3) en scripts SQL versionnés** (le modèle de
   transaction du §4 s'y prête directement) plutôt qu'à la main à chaque fois — débuté
   au Lot 1 (§3.8), 3 scripts SQL + 1 script d'appel réel aux Edge Functions ; à étendre
   aux points non encore couverts (voir la liste en fin de §3.8) une fois ceux-ci validés.
3. **E2E (Playwright)** sur les parcours les plus critiques du §2 (saisie du jour,
   validation de commande, rapprochement) contre une base Supabase locale ou staging
   seedée — le chantier le plus coûteux à mettre en place (infrastructure de seed,
   sessions par rôle), à envisager seulement si la fréquence de régression manuelle le
   justifie.
