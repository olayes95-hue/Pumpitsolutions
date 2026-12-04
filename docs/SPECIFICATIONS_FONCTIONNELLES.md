# Spécifications fonctionnelles — PumpIT Pro

> Document dérivé de la lecture du code source (`src/`, `supabase/*.sql`), des Edge Functions, et des données réelles de production (tables `permissions`, `roles`, `role_permissions`, `plateforme_roles`, `formules`, `notification_rules`, `v_alerts`). Chaque règle énoncée correspond à un comportement effectivement implémenté et vérifié. Révision majeure : le document précédent décrivait une version mono-tenant à 2 stations ; PumpIT Pro est aujourd'hui un **SaaS multi-tenant, multi-pays, multi-offres**, avec un back-office PumpIT distinct de l'application cliente.

---

## 1. Vue d'ensemble et positionnement produit

### 1.1 Problème résolu

Une station-service multi-pôles (carburant, gaz, lubrifiant, souvent supérette) gérée à distance par un propriétaire non présent au quotidien expose une zone de risque classique : le suivi de caisse, de stock et de versements repose sur la mémoire et la bonne foi du personnel de terrain (gérant, pompiste, vendeuse), sans preuve ni contrôle croisé. Les angles morts typiques : versements jamais réellement arrivés en banque, écarts de compteur carburant non détectés (coulage, vol), pertes de livraison invisibles, stock gaz/lubrifiant non fiable.

PumpIT Pro remplace ce suivi informel par un outil structuré avec **pistes d'audit, preuves photo et détection automatique d'anomalies**, porté par trois promesses :
1. **Voir sa caisse en temps réel** (stock cuve, bons en cours, écart de versement).
2. **Être alerté avant que ça devienne un problème** (anti-coulage, écart compteur, perte de livraison hors seuil, versement manquant).
3. **Ne plus dépendre de la mémoire du gérant** (historique exhaustif, photos-preuves, journal d'audit immuable).

### 1.2 Nature technique (résumé — voir SPECIFICATIONS_TECHNIQUES.md pour le détail)

- **Frontend** : React 18 + Vite, routage `react-router-dom`, graphiques `Recharts`, design system interne (`src/ds/pumpit`). Interface entièrement en français, mobile-first.
- **Backend** : Supabase (PostgreSQL + Auth + Storage + Row Level Security). La logique métier (métriques, alertes, réconciliation, prévisions, commissions) est portée côté base par des vues SQL (`v_*`), des fonctions `SECURITY DEFINER` et des triggers — jamais recalculée silencieusement côté client sans que la base fasse foi.
- **Deux applications distinctes, un seul code** :
  - **Frontoffice** (`src/pages/*`, routes `/…`) : utilisé par le personnel d'une station cliente (gérant, pompiste, vendeuse, directeur, comptable, et l'administrateur du client).
  - **Back-office PumpIT** (`src/admin/*`, routes `/admin/…`) : utilisé par l'équipe PumpIT elle-même (vente, support, comptabilité, supervision technique) pour piloter l'ensemble des clients.
- **Multi-tenant** : chaque client (`organisations`) est cloisonné par Row Level Security — aucune requête, même mal formée côté client, ne peut faire fuiter les données d'un autre client (voir §7 des spécifications techniques pour la preuve par le modèle de sécurité).
- **Multi-pays** : chaque client a un pays, une devise d'affichage et un taux d'impôt sur les résultats propres (§6).
- **Multi-offres** : chaque **station** (pas seulement chaque client) a sa propre offre commerciale, qui détermine les fonctions et activités visibles (§4).

### 1.3 Historique du produit

L'application a démarré en usage interne mono-tenant (2 stations réelles, Beaurivage et Vedoko, migrées depuis un suivi WhatsApp informel) avant de devenir, par une refonte multi-tenant (migration v96), un produit vendable à d'autres stations. Le back-office PumpIT (gestion des clients, offres, facturation, statistiques, support) a été construit dans un second temps pour permettre cette commercialisation sans toucher à l'exploitation réelle en cours.

---

## 2. Glossaire

| Terme | Définition |
|---|---|
| **Client / organisation** | Une entreprise cliente de PumpIT, pouvant posséder une ou plusieurs stations. Unité de facturation et de cloisonnement des données. |
| **Station** | Un point de vente physique. Porte sa propre offre, ses propres réglages (prix, seuils, machines). |
| **Point du jour** | Enregistrement quotidien d'exploitation d'une station (table `daily_reports`). Une ligne par couple (station, date). |
| **Moment** | Sous-partie de la journée de saisie : **Matin** (stock + relevés d'ouverture), **16 h** (ventes de la veille + relevés de contrôle, obligatoires), **Soir** (achats, dépenses, versements). |
| **Bon** | Vente réglée par bon (crédit client, non encaissée en espèces immédiatement). Distincte de l'espèce dans tous les calculs de réconciliation et de commission. |
| **Espèce** | Recette encaissée en liquide — c'est elle, et seulement elle, qui doit être versée en banque. |
| **Versement / Bordereau** | Dépôt d'espèces en banque, justifié par une photo. Porte sur un **pôle** et couvre une **période** (`periode_debut` → `periode_fin`) : un versement peut regrouper plusieurs jours. |
| **Pôle** | Source de recette : `carburant`, `gaz`, `lubrifiant`, `gaz_lubrifiant`, `superette`. Regroupés en 3 groupes pour la réconciliation : `carburant`, `gaz_lub`, `superette`. |
| **Machine / pompe** | Unité de distribution de carburant. Chaque machine a deux côtés, chacun associé à un type de carburant (`station_machines`) — voir §6. |
| **Compteur / index** | Totalisateur de volume d'une pompe. Relevé à l'ouverture et à 16 h, avec photo. |
| **Coulage** | Perte de volume en cuve inexpliquée (fuite, vol). Détecté par écart entre cuve déclarée et cuve attendue. |
| **Marge unitaire carburant** | Marge en F/L retenue par la station sur les ventes en espèces (réglage par organisation). La vente à bon a sa propre marge, souvent réduite (`marge_bon`), une partie repartant à la maison mère. |
| **Perte livraison** | Écart entre quantité commandée et quantité réellement reçue en cuve/stock. Tolérée jusqu'à un seuil paramétrable (`taux_perte_acceptable`, défaut 5 %). |
| **Essai** | Période gratuite accordée à un nouveau client avant facturation, avec une offre et une durée paramétrables par PumpIT. |
| **Agent PumpIT** | Membre de l'équipe PumpIT ayant un accès au back-office (`plateforme_role` : super administrateur, administrateur, commercial, support, comptable). |
| **Résultat client** | Produits moins charges d'un client (ou d'une station), calculé selon la même formule que le Point financier — utilisé en interne pour le pilotage du portefeuille. |

---

## 3. Utilisateurs et rôles

### 3.1 Deux populations distinctes

PumpIT distingue strictement :
- Les **comptes clients** (`profiles.organisation_id` renseigné) : personnel d'une station ou direction d'un client, accès au **frontoffice** uniquement, cloisonné à leur organisation.
- Les **agents PumpIT** (`profiles.plateforme_role` renseigné, `organisation_id` nul) : équipe interne, accès au **back-office**, jamais aux données d'exploitation d'un client au sens strict (sauf ouverture explicite et tracée — voir §5.9).

### 3.2 Rôles côté client (frontoffice)

Le rôle est porté par `profiles.role`. Deux rôles historiques (**pompiste**, **vendeuse**) et le rôle **admin** restent câblés en dur dans le code (comportement spécifique non négociable) ; **gérant**, **directeur**, **comptable**, ou tout rôle additionnel créé par le client lui-même (écran Rôles, sous Stations & équipe) passent par une matrice de permissions configurable (`role_permissions`).

Rôles réellement en place aujourd'hui (table `roles`) :

| Rôle (clé) | Libellé affiché | Nature |
|---|---|---|
| `admin` | Administrateur | Rôle historique, accès total câblé en dur, non supprimable. |
| `gerant` | Chef de piste | Rôle historique, saisie opérationnelle complète d'**une** station. |
| `pompiste` | Pompiste | Rôle historique, saisie restreinte (compteurs, stock, photos). |
| `vendeuse` | Vendeuse | Rôle historique, saisie restreinte à la supérette. |
| `directeur` | Directeur | Rôle configurable, pilotage multi-stations sans saisie quotidienne. |
| `comptable` | Comptable | Rôle configurable, finance et rapprochement bancaire uniquement. |

Un client peut créer d'autres rôles personnalisés depuis l'écran Rôles et leur attribuer n'importe quelle combinaison des 23 permissions existantes (§3.3) — PumpIT n'impose pas une liste fermée de fonctions métier au-delà des deux rôles historiques câblés.

### 3.3 Matrice des permissions (état réel de production)

23 permissions, groupées en 5 catégories, chacune accordée indépendamment par rôle :

| Catégorie | Permission | Description |
|---|---|---|
| Pilotage | `view_dashboard` | Tableau de bord |
| Pilotage | `view_alerts` / `manage_alerts` | Alertes — lecture / traitement |
| Pilotage | `view_controles` | Contrôles ANM (lecture) |
| Pilotage | `view_history` | Historique des points |
| Pilotage | `view_price_history` | Historique des prix |
| Pilotage | `view_journal` | Journal de bord |
| Pilotage | `view_prevision` | Prévision de commande |
| Commandes | `manage_orders` | Proposer / lancer / réceptionner une commande |
| Commandes | `validate_orders` | Valider ou refuser une commande |
| Finance | `view_finance` / `manage_finance` | Point financier — lecture / écriture et clôture mensuelle |
| Finance | `view_bank_recon` / `manage_bank_recon` | Rapprochement bancaire — lecture / écriture |
| Finance | `view_ocr_check` | Vérification des bordereaux |
| Stock | `view_stock` | Stock et mouvements (lecture) |
| Administration | `view_team` / `manage_team` | Équipe — lecture / gestion des rôles et rattachements |
| Administration | `manage_stations_config` | Fiches stations (seuils, prix, machines) |
| Administration | `manage_suppliers` | Fournisseurs |
| Administration | `view_audit_log` | Journal d'audit |
| Administration | `manage_products` / `propose_prices` | Produits & prix — gestion directe / proposition soumise à validation |

**Matrice réelle rôle × permission (production)** :

| Permission | gérant | directeur | comptable | vendeuse |
|---|:---:|:---:|:---:|:---:|
| `manage_orders` | ✅ | — | — | ✅ |
| `propose_prices` | ✅ | ✅ | — | — |
| `view_history` | ✅ | ✅ | ✅ | — |
| `view_dashboard` | — | ✅ | — | — |
| `view_alerts` | — | ✅ | — | — |
| `view_journal` | — | ✅ | — | — |
| `view_prevision` | — | ✅ | — | — |
| `view_stock` | — | ✅ | — | — |
| `view_price_history` | — | ✅ | — | — |
| `validate_orders` | — | ✅ | — | — |
| `manage_products` | — | ✅ | — | — |
| `manage_suppliers` | — | ✅ | — | — |
| `manage_stations_config` | — | ✅ | — | — |
| `manage_team` / `view_team` | — | ✅ | — | — |
| `view_finance` / `manage_finance` | — | ✅ (lecture) | ✅ (écriture) | — |
| `view_bank_recon` / `manage_bank_recon` | — | ✅ (lecture) | ✅ (écriture) | — |
| `view_ocr_check` | — | ✅ | ✅ | — |
| `view_audit_log` | — | ✅ | ✅ | — |

`admin` n'apparaît jamais dans cette matrice : son accès passe toujours par un raccourci câblé (`is_admin()` côté base, `isAdmin` côté frontend), jamais par la matrice — un rôle **ne peut donc jamais être mal configuré au point de priver l'administrateur de son accès**. `pompiste` n'a quant à lui aucune ligne : son accès à la Saisie du jour (compteurs/stock/photos) et son exclusion de tout le reste sont câblés en dur, pas gérés par permission.

### 3.4 Périmètre station et accès multi-stations

Les rôles historiques (`gerant`, `pompiste`, `vendeuse`) restent figés à **une seule station** (`profiles.station_id`), non modifiable depuis l'écran Rôles — garde-fou contre une mauvaise manipulation qui romprait l'isolation opérationnelle. Tout autre rôle (`directeur`, `comptable`, ou un rôle créé par le client) peut au contraire être rattaché à **plusieurs stations** via la table `profile_stations`, et bascule entre elles avec le sélecteur de station.

### 3.5 Rôles côté back-office PumpIT (`plateforme_role`)

| Rôle | Libellé | Permissions plateforme |
|---|---|---|
| `super_admin` | Super administrateur | Toutes (supervision, clients, offres, facturation, assistance, ouvrir_client, reglages, agents, notifications, demos). Seul rôle pouvant gérer les rôles/permissions eux-mêmes, les clients « internes » et les réglages sensibles — vérifié par `is_platform_admin()`, jamais dérivable d'une permission. |
| `admin` | Administrateur | Mêmes permissions fonctionnelles que super_admin, à l'exception des opérations réservées par `is_platform_admin()` — rôle dérivé, destiné à une seconde personne de confiance sans lui donner la clé ultime de la plateforme. |
| `commercial` | Commercial | supervision, clients, demos — voit son portefeuille de clients apportés, instruit les demandes de démo. |
| `support` | Support | supervision, assistance, ouvrir_client — traite les demandes d'assistance, peut ouvrir un compte client pour diagnostiquer un problème (action tracée). |
| `comptable` | Comptable | supervision, facturation — facturation des clients, suivi des paiements. |

La permission `ouvrir_client` permet à un agent de voir, de façon encadrée et journalisée (§5.9), les données d'un client — distinct et strictement plus restreint que l'accès d'un compte client lui-même.

---

## 4. Système d'offres et d'activités

### 4.1 Principe

Chaque **station** (et non chaque client) porte sa propre offre commerciale (`stations.formule` ou `organisations.formule` par défaut). Un même client peut avoir une station en offre Maxi et une autre en Essentiel. L'offre déterminer deux choses indépendantes :
- Les **fonctions** incluses (`formules.fonctions`) : quels écrans/capacités sont débloqués.
- Les **activités** incluses (`formules.activites`) : quels pôles d'exploitation sont actifs (carburant, lubrifiant, gaz, supérette).

### 4.2 Grille d'offres (production actuelle)

| Offre | Prix mensuel | Fonctions incluses | Activités incluses |
|---|---|---|---|
| **Essentiel** | 25 000 F | Export, alertes complètes | Carburant |
| **Pro** | 50 000 F | Alertes complètes, export, bordereaux, audit | Carburant, gaz |
| **Maxi** (anciennement « Complet ») | 85 000 F | Export, alertes complètes, prévision, finance, bordereaux, audit, écart jauge, clients à crédit, RH léger, gaz en dépôt-vente | Carburant, lubrifiant, gaz, supérette |

Cette grille est entièrement paramétrable depuis le back-office (Offres) — prix, libellé, fonctions et activités de chaque offre peuvent évoluer sans déploiement de code.

### 4.3 Essai gratuit

Un client en essai (`organisations.essai_jusqu_au`) suit, pendant toute la durée de l'essai, l'offre d'essai réglée globalement par PumpIT (`plateforme_reglages.essai_formule`) plutôt que son offre nominale — généralement l'offre la plus complète, pour une démonstration de valeur maximale. À l'expiration, l'accès peut être automatiquement limité (`suspendre_fin_essai`), avec notification au client avant et à l'échéance.

---

## 5. Modules fonctionnels — Frontoffice

### 5.1 Connexion et accès (`/`, `Login.jsx`)
Authentification Supabase (email + mot de passe) ou inscription avec un **code d'invitation** propre au client (rattachement automatique à l'organisation via trigger). Un compte nouvellement inscrit est créé en rôle `gerant`, non approuvé — un administrateur du client doit l'approuver et lui attribuer une station (notification `compte_a_valider`). Récupération de mot de passe par lien e-mail, redirigeant vers l'application (jamais vers une URL Supabase générique).

### 5.2 Saisie du jour (`/saisie`, `Submit.jsx`) — module central
Saisie quotidienne découpée en trois moments (Matin / 16 h / Soir, ou « Tout afficher »). Portée selon le rôle :
- **Gérant / directeur / admin** : accès complet.
- **Pompiste** : compteurs, stock, photos uniquement.
- **Vendeuse** : ventes supérette uniquement.

**Carburant** : essence et gasoil restent sur des champs dédiés (litres, prix, part à bon, part en espèces), le prix de vente retenu étant systématiquement le **prix catalogue courant** (Produits & prix), jamais une valeur figée saisie manuellement — garantit que le contrôle de cohérence (litres × prix attendu vs bon + espèces déclarés) reste exact même si le prix a changé depuis la veille. Tout type de carburant additionnel créé dans le catalogue **et** assigné à une pompe de la station (§6.2) fait apparaître sa propre section de saisie, structurée à l'identique.

**Gaz** : vente de bouteilles par taille (3/6/12/38 kg), avec gestion de la **consigne** (vente avec ou sans reprise de vide, retour de bouteilles vides, remboursement de consigne). **Gaz en dépôt-vente / promotionnel** (offre Maxi) : catalogue de produits séparé, prix et marge propres, ne se mélange jamais avec la caisse gaz normale.

**Lubrifiant** : références dynamiques (catalogue administrable), déclaration du stock et/ou de la quantité vendue selon le réglage de la station (`suivi_lub_gaz` : stock seul / vendu seul / les deux).

**Supérette** : suivie en valeur (coût de revient estimé à la vente) ou par inventaire réel par article selon le client.

**Dépenses, versements, livraisons** : dépense catégorisée avec justificatif photo (sauf catégories non-cash comme le carburant personnel du propriétaire) et répartition par pôle ; versement en banque avec période couverte et photo de bordereau ; livraison/achat hors carburant avec fournisseur.

**Verrouillage du passé** : un gérant ne peut modifier qu'une fenêtre glissante de quelques jours (réglable par organisation, `jours_correction_gerant`), l'administrateur n'a aucune limite. Les relevés de 16 h sont **obligatoires** pour envoyer ce moment. La photo de chaque compteur, dépense et versement peut être rendue obligatoire par réglage (`photo_obligatoire`).

**Détection de doublon** : un versement identique (même pôle, même période, même montant) déjà saisi un autre jour ou dans la même saisie est signalé avant envoi, avec possibilité de forcer si ce sont réellement deux versements distincts.

**Brouillon local** : toute saisie en cours est sauvegardée dans le navigateur (hors photos, non sérialisables) pour survivre à un rechargement accidentel de l'onglet (fréquent sur mobile lors de la prise de photo).

### 5.3 Stock & mouvements (`/stock`, `Stock.jsx`)
Valorisation du stock (gaz, lubrifiant, supérette), dernier relevé déclaré par produit, seuils d'alerte. Les **sorties/consommations ne sont jamais saisies directement** : elles sont déduites de deux relevés déclarés consécutifs (voir §6.3). Actions guidées : « J'ai reçu une livraison » (entrée) ou « Corriger après inventaire » (ajustement), journal filtrable par période (vue administrateur).

### 5.4 Commandes & réceptions (`/commandes`, `Orders.jsx`)
Cycle de vie complet (proposée → validée/refusée → lancée → partielle/reçue). Carburant : commande simultanée essence + gasoil, une commande par produit. Gaz/lubrifiant : une commande par produit du catalogue. Supérette : une commande multi-articles. Contrôle automatique de la **perte de livraison** (quantité commandée vs réellement reçue en cuve/stock), avec seuil de tolérance paramétrable.

### 5.5 Prévision de commande (`/prevision`, `Prevision.jsx`)
Écran unifié toutes activités (carburant, gaz, lubrifiant) : stock courant, consommation moyenne journalière, autonomie restante, délai de livraison réel calculé (moyenne historique lancement→réception), date de commande conseillée, quantité à commander. Réservé aux offres incluant la fonction `prevision` et à la permission `view_prevision`.

### 5.6 Journal de bord (`/journal`, `Journal.jsx`)
Vue opérationnelle quotidienne d'une station : check-list des trois moments de la journée (fait / à faire), détection de **pompe potentiellement hors service** (index inchangé sur plusieurs relevés consécutifs), indicateurs de jauge en direct.

### 5.7 Tableau de bord (`/tableau`, `Dashboard.jsx`)
Pilotage temps réel et mensuel : stock cuve + autonomie en direct (abonnement Realtime sur `daily_reports`), KPI mensuels (ventes à bon, recettes espèces, versé banque, cash non tracé, marge carburant), réconciliation des versements par mois, évolution mensuelle en graphiques.

### 5.8 Historique des points (`/historique`, `History.jsx`)
Vue tabulaire par jour avec réconciliation par groupe de pôle (carburant / gaz+lubrifiant / supérette), export CSV, accès en modification à une journée passée pour un profil autorisé.

### 5.9 Alertes (`/alertes`, `Alerts.jsx`)
Liste des anomalies détectées automatiquement (voir §6.4), filtrable, avec traitement (« Traité » / « Rétablir »). Les alertes dites « complètes » (écart compteur, écart stock, perte livraison…) ne sont visibles que si l'offre de la station les inclut (`alertes_completes`) — même les offres d'entrée affichent les alertes de caisse et de versement, cœur de la promesse commerciale.

### 5.10 Point financier (`/finance`, `Finance.jsx`)
Compte de résultat mensuel ou annuel par station : commissions automatiques (carburant, gaz+lubrifiant, supérette), autres produits manuels, charges automatiques (dépenses quotidiennes catégorisées) et charges fixes/manuelles saisies par mois (loyer, salaires, impôts, prélèvement gérant…), pertes sur livraison, résultat net. L'impôt sur les résultats appliqué suit le taux propre au pays du client (§7). Export PDF du rapport mensuel, envoyé automatiquement par e-mail au premier du mois (voir Edge Function dédiée).

### 5.11 Rapprochement bancaire (`/rapprochement`, `BankRecon.jsx`)
Appariement des versements déclarés avec les crédits du relevé bancaire importé (CSV), avec tolérance de montant et de date configurée. Sorties dédiées : versements déclarés sans crédit bancaire retrouvé (priorité — argent déclaré introuvable), crédits bancaires sans versement déclaré (à rattacher), virements/frais bancaires suivis séparément.

### 5.12 Vérification des bordereaux (`/verif-photos`, `OcrCheck.jsx`)
Lecture assistée des bordereaux de versement, en appui du rapprochement bancaire — le rapprochement avec le relevé réel reste la vérification de référence.

### 5.13 Contrôles ANM (`/controles`, `Inspections.jsx`)
Traçabilité des contrôles inopinés (Agence Nationale de Métrologie ou équivalent local) : pompes concernées, litres prélevés/retournés, conformité, photo de la fiche.

### 5.14 Journal d'audit (`/audit`, `AuditLog.jsx`)
Traçabilité immuable de toute création/modification/suppression sur les tables sensibles (points du jour, versements, dépenses, livraisons, commandes, contrôles). Lecture seule, y compris pour l'administrateur du client — aucune écriture applicative possible.

### 5.15 Produits & prix / Historique des prix (`/produits`, `/prix`, `Products.jsx`, `PriceHistory.jsx`)
Catalogue par catégorie (carburant, gaz, lubrifiant, supérette, autre), avec prix d'achat/vente, seuils, statut actif. Changement de prix pouvant être soumis à validation (`propose_prices` vs `manage_products`) — notification `prix_a_valider`. Historique complet et consultable des évolutions de prix.

### 5.16 Fournisseurs (`/fournisseurs`, `Suppliers.jsx`)
Répertoire des fournisseurs par catégorie (le carburant a un fournisseur unique, non géré ici).

### 5.17 Clients à crédit (`/clients`, frontoffice `Clients.jsx`)
Suivi des clients auxquels la station accorde du crédit (vente à bon nominative), fonction incluse dans l'offre Maxi (`clients_credit`).

### 5.18 Demandes RH (`/demandes`, `Demandes.jsx`)
Congés/absences et demandes d'explication entre un employé et la direction — suivi RH léger, distinct de la saisie d'exploitation quotidienne, inclus dans l'offre Maxi (`rh_leger`).

### 5.19 Stations & équipe (`/stations`, `Stations.jsx`)
Paramétrage global d'un client : fiches stations (seuils d'alerte, capacités de cuve, nombre de machines, marge sur vente à bon, mode de suivi gaz/lubrifiant, pays/devise/taux d'impôt propres — voir §7), gestion de l'équipe (rôles, rattachement station, données RH légères), écran Rôles (création de rôles personnalisés et de leurs permissions), pompes associées à un type de carburant (§6.2).

### 5.20 Entreprise (`/entreprise`, `Entreprise.jsx`)
Espace libre-service de l'administrateur du client : code d'invitation à communiquer à ses employés, état de l'abonnement (essai, échéance, statut), consultation et règlement des factures PumpIT.

### 5.21 Assistance (`/assistance`, `Assistance.jsx`)
Canal de support intégré : écrire à PumpIT, suivre ses demandes, ou contacter directement par téléphone/WhatsApp. Reste accessible même en cas d'accès suspendu (sans photo jointe).

### 5.22 Aide (`/aide`, `Aide.jsx`)
Guide d'utilisation contextualisé au rôle et aux permissions réelles du compte connecté (les sections affichées correspondent exactement aux écrans auxquels le compte a accès) — voir aussi le chantier de refonte des modules d'aide par profil, mené en parallèle de ce document.

---

## 6. Carburant multi-types

### 6.1 Principe (phases 0 à 2, déployées)

Historiquement, l'application ne connaissait que deux carburants fixes (Essence, Gasoil), portés par des colonnes dédiées. Le modèle a été étendu, de façon strictement additive, pour permettre à une station de vendre un type supplémentaire (Super 95, etc.) :

- **Phase 0 — Catalogue** : Essence et Gasoil existent aussi comme entrées du catalogue `products` (catégorie `carburant`), ouvrant la possibilité d'ajouter d'autres types depuis Produits & prix.
- **Phase 1 — Pompes ↔ types** : chaque machine d'une station a deux côtés (`station_machines`), chacun associé à un produit du catalogue carburant. Par défaut, côté A = Essence, côté B = Gasoil (comportement historique inchangé). Une station peut réassigner un côté à un type ajouté (ex. Super 95 au lieu de Gasoil sur une machine).
- **Phase 2 — Saisie du jour** : tout type assigné à au moins une pompe de la station fait apparaître sa propre section de vente (litres, bon, espèces) dans la Saisie du jour, avec la même rigueur de contrôle (attendu vs déclaré) qu'Essence/Gasoil. La marge appliquée est, pour l'instant, la même marge au litre que le reste du carburant (pas encore de marge différenciée par type).

### 6.2 Ce qui n'est pas encore couvert

- Les **relevés compteur** (matin/16 h, anti-fraude et anti-coulage) restent conceptuellement « Essence »/« Gasoil » quel que soit le type réellement assigné à la pompe — ils servent à la détection d'anomalie et à la preuve photo, pas au calcul financier, qui est correct.
- Le **suivi de cuve** (capacité, niveau, anti-coulage) reste essence/gasoil uniquement.
- Les **commandes fournisseur carburant** restent essence/gasoil uniquement.

Ces trois points sont des extensions possibles, non encore nécessaires pour qu'un type supplémentaire se vende et se compte correctement.

---

## 7. Multi-pays et multi-devise

Chaque client (`organisations`) porte désormais :
- un **pays** (`pays`, défaut Bénin) ;
- un **symbole de devise d'affichage** (`devise_symbole`, défaut F) — appliqué uniformément à tous les montants affichés dans l'application pour ce client, sans toucher au code des pages (le formatage monétaire central lit ce réglage) ;
- un **taux d'impôt sur les résultats** propre (`taux_impot_resultat`, défaut 0,1 %), utilisé dans le Point financier et les exports au lieu d'un taux unique autrefois codé en dur.

Ce socle couvre les phases A (pays), B (devise) et C (fiscalité) d'un plan plus large ; la phase D (langue d'interface) n'est pas engagée — l'application reste en français pour tous les clients à ce stade.

---

## 8. Modules fonctionnels — Back-office PumpIT (`/admin/…`)

Réservé aux agents PumpIT, chaque écran gardé par une permission plateforme dédiée (§3.5).

### 8.1 Supervision (`/admin`, `Overview.jsx`) — permission `supervision`
Vue d'ensemble de tous les clients visibles par l'agent (un commercial ne voit que son portefeuille) : état (essai/actif/en retard/suspendu), activité récente, alertes ouvertes, factures impayées.

### 8.2 Statistiques (`/admin/statistiques`, `Stats.jsx`) — permission `supervision`
Tableau de pilotage de la plateforme : répartition par offre, nouveaux clients, activité de saisie sur 30 jours, **revenu facturé mensuel (MRR)** sur 12 mois, **conversion essai → payant** par cohorte mensuelle, **répartition géographique par pays**, **performance commerciale par agent** (clients apportés, revenu généré, commission due/versée), et **résultat des clients** (combien sont en positif/négatif ce mois-ci, selon la même formule que leur propre Point financier).

### 8.3 Clients (`/admin/clients`, `Clients.jsx` + onglet Demandes de démo) — permission `clients`
Fiche complète de chaque client : stations, abonnement, pays/devise/fiscalité, historique. Sous-onglet dédié aux **demandes de démonstration** reçues depuis le site vitrine, avec suivi par pays d'origine.

### 8.4 Offres (`/admin/offres`, `Offres.jsx`) — permission `offres`
Paramétrage des offres commerciales : prix, libellé, fonctions incluses, activités incluses (§4.2) — sans déploiement de code.

### 8.5 Comptabilité (`/admin/comptabilite`, `Compta.jsx`) — permission `facturation`
Facturation des clients PumpIT elle-même : émission, suivi des règlements, export, gestion des charges propres de PumpIT.

### 8.6 Assistance (`/admin/assistance`, `Inbox.jsx`) — permission `assistance`
Boîte de réception unique des demandes d'assistance de tous les clients, avec conversation suivie et export vers appel/WhatsApp.

### 8.7 Équipe PumpIT (`/admin/equipe`, `Agents.jsx`) — permission `agents`
Création directe de comptes agents (sans rattachement à un client), rattachement d'un compte existant, attribution des rôles plateforme. Le lien de première connexion n'est généré que pour un compte réellement nouveau — jamais pour un compte déjà existant, afin d'empêcher un agent de détourner un mot de passe par ce biais.

### 8.8 Journal d'activité (`/admin/activite`, `Activite.jsx`) — permission `agents`
Trois vues : journal des actions de l'équipe PumpIT elle-même (création de compte, changement de rôle…), journal des connexions (réussies et échouées) à l'application tous clients confondus, et activité des clients (dernières actions, par client).

### 8.9 Notifications (`/admin/notifications`, `Notifications.jsx`) — permission `notifications`
Catalogue des 21 règles de notification automatique (voir §9), chacune activable/désactivable, avec gabarit de message et destinataires paramétrables.

### 8.10 Réglages (`/admin/reglages`, `Reglages.jsx`) — permission `reglages`
Réglages globaux de la plateforme : configuration de l'assistance, durée et offre d'essai par défaut, émetteur des factures, contenu du site vitrine (pumpits.fr), y compris la gestion des offres spéciales/promotions affichées aux prospects.

---

## 9. Notifications

Vingt-et-une règles de notification automatique, chacune activable indépendamment, déclenchées soit par un événement (ex. décision sur une commande), soit par une vérification périodique : écart de compteur/de caisse/de stock, versement incomplet ou manquant, stock bas, écart à la réception d'une commande, facture émise ou en retard, essai qui se termine (J-3) ou terminé, client suspendu, accès retiré, nouveau compte à valider, commande à valider, prix à valider. Les destinataires sont soit un événement ciblé (ex. l'auteur d'une commande), soit un ensemble de rôles du client (le plus souvent administrateur et directeur).

---

## 10. Règles métier transverses notables

### 10.1 Réconciliation des versements par période et par groupe de pôle
Un versement n'est pas forcément quotidien ni mono-pôle. La réconciliation compare, par groupe de pôle et par période couverte, la somme des recettes espèces (nette des dépenses pour le carburant) au montant effectivement versé. Un écart supérieur au seuil (1000 F) sur une période clôturée lève une alerte ; un surplus (plus versé que la recette nette) n'en est pas une.

### 10.2 Anti-coulage cuve
Réconciliation volumétrique entre deux jours consécutifs : cuve attendue = stock précédent − litres vendus retenus + livraisons reçues. Un écart significatif avec la cuve réellement déclarée lève une alerte de type fuite/vol potentiel.

### 10.3 Stock gaz/lubrifiant déclaré, jamais décrémenté à la vente
Le stock gaz/lubrifiant est déclaré chaque jour (comptage), jamais déduit automatiquement d'une vente. La consommation réelle est déduite de deux relevés déclarés consécutifs — une sortie négative calculée signale une entrée probablement oubliée.

### 10.4 Produits proposés, validation différée
Un produit absent du catalogue peut être créé immédiatement par la vendeuse (statut « en attente »), vendable tout de suite, mais n'intègre le catalogue officiel qu'après validation par un profil autorisé.

### 10.5 Prix de vente carburant toujours lu en direct
Quelle que soit la section de saisie (Essence, Gasoil, ou tout type additionnel), le prix de vente utilisé pour tous les contrôles de cohérence est systématiquement le prix **actuellement en vigueur** dans le catalogue — jamais une valeur figée ou ressaisie, afin qu'un changement de prix en cours de journée ne génère pas de faux écart.

---

## 11. Sécurité et confidentialité (renvoi)

Le modèle de sécurité (cloisonnement multi-tenant par Row Level Security, fonctions `SECURITY DEFINER` à vérification interne, gestion des secrets, authentification) est détaillé dans `SPECIFICATIONS_TECHNIQUES.md` (§7) et fait l'objet d'un plan de test dédié dans `PLAN_DE_TESTS.md`.

---

## 12. Limites connues et évolutions à prévoir

1. **Carburant multi-types** : relevés compteur, cuves et commandes fournisseur restent essence/gasoil uniquement (§6.2).
2. **Marge carburant uniforme** : un type additionnel suit la même marge au litre que le reste, pas encore de marge différenciée par type.
3. **Langue d'interface** : français uniquement, y compris pour les clients hors Bénin (phase D du plan multi-pays non engagée).
4. **Export/OCR** : la vérification OCR des bordereaux dépend d'un déploiement d'Edge Function avec clé d'API active ; son indisponibilité est signalée explicitement, jamais silencieuse.

---

*Fin du document. Toute évolution fonctionnelle significative (nouveau module, nouvelle règle métier, nouvelle permission) doit être répercutée ici.*
