# Conception multi-pays et back-office partenaire — Audit Phase 0

**Statut** : Phase 0 (audit, lecture seule) de `docs/PLAN_MULTI_PAYS_PARTENAIRE.md`, exécutée le 2026-12-07. Aucun fichier de code modifié. Tout ce qui suit est vérifié directement contre le code et la base de production (lecture seule) — pas reconstitué de mémoire.

**À l'utilisateur** : ce chantier est plus gros que ce que le plan laissait supposer sur un point précis — trois tables de configuration globale (`settings`, `plateforme_reglages`, `vitrine_contenu`) sont des **singletons `id=1`**, pas seulement `organisations.pays` en texte libre. Détail en §1. Le reste confirme et affine le plan sans le remettre en cause.

---

## 1. Inventaire — ce qui dépend aujourd'hui du Bénin ou est global par construction

### 1.1 « ANM » codé en dur (déjà repéré dans le plan — confirmé exact)

- `src/pages/Inspections.jsx:31` — `const ORGANISME_OPTIONS = ['ANM', 'Bénin Pétro', 'Autre']`
- `src/pages/Inspections.jsx:177` — texte d'aide « Contrôle inopiné (ANM, Bénin Pétro…) »
- `src/pages/Inspections.jsx:363` — valeur par défaut `organisme: 'ANM'`
- `src/App.jsx:52` — commentaire mentionnant « contrôles ANM » (pas un libellé affiché, sans impact fonctionnel)
- `src/pages/AuditLog.jsx:12` — libellé de type d'entité `inspections: 'Contrôle ANM'` dans le journal d'audit

Aucune colonne `organisme` dans `settings` ni `organisations` : ce champ n'est même pas configurable par client aujourd'hui, encore moins par pays. Périmètre conforme à ce que le plan annonçait.

### 1.2 Trois tables de configuration globale en singleton `id=1` — **finding principal de cette Phase 0**

Le plan ne mentionnait que `organisations.pays` (texte libre, par organisation). En creusant les tables administrées depuis le back-office, **trois tables distinctes portent une contrainte `CHECK (id = 1)` et n'ont donc qu'une seule ligne pour toute la plateforme** :

| Table | Contenu concerné par le pays | Policy d'écriture actuelle |
|---|---|---|
| `settings` | `essence_pv/pa`, `gasoil_pv/pa`, `taux_superette`, `marge_unitaire`, etc. — *mais celle-ci a en réalité une ligne par organisation (`organisation_id`), le `id=1` constant sur chaque ligne est un piège séparé déjà documenté dans `docs/PLAN_DETTE_TECHNIQUE.md` Lot 2, pas un singleton global.* | — |
| **`plateforme_reglages`** | `raison_sociale`, `adresse`, `telephone`, `email`, `rccm`, `ifu`, `coordonnees_bancaires` (= exactement le groupe « Légal » du référentiel pays), **`taux_tva`** (= « Monnaie et fiscalité »), `prefixe_facture` (= numérotation par pays), `telephone_assistance`/`whatsapp_assistance`/`horaires_assistance` (= groupe « Support »), `essai_jours`/`essai_formule`/`suspendre_fin_essai` (= groupe « Commercial », durée/offre d'essai) | `agent_can('reglages')` — un seul agent avec cette permission modifie TOUT pour TOUS les pays aujourd'hui |
| **`vitrine_contenu`** | `raison_sociale`, `forme_juridique`, `capital_social`, `siege_social`, `rccm_siret`, `tva_intracom`, `directeur_publication` (mentions légales du site), `email_contact`/`telephone_contact`/`whatsapp_contact`, plus tout le contenu éditorial (photos, avis clients) | `is_platform_admin()` — **super administrateur seul**, personne d'autre ne peut écrire, pas même le rôle `admin` actuel |

**Conséquence sur la conception proposée** : le plan dit « étendre les policies des tables back-office » comme s'il s'agissait d'ajouter une clause de filtre. Pour `plateforme_reglages` et `vitrine_contenu`, ce n'est pas suffisant — **il n'existe qu'une seule ligne**, donc il n'y a rien à « filtrer par pays », il faut **éclater chacune en une table par pays** (ou ajouter une colonne `pays_code` et une ligne par pays, la ligne Bénin actuelle devenant la ligne `BJ`). C'est cohérent avec la table `pays` déjà prévue dans le plan, mais c'est un travail de migration de données réel (reprendre la ligne unique existante comme valeurs par défaut de `BJ`), pas une simple extension de policy RLS. Point à traiter explicitement dans le Lot 1 (référentiel pays) et le Lot 2 (prix et paramètres), pas dans le Lot 4 (cloisonnement back-office) où le plan le laissait implicitement.

`vitrine_contenu` pose une difficulté supplémentaire : ses policies ne distinguent aujourd'hui aucune notion de scope — même un `admin` (non `super_admin`) ne peut pas y écrire. Donner à un `partenaire_admin` le droit d'écrire sur SA ligne de `vitrine_contenu` (ou SA future table `vitrine_contenu_pays`) sans toucher au verrou `is_platform_admin()` existant (règle absolue 6 du plan) demande une policy entièrement nouvelle, pas une extension de celle qui existe.

### 1.3 Contacts/téléphone — gabarit Bénin, pas un blocage dur

`src/admin/Reglages.jsx` et `src/pages/Assistance.jsx` utilisent `placeholder="+229 …"` sur les champs téléphone/WhatsApp — c'est un indice visuel, pas une validation : rien n'empêche de saisir un numéro étranger aujourd'hui. Sévérité basse, mais à corriger en même temps que le Lot 2 (le placeholder pourrait refléter l'indicatif du pays une fois `pays.indicatif_telephonique` disponible).

### 1.4 Ce qui est déjà correctement générique (pas de correction nécessaire)

- Le sélecteur « Mode de paiement » (`Clients.jsx`, `Compta.jsx`) propose `['Mobile Money', 'Virement', 'Espèces', 'Chèque']` — déjà neutre, aucun opérateur codé en dur.
- `stations.mobile_money_operateurs` est un tableau de texte libre saisi par le client (`ex : MoMo, Moov, Celtiis` n'est qu'un exemple de placeholder) — déjà flexible par station, aucune correction nécessaire.
- `organisations.pays`/`devise_symbole`/`taux_impot_resultat` et `demo_requests.pays` fonctionnent déjà comme décrit dans le plan.

## 2. Les 8 fonctions `bo_*` — analyse fonction par fonction (pas uniforme, contrairement à ce que le plan supposait)

Le plan les traitait comme un lot homogène (« ajouter `agent_pays_visible` sans dupliquer `agent_scope_visible` »). En lisant chaque définition réelle (`pg_get_functiondef`), elles se répartissent en **trois groupes très différents** :

### 2.1 Groupe A — extension directe et uniforme (le cas que le plan avait en tête)

`bo_activite`, `bo_resultat_organisations`, `bo_stations`, `bo_supervision` ont toutes la même forme : un `join organisations o` (ou `join stations s join organisations o`) filtré par `where agent_scope_visible(o.apporte_par)` — parfois répété plusieurs fois dans la même fonction (`bo_activite` l'a 3 fois, dans 3 sous-requêtes distinctes). Pour ces quatre fonctions, ajouter `and agent_pays_visible(o.pays_code)` à chaque occurrence est exactement ce que le plan décrit — mécanique, à condition de ne pas en oublier une occurrence (`bo_activite` notamment).

`bo_supervision` a un avantage : elle sélectionne déjà `o.pays` dans sa liste de colonnes (construit cette session) — lui ajouter `o.pays_code` est immédiat.

### 2.2 Groupe B — pas de filtre de portée aujourd'hui, à ajouter en entier (plus gros que prévu)

`bo_mrr_mensuel(p_mois)` lit directement `from factures f where f.statut in (...) and f.date_emission >= ...` — **aucune jointure vers `organisations`, aucun appel à `agent_scope_visible` du tout**. Un commercial avec seulement la permission `supervision` voit donc déjà, aujourd'hui, le MRR total de toute la plateforme, pas seulement son portefeuille — un écart pré-existant par rapport au modèle de scope, indépendant du pays. Pour ce chantier, il faut : joindre `factures` à `organisations`, puis ajouter À LA FOIS `agent_scope_visible` (qui manque) ET `agent_pays_visible` (le nouveau filtre) — deux ajouts, pas un.

### 2.3 Groupe C — concernent des agents, pas des clients : la notion de « pays » ne s'y applique pas de la même façon

`bo_agents()` liste `profiles where plateforme_role is not null` — **tous les agents de la plateforme**, sans distinction. `bo_commerciaux()` liste spécifiquement `profiles where plateforme_role = 'commercial'`. `bo_performance_commerciale()` calcule la performance des agents `plateforme_role = 'commercial'` via `apporte_par`.

Ces trois fonctions ne lisent jamais `organisations.pays` : leur filtre naturel serait sur le PAYS DE L'AGENT LUI-MÊME (via la future table `agent_pays`), pas sur le pays d'une organisation cliente. Et surtout : **`commercial` est un rôle distinct des futurs `partenaire_commercial`/`partenaire_admin`/`partenaire_support`** proposés par le plan. Si un partenaire n'a jamais le rôle `commercial` au sens actuel, ces trois fonctions ne lui sont probablement jamais exposées — la question à trancher en Phase 0 n'est pas « comment les filtrer par pays » mais **« le partenaire a-t-il besoin d'un équivalent de `bo_performance_commerciale` pour suivre SES propres `partenaire_commercial` », et si oui, est-ce une nouvelle fonction dédiée plutôt qu'une extension de celle-ci** (qui resterait réservée à PumpIT et aux commerciaux directs). Le plan ne tranche pas cette question ; elle est listée en §6 (questions ouvertes).

## 3. Policies RLS des tables candidates — état réel (confirmé par `pg_policies`)

| Table | Policy de lecture agent | Policy d'écriture agent | Filtre de portée existant |
|---|---|---|---|
| `organisations` | `id = my_organisation_id() OR agent_scope_visible(apporte_par)` | `agent_can('clients') AND agent_scope_visible(apporte_par)` | **Oui** — seule table des 6 à avoir déjà `agent_scope_visible` |
| `factures` | `is_platform_admin() OR (organisation = la sienne ET permission finance)` | `agent_can('facturation')` seul | **Non, aucun scope sur l'écriture** |
| `demo_requests` | `agent_can('demos')` seul | idem | **Non** |
| `assistance_demandes` | `agent_can('assistance') OR (sa propre organisation)` | — (pas de policy d'écriture agent dédiée au-delà du `select`) | **Non** sur la branche `agent_can('assistance')` |
| `assistance_messages` | dérivée de `assistance_demandes` (même logique) | — | **Non** |
| `vitrine_contenu` | `true` (lecture publique, `anon` inclus) | `is_platform_admin()` seul | **Sans objet** (singleton, voir §1.2) |

**Conséquence** : contrairement à ce que suggérait le plan (« le filtre s'ajoute à `agent_scope_visible`, il ne le remplace pas »), **seule `organisations` a aujourd'hui un `agent_scope_visible` à côté duquel ajouter `agent_pays_visible`.** Pour `factures`, `demo_requests`, `assistance_demandes` et `assistance_messages`, le filtre pays sera le **premier** mécanisme de portée introduit sur l'écriture de ces tables — à concevoir avec soin pour ne pas, au passage, élargir par erreur ce qu'un `support`/`comptable`/`commercial` PumpIT actuel peut déjà faire (règle 4 : zéro changement de comportement non demandé pour les rôles existants). Le test de non-régression le plus important du Lot 4 est donc : « un `support` ou `comptable` actuel garde exactement le même accès qu'avant, sur toutes ces tables, après l'ajout du filtre pays ».

## 4. Edge Functions — liste complète confirmée (6, pas une estimation)

`supabase/functions/` contient exactement : `admin-create-agent`, `admin-update-email`, `export-financier-mensuel`, `notification-poller`, `ocr-bordereau`, `send-notification`.

- **`admin-create-agent`** : vérifie `agent_can('agents')` côté serveur — concerné au premier chef (Lot 5, règle 10) : doit refuser la création d'un rôle non-partenaire ou hors des pays de l'appelant partenaire.
- **`admin-update-email`** : vérifie `is_admin()` — **c'est le `is_admin()` FRONTOFFICE** (administrateur d'une organisation client modifiant l'e-mail d'un membre de SA PROPRE équipe), pas une fonction back-office. **Hors périmètre de ce chantier**, le plan n'avait pas à la lister et ne l'avait d'ailleurs pas fait — confirmé non concernée.
- **`export-financier-mensuel`** : appelée uniquement par le cron (`service_role`), boucle sur toutes les organisations par directeur. Pas d'agent qui l'invoque directement, donc pas de filtre pays à ajouter sur l'autorisation elle-même ; en revanche, une fois les factures/paramètres par pays en place, cette fonction doit lire la bonne devise/le bon émetteur par organisation — à vérifier au Lot 2, pas au Lot 4.
- **`notification-poller`** : cron, `service_role` uniquement, pas concernée par le filtre pays.
- **`ocr-bordereau`** : à vérifier plus en détail en Lot 4 (non approfondi dans cette Phase 0, contrôle d'accès présent mais nature exacte non confirmée ici) — risque faible a priori (traite un bordereau d'une station déjà déterminée par son contexte d'appel).
- **`send-notification`** : vérifie `agent_can('notifications')` — à vérifier en Lot 4 si un partenaire pourrait un jour avoir cette permission ; si oui, elle devra être limitée à ses pays.

## 5. Schéma proposé — précisions après lecture du schéma réel

Le schéma du plan (`pays`, `organisations.pays_code`, `formules_prix_pays`, `agent_pays`) reste valide. Compléments :

```sql
-- Nouvelle table de référence
create table pays (
  code text primary key,                 -- 'BJ', 'BF', 'NE'
  nom text not null,
  statut text not null default 'en_preparation' check (statut in ('actif','en_preparation','inactif')),
  fuseau_horaire text,
  indicatif_telephonique text,
  devise_symbole text not null default 'F',
  taux_tva numeric not null default 0,
  taux_impot_resultat_defaut numeric not null default 0.001,
  essai_jours integer not null default 30,
  essai_formule text references formules(key),
  frais_mise_en_service numeric default 0,
  -- planchers : une ligne par (pays, formule) est plus propre qu'un jsonb ici,
  -- voir formules_prix_pays plus bas, qui porte aussi le plancher
  support jsonb not null default '{}',     -- {telephone, whatsapp, email, horaires}
  paiement jsonb not null default '[]',    -- moyens de paiement acceptés
  legal jsonb not null default '{}',       -- {raison_sociale, rccm, ifu, adresse, cgu_url}
  organisme_controle text,                 -- remplace "ANM" en dur
  partenaire_id uuid references profiles(id),  -- null = direct PumpIT
  redevance_station_mensuelle numeric default 0,
  created_at timestamptz not null default now()
);

alter table organisations add column pays_code text references pays(code);
-- migration : update organisations set pays_code = 'BJ' where pays = 'Bénin' (ou mapping équivalent)
-- organisations.pays reste en lecture seule une version, cf. règle 4

create table formules_prix_pays (
  formule text not null references formules(key),
  pays_code text not null references pays(code),
  prix_mensuel numeric not null,
  prix_annuel numeric,
  plancher_mensuel numeric not null,       -- fixé par PumpIT, jamais modifiable par le partenaire
  promo_mensuel numeric, promo_annuel numeric, promo_debut date, promo_fin date,
  primary key (formule, pays_code)
);
-- contrainte à ajouter : trigger refusant un update de prix_mensuel < plancher_mensuel
-- quand l'appelant n'a pas is_platform_admin()

create table agent_pays (
  agent_id uuid not null references profiles(id),
  pays_code text not null references pays(code),
  primary key (agent_id, pays_code)
);
```

Pour `plateforme_reglages` et `vitrine_contenu` (§1.2) : **tranché — extension in-place**. Ajout d'une colonne `pays_code` et transformation de la contrainte `id = 1` en `primary key (pays_code)` — la ligne Bénin actuelle devient la première ligne `BJ`, remplie avec les valeurs déjà en place (règle 4 : zéro changement pour Beaurivage/Vedoko). Pas de nouvelles tables séparées.

`agent_pays_visible(p_pays_code)` — squelette cohérent avec `agent_scope_visible` :

```sql
create or replace function agent_pays_visible(p_pays_code text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select
    case
      when is_platform_admin() then true   -- super_admin et admin : tous les pays
      when (select plateforme_role from profiles where id = auth.uid()) not like 'partenaire_%' then true
      else exists (select 1 from agent_pays ap where ap.agent_id = auth.uid() and ap.pays_code = p_pays_code)
    end
$$;
```

*(Esquisse pour la discussion de Phase 0 — pas encore testée ni écrite comme migration ; à valider puis implémenter au Lot 4 avec la méthode de test SQL habituelle du projet.)*

## 6. Matrice des droits (rôle × écran × action)

| Écran / action | super_admin | admin | commercial | support | comptable | partenaire_admin | partenaire_commercial | partenaire_support |
|---|---|---|---|---|---|---|---|---|
| Supervision/Statistiques | Tous pays | Tous pays | Son portefeuille, tous pays confondus (inchangé) | — | — | Ses pays | Ses pays (lecture) | — |
| Clients (créer/éditer) | Tous pays | Tous pays | Les siens, tous pays (inchangé) | Ouverture tracée (`ouvrir_client`), tous pays (inchangé) | — | Ses pays | Ses pays | Ouverture tracée, ses pays |
| Paramètres pays (prix, promo, contacts, vitrine) | Tous pays | Tous pays | — | — | — | Son pays, au-dessus du plancher | — | — |
| Planchers, redevances, contenu des offres (`formules`) | Oui | Oui | — | — | — | **Jamais** | **Jamais** | **Jamais** |
| Rôles plateforme, réglages globaux | Oui | Oui | — | — | — | **Jamais** | **Jamais** | **Jamais** |
| Demandes de démo | Tous pays | Tous pays | Les siennes | — | — | Ses pays | Ses pays | — |
| Assistance | Tous pays | Tous pays | — | Tous pays (inchangé) | — | Ses pays | — | Ses pays, tracé |
| Factures | Tous pays | Tous pays | — | — | Tous pays (inchangé) | Ses clients, émises en son nom | — | — |
| Équipe (créer un agent) | Tout rôle, tout pays | Tout rôle, tout pays | — | — | — | `partenaire_*` sur ses pays seulement | — | — |
| Suivi des redevances | Tous pays | Tous pays | — | — | — | Ses pays, lecture seule | — | — |

Les colonnes `commercial`/`support`/`comptable` sont marquées « inchangé » là où aucune évolution n'est demandée par le plan — à vérifier par un test de non-régression explicite au Lot 4 (§3), pas supposé.

## 7. Risques et questions ouvertes

1. **`plateforme_reglages` et `vitrine_contenu` sont des singletons, pas des tables par organisation** — ce n'est pas qu'une extension de policy, c'est une migration de données réelle. À planifier explicitement dans les Lots 1-2, pas découvert en cours de Lot 4. *(Risque Haute, effort M, pas dans le plan initial.)*
2. **`bo_mrr_mensuel` n'a aucun filtre de portée aujourd'hui** (ni `agent_scope_visible`, ni pays) — un écart pré-existant, indépendant de ce chantier mais à corriger en même temps puisqu'on touche cette fonction. *(Risque Moyenne, effort S — mais changement de comportement pour les commerciaux existants à annoncer et tester explicitement, règle 4.)*
3. **`bo_agents`, `bo_commerciaux`, `bo_performance_commerciale` concernent le rôle `commercial`, distinct des rôles `partenaire_*`** — faut-il de nouvelles fonctions dédiées à la performance d'un partenaire sur SON équipe, plutôt que d'étendre celles-ci ? Question ouverte à trancher par l'utilisateur avant le Lot 4/5.
4. **`factures`, `demo_requests`, `assistance_demandes`, `assistance_messages` n'ont aujourd'hui aucun filtre de portée** sur leur policy d'écriture agent — le filtre pays y sera le premier mécanisme de cloisonnement introduit, avec un risque de régression plus élevé que prévu si mal testé (un `support`/`comptable` actuel ne doit RIEN perdre). *(Risque Haute sur ces 4 tables, à cause de l'absence de filet existant à réutiliser.)*
5. **Placeholders téléphone `+229` codés en dur** (`Reglages.jsx`, `Assistance.jsx`) — cosmétique, effort S, à corriger en Lot 2 une fois `pays.indicatif_telephonique` disponible.
6. **`ocr-bordereau`** n'a pas été vérifiée en détail dans cette Phase 0 (contrôle d'accès présent mais nature exacte non confirmée) — à faire en Lot 4 avant d'y toucher.
7. ~~**Décision structurelle à prendre avant le Lot 1**~~ **Tranché par l'utilisateur** : extension in-place (ajout d'une colonne `pays_code`, contrainte `id = 1` remplacée par `primary key (pays_code)`, ligne Bénin existante devenant la ligne `BJ`) — pas de nouvelles tables séparées. Les deux tables gardent leur nom ; impact front limité aux 6 fichiers qui les référencent déjà (`src/lib/plateforme.js`, `src/admin/Reglages.jsx`, `src/admin/Activite.jsx`, `src/lib/auth.jsx` dans pumpit-app ; `src/lib/contenu.jsx`, `src/lib/supabase.js` dans pumpit-vitrine) — remplacer `.eq('id', 1)` par `.eq('pays_code', paysCourant)`, pas de renommage de table.
