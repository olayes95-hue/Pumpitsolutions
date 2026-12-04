# Spécifications techniques — PumpIT Pro

> Document de référence pour l'onboarding d'un ingénieur backend/infra. Rédigé à partir de la
> lecture du code source réel (`/Users/olaitany/Downloads/pumpit-app`) et de la base Supabase de
> production. Remplace entièrement la version précédente (obsolète : décrivait une application
> mono-tenant, mono-station, schéma jusqu'à v33 — l'application est aujourd'hui multi-tenant,
> multi-pays, avec 184 migrations et un back-office complet).
>
> - **Version applicative** : `2.0.0` (`package.json`)
> - **État du schéma** : migrations `supabase/migration_v2.sql` → `migration_v183_carburant_saisie_extra.sql`
> - **Domaine métier** : SaaS multi-tenant de pilotage de stations-service (carburant, gaz, lubrifiant, supérette) — saisie quotidienne, anti-fraude, finance, prévision, back-office commercial.
> - **Langue de l'UI** : français. Devise : paramétrable par client (`organisations.devise_symbole`, défaut F/FCFA), pays paramétrable (défaut Bénin).
> - **Environnements** : production (`pro.pumpits.fr`, projet Supabase `zawfqppfnxeukdzcczet`) et staging (projet Supabase `evjzbereanzjjcvskktw`, déploiement automatique à chaque push), bases Postgres totalement séparées. Site vitrine compagnon : `pumpits.fr` (dépôt séparé `pumpit-vitrine`, même base Supabase que la production, lecture uniquement sur quelques tables publiques).

---

## 1. Vue d'ensemble de l'architecture

PumpIT Pro est une **SPA React** servie en statique, adossée à un **BaaS Supabase**. Il n'y a pas
de serveur applicatif persistant : la logique métier dure (qui peut lire/écrire quoi, calculs
financiers, anti-fraude) est portée par **Postgres** (tables, vues, fonctions PL/pgSQL
`SECURITY DEFINER`, triggers, Row Level Security) ; les opérations qui nécessitent des privilèges
que le navigateur ne doit jamais détenir (créer un compte Auth, envoyer un e-mail, lire un
secret, agir avec la clé `service_role`) passent par une poignée d'**Edge Functions** (Deno),
appelées explicitement depuis le front via `supabase.functions.invoke(...)`. Un job **pg_cron**
déclenche les tâches planifiées (relances, export mensuel).

```
┌────────────────────────────────────────────────────────────────────────┐
│  NAVIGATEUR (mobile-first)                                              │
│  React 18 + Vite + react-router-dom (routes lazy) + Recharts           │
│                                                                          │
│  Contextes : AuthProvider (session, profil, rôle, organisation, offre) │
│              StationProvider (station courante) · OffreProvider        │
│                                                                          │
│  supabase-js (clé ANON publique) ──┐                                   │
│    • Auth (email/mot de passe, recovery)                                │
│    • PostgREST (tables + vues, filtrées par RLS)                        │
│    • Storage (bucket privé "bordereaux", URLs signées)                  │
│    • functions.invoke(...)                                             │
└──────────────┬───────────────────────────────────┬─────────────────────┘
               │ HTTPS + JWT utilisateur            │ HTTPS + JWT (anon/auth/service_role)
               ▼                                    ▼
┌────────────────────────────────────┐   ┌─────────────────────────────────────┐
│  SUPABASE — PROJET PRODUCTION      │   │  Edge Functions (Deno, 6)            │
│  (zawfqppfnxeukdzcczet)            │   │  • ocr-bordereau                     │
│  • ~55 tables + ~45 vues           │   │  • admin-update-email                │
│  • Fonctions SECURITY DEFINER      │   │  • admin-create-agent                │
│    (is_admin, agent_can,           │   │  • send-notification                 │
│     current_org_id, …)             │   │  • notification-poller               │
│  • RLS sur toutes les tables       │   │  • export-financier-mensuel          │
│    métier (permissive + une        │   └──────────────┬────────────────────────┘
│    policy RESTRICTIVE tenant_      │                  │ Brevo (e-mail), Anthropic Vision (OCR)
│    isolation par table)            │                  ▼
│  • pg_cron : notification-poller   │   ┌─────────────────────────────────────┐
│    toutes les 15 min, export        │   │  Services externes                 │
│    mensuel le 1er du mois           │   │  Brevo (transactionnel), API        │
│  • Storage : bucket privé           │   │  Anthropic (lecture de bordereau)   │
│    "bordereaux"                    │   └─────────────────────────────────────┘
└─────────────────────────────────────┘

Hébergement front : Vercel.
  • pumpit-app  (pro.pumpits.fr)     — déploiement AUTOMATIQUE à chaque push sur `main`.
  • pumpit-vitrine (pumpits.fr)      — déploiement manuel (`vercel --prod --yes`).
Deux branches Git suivies : `main` (production) et `staging` (pré-production, même code,
pointe vers le projet Supabase staging via ses propres variables d'environnement Vercel).
```

### Principes structurants

1. **Pas de backend applicatif.** Le navigateur écrit directement dans Postgres via PostgREST,
   avec la clé `anon` publique embarquée dans le bundle. Toute la sécurité repose sur le RLS :
   la clé `anon` n'ouvre que ce que les policies autorisent pour le JWT courant.
2. **Multi-tenant par construction.** Chaque client payant est une `organisations`. Toutes les
   tables métier portent, directement ou par jointure, un `organisation_id`, et une policy
   **RESTRICTIVE** `tenant_isolation` (voir §4) empêche structurellement une fuite croisée,
   indépendamment des autres policies permissives de la table.
3. **Deux populations d'utilisateurs, deux systèmes de rôles indépendants** :
   - le **front-office** : les comptes d'un client (`profiles.role` : admin, directeur, gérant,
     comptable, pompiste, vendeuse, ou tout rôle créé depuis l'écran Rôles) ;
   - le **back-office PumpIT** (`profiles.plateforme_role` : super_admin, admin, commercial,
     support, comptable) — l'équipe PumpIT elle-même, qui gère tous les clients depuis `/admin`.
   Un compte peut cumuler les deux (un agent commercial réellement employé d'une station cliente,
   par exemple), cas explicitement géré (voir §4).
4. **Les fonctions SQL sensibles ne font jamais confiance au seul `GRANT EXECUTE`.** Toute
   fonction `SECURITY DEFINER` qui lit/écrit au-delà de ce que le RLS autoriserait normalement
   (ex. : lire tous les clients depuis le back-office) **vérifie elle-même la permission de
   l'appelant en première ligne** (`if not agent_can('supervision') then raise exception …`),
   avant toute lecture. C'est une défense en profondeur délibérée : le `GRANT`/`REVOKE` seul ne
   suffit jamais à protéger une fonction `SECURITY DEFINER`.
5. **Les migrations SQL ne sont jamais appliquées automatiquement.** Chaque fichier
   `supabase/migration_v<NN>_<sujet>.sql` est testé manuellement sur la base **staging** (avec
   des transactions de test simulant un JWT, toujours annulées par `rollback`), puis appliqué à
   la main sur la base **production** une fois validé — jamais l'inverse. Convention stricte :
   idempotence (`create or replace`, `add column if not exists`, `drop function if exists` avant
   un changement de signature), et vérification de non-régression sur les vues critiques
   (comparaison du résultat avant/après sur les vraies données de production).

---

## 2. Stack technique

| Composant | Détail |
|---|---|
| Framework UI | React 18.3 (`react-dom` 18.3), pas de TypeScript côté front (JS pur + JSX) |
| Bundler | Vite 5.4 (`@vitejs/plugin-react`), config minimale — le découpage en chunks vient uniquement des `import()` dynamiques (`React.lazy`) par route |
| Routage | `react-router-dom` 6.26, routes protégées par rôle/permission |
| Graphiques | `recharts` 2.12 |
| Icônes | `lucide-react` (via un registre explicite `Icon.jsx` — un nom absent du registre rend silencieusement `null`, sans erreur) |
| Polices | `@fontsource/outfit` (titres/chiffres), `@fontsource/rubik` (UI) — chargées en self-hosted, pas de CDN Google Fonts |
| Backend | Supabase (Postgres managé + Auth + PostgREST + Storage + Edge Functions Deno + pg_cron) |
| Client Supabase | `@supabase/supabase-js` 2.45 |
| Tests | Vitest 2.1 + `@testing-library/react` + jsdom (voir `docs/PLAN_DE_TESTS.md`) |
| Hébergement front | Vercel (deux projets : `pumpit-app`, `pumpit_vitrine`) |
| IA | Anthropic Vision (OCR des bordereaux de versement, dans l'Edge Function `ocr-bordereau`) |
| E-mail transactionnel | Brevo (notifications, via l'Edge Function `send-notification`) |

`package.json` : `"type": "module"` (ESM). Scripts : `dev`, `build` (→ `dist/`), `preview`,
`test` (watch), `test:run` (CI). `vercel.json` : rewrite SPA (`/(.*) → /index.html`).

---

## 3. Structure du dépôt

```
pumpit-app/
├── src/
│   ├── main.jsx            # bootstrap : BrowserRouter > AuthProvider > App
│   ├── App.jsx             # Shell, routes lazy, garde-fous de rôle/permission (commodité UX —
│   │                       #   la vraie protection reste le RLS côté base)
│   ├── lib/
│   │   ├── supabase.js     # createClient(anon) + edgeErrorMessage() (lit error.context, le SDK
│   │   │                   #   masque sinon le vrai message d'erreur d'une Edge Function)
│   │   ├── auth.jsx        # AuthProvider/useAuth — session, profil, rôle front-office ET
│   │   │                   #   back-office, organisation, offre/abonnement, permissions
│   │   ├── station.jsx     # StationProvider/useStation — station courante (scoping)
│   │   ├── offre.jsx       # useOffre() — fonctions incluses dans l'offre, PAR STATION
│   │   ├── formules.js     # calcul de l'état d'abonnement (essai, suspendu, etc.)
│   │   ├── plateforme.js   # réglages globaux lus par le back-office
│   │   ├── format.js       # fcfa()/numFR()/frDate()/today() — fcfa() lit un symbole de
│   │   │                   #   devise mutable au niveau module (setDeviseSymbole), pas un
│   │   │                   #   paramètre par appel, pour éviter de le faire traverser ~100 sites
│   │   ├── bankImport.js, csv.js, image.js, password.js, orderReception.js, pendingRawPhotos.js
│   ├── pages/               # écrans FRONT-OFFICE (client), 22 fichiers, tous en lazy loading
│   ├── admin/                # écrans BACK-OFFICE PumpIT (/admin/*), 11 fichiers
│   ├── ds/pumpit/            # design system interne (voir §9)
│   └── components/
│
├── supabase/
│   ├── migration_v2.sql … migration_v183_carburant_saisie_extra.sql   # 184 fichiers, croissants
│   └── functions/            # 6 Edge Functions Deno (voir §6)
│
├── tests/                    # Vitest (voir docs/PLAN_DE_TESTS.md)
├── docs/                      # ce document, SPECIFICATIONS_FONCTIONNELLES.md, PLAN_DE_TESTS.md,
│                               #   PLAN_COMMERCIAL.md
├── STAGING.md                 # environnement de pré-production
└── dist/                      # build de production (généré)
```

---

## 4. Authentification, rôles et sécurité

### 4.1 Authentification

Supabase Auth, email + mot de passe (`supabase.auth.signInWithPassword/signUp/signOut`). Deux
subtilités notables dans `lib/auth.jsx` :

- **Pas de `lock` personnalisé** passé à `createClient` : un verrou custom ferait retomber le SDK
  sur un chemin de verrouillage déprécié qui enveloppe chaque opération d'auth — testé en
  production, cause un blocage total indéfini de l'app. Le SDK actuel gère déjà le rafraîchissement
  de jeton sans ce verrou (chemin « lockless »).
- **`onAuthStateChange` ne doit jamais attendre un appel réseau de façon synchrone** : le SDK
  invoque ce callback depuis l'intérieur de son verrou interne de rafraîchissement de jeton ;
  y faire un `await` direct sur une requête Supabase peut geler tout appel concurrent (deadlock
  déjà observé). Le chargement du profil est donc repoussé dans un `setTimeout(…, 0)`.
- **Distinction « connexion réelle » vs « resynchronisation silencieuse »** (retour d'onglet,
  rafraîchissement de jeton) : seule une vraie nouvelle connexion écrit dans `connexions_log`
  (table lue par le journal de connexions du back-office) — sinon ce journal se remplirait
  d'entrées qui ne sont pas de vraies connexions.
- **Récupération de mot de passe** : le lien envoyé par e-mail établit une session Supabase
  d'état `PASSWORD_RECOVERY` avant même que l'utilisateur choisisse un nouveau mot de passe ;
  un drapeau `recovery` dédié empêche `App.jsx` d'afficher l'application complète pendant cette
  fenêtre. `resetPasswordForEmail` et les liens générés côté admin (`admin-create-agent`) pointent
  explicitement vers l'origine de l'app (jamais l'URL par défaut du projet Supabase, qui est
  incompréhensible pour l'utilisateur final).

### 4.2 Deux systèmes de rôles

| | Front-office (client) | Back-office (équipe PumpIT) |
|---|---|---|
| Colonne | `profiles.role` | `profiles.plateforme_role` |
| Catalogue | table `roles` (admin, directeur, gérant dit « Chef de piste », comptable, pompiste, vendeuse, + rôles créés librement) | table `plateforme_roles` (super_admin, admin, commercial, support, comptable) |
| Permissions | table `role_permissions` (clé rôle × clé permission), chargée en entier au login | tableau `permissions text[]` directement sur `plateforme_roles` |
| Vérif. côté front | `can(permission)` (`useAuth()`) | `agentCan(permission)` |
| Vérif. côté base | `is_admin()` (littéral `role='admin'`, jamais la matrice) | `agent_can(permission)`, `is_platform_admin()` (littéral `plateforme_role='super_admin'`) |
| Portée | une seule organisation (la sienne) | toutes les organisations, scope restreignable pour `commercial` (`agent_scope_visible`, voir §4.4) |

`is_admin()` et `is_platform_admin()` sont **volontairement câblées en dur** sur une valeur
littérale plutôt que sur la matrice de permissions : elles gardent l'accès aux écrans les plus
sensibles (gestion des rôles eux-mêmes, facturation, réglages plateforme) et ne doivent **jamais**
pouvoir être contournées en modifiant une ligne de `role_permissions`/`plateforme_roles`. Le rôle
back-office `admin` (dérivé de `super_admin`, permissions copiées) ne peut donc par construction
jamais atteindre ce que seul `is_platform_admin()` protège.

Un compte peut cumuler un `plateforme_role` ET être réellement membre de l'équipe d'une station
cliente (cas réel : un agent commercial aussi salarié d'un client) — géré par une exception
explicite (`membre_equipe_malgre_agent`) plutôt que par le comportement par défaut (un agent
PumpIT n'apparaît normalement jamais dans l'équipe d'un client, y compris quand il est aussi
`super_admin`).

### 4.3 Multi-tenant : `organisations` et `current_org_id()`

```sql
create function public.current_org_id() returns bigint language sql stable security definer as $$
  select p.organisation_id
  from public.profiles p join public.organisations o on o.id = p.organisation_id
  where p.id = auth.uid()
    and (p.plateforme_role is not null or (p.approved and public.organisation_accessible(o)));
$$;
```

Point clé : `current_org_id()` renvoie **NULL** — donc aucune donnée tenant — dès qu'un compte
client n'est pas encore approuvé, ou que son organisation n'est plus accessible
(`organisation_accessible`, ci-dessous). Un agent PumpIT (`plateforme_role` non nul) n'est jamais
bloqué par cette condition.

```sql
create function public.organisation_accessible(o organisations) returns boolean … as $$
  select o.statut = 'actif'
     and (o.essai_jusqu_au is null
          or o.essai_jusqu_au >= current_date
          or coalesce(o.abonnement_jusqu_au >= current_date, false)
          or not coalesce((select suspendre_fin_essai from plateforme_reglages where id=1), true));
$$;
```

Un client dont l'essai est fini et l'abonnement non renouvelé perd donc l'accès à **toutes** ses
données (coupure au niveau RLS, pas seulement une bannière front) — sauf si le réglage global
`suspendre_fin_essai` est désactivé.

Chaque table métier porte une policy **RESTRICTIVE** (jamais permissive — une RESTRICTIVE
s'applique en ET avec toutes les autres policies de la table, elle ne peut donc jamais être
contournée par une policy permissive mal écrite) :

```sql
create policy tenant_isolation on <table> as restrictive for all
  using (organisation_id = current_org_id()) with check (organisation_id = current_org_id());
```

Pour une table sans colonne `organisation_id` propre (ex. `station_machines`, qui ne porte que
`station_id`), la convention du projet est quand même d'ajouter une colonne `organisation_id`
dédiée (défaut `current_org_id()`) plutôt que de dériver l'isolation par une jointure — plus
simple à auditer, cohérent avec le reste du schéma.

### 4.4 Visibilité restreinte pour un commercial

```sql
create function public.agent_scope_visible(p_apporte_par uuid) returns boolean … as $$
  select case
    when agent_can('agents') then true
    when (select plateforme_role from profiles where id=auth.uid()) is distinct from 'commercial' then true
    else p_apporte_par = auth.uid()
  end
$$;
```

Un agent avec le rôle back-office `commercial` ne voit, dans les écrans de supervision et de
statistiques, que les clients qu'il a lui-même apportés (`organisations.apporte_par`). Tout autre
rôle back-office (support, comptable, admin, super_admin) voit tout. Ce filtre est appliqué à
l'intérieur même des fonctions `SECURITY DEFINER` de reporting (`bo_supervision()`,
`bo_resultat_organisations()`, …), pas seulement côté front.

### 4.5 RLS — garanties générales

- **Verrou du passé** : un gérant ne peut créer/corriger qu'un jour des N derniers jours
  (`settings.jours_correction_gerant`, défaut 2) ; au-delà, seul un admin peut intervenir.
- **Cloisonnement par rôle à l'écriture** : un pompiste ne peut pas écrire de données
  financières (dépenses, versements, livraisons, commandes) — bloqué au niveau RLS, pas
  seulement masqué côté UI.
- **Journal d'audit immuable** : `audit_log` n'a de policy que pour l'écriture via trigger ;
  aucune policy UPDATE/DELETE n'existe, donc même un accès direct à l'API ne peut pas l'altérer.
- **Anti auto-promotion** : un trigger `BEFORE UPDATE` sur `profiles`, en `SECURITY INVOKER`
  (délibérément, pour que `current_user` reflète l'appelant réel), empêche un compte normal de
  changer son propre rôle vers un rôle plus privilégié.
- **Edge Functions qui utilisent la clé `service_role`** (contournant tout RLS par construction)
  **vérifient donc leur propre autorisation en premier** — jamais une hypothèse implicite que
  « seul un usage légitime appelle cette fonction ». Deux mécanismes selon le cas : (a) la
  fonction décode elle-même le JWT entrant et vérifie `role === 'service_role'` (cas d'une
  fonction censée n'être appelée QUE par un job cron, qui envoie déjà ce jeton) ; (b) la fonction
  recrée un client Supabase avec le JWT de l'appelant (`asCaller`) et appelle `agent_can(...)`
  dessus avant de basculer sur le client `service_role` pour l'opération elle-même.

### 4.6 Incidents de sécurité corrigés (traçabilité)

Le projet a connu, et corrigé, plusieurs failles réelles — utile de les connaître pour ne pas les
réintroduire :
- Une Edge Function (`send-notification`) agissait comme un **relais d'e-mail ouvert** (aucune
  vérification d'appelant) — corrigé par un contrôle `agent_can('notifications')`.
- `notification-poller` et `export-financier-mensuel` étaient appelables par quiconque possédait
  la clé `anon` publique (embarquée dans tout bundle front) — corrigé par la vérification du rôle
  JWT `service_role`, sans secret partagé supplémentaire.
- La création directe d'agent (`admin-create-agent`) générait un lien de récupération de mot de
  passe **même pour un compte déjà existant** — permettait à quiconque avait la permission
  `agents` de prendre le contrôle d'un compte arbitraire. Corrigé : le lien n'est généré que sur
  le chemin de création d'un compte **réellement nouveau**.
- Une fuite RLS inter-clients a été confirmée et corrigée sur `assistance_messages` (checklist
  Go-Live).
- Isolation RLS pour le rôle `commercial` ajoutée après constat qu'il voyait les données de tous
  les clients, pas seulement les siens (voir §4.4).

---

## 5. Modèle de données

~55 tables, ~45 vues (184 migrations). Organisées ci-dessous par domaine plutôt que listées
alphabétiquement ; seules les tables structurantes sont détaillées, les autres reçoivent une
ligne.

### 5.1 Identité, tenant, offres

- **`organisations`** — un client payant. `nom, code_invitation, formule, statut
  (actif/suspendu), essai_jusqu_au, abonnement_jusqu_au, apporte_par (commercial référent),
  pays (déf. Bénin), devise_symbole (déf. F), taux_impot_resultat (déf. 0,1 %)`.
- **`profiles`** — un compte. `organisation_id, station_id, role, plateforme_role, approved,
  full_name`, + champs RH (`contrat_type, contrat_fin, cnss_declare, salaire_mensuel, …`).
- **`stations`** — points de vente d'une organisation. `nombre_machines (1–10), seuils de
  réapprovisionnement, capacité de cuve, marge_bon, suivi_lub_gaz (stock/vendu/les deux),
  mobile_money_actif`.
- **`roles` / `permissions` / `role_permissions`** — RBAC front-office, par organisation.
- **`plateforme_roles`** — RBAC back-office, global (5 rôles, permissions en tableau).
- **`formules`** — catalogue des offres (Essentiel/Pro/Maxi), prix mensuel,
  `max_utilisateurs_station`, fonctions incluses.
- **`profile_stations`** — rattachement d'un compte à plusieurs stations (accès multi-station).

### 5.2 Saisie quotidienne — cœur du modèle

- **`daily_reports`** — le « point » du jour, clé unique `(station_id, report_date)`. Carburant :
  `ess_litres/ess_pu/ess_bon/ess_espece` + `gas_*` (Essence/Gasoil, colonnes dédiées historiques,
  jamais modifiées par le chantier multi-types) + **`carburant_extra` (jsonb)** — tout type de
  carburant au-delà d'Essence/Gasoil, structuré `{nom: {litres, bon, espece, pu}}` (voir §5.6).
  Relevés compteur par machine : `e1..e10` (16h), `e1_m..e10_m` (ouverture), idem `g*` — ces
  compteurs restent une notion « pompe essence / pompe gasoil », indépendante du type réellement
  assigné (voir §5.6, limite connue). Gaz, lubrifiant, supérette, mobile money.
- **`expenses`, `deposits`, `deliveries`** — dépenses espèces, versements bancaires (avec
  bordereau photo + OCR), livraisons/achats. Toutes trois réécrites intégralement à chaque
  sauvegarde du jour (« delete puis insert », pattern idempotent).
- **`submissions`** — trace qu'un moment (matin/après-midi/soir) a bien été envoyé, consommée par
  le détecteur de moments manquants.
- **`attachments`** — photos-preuves (compteur, justificatif, bordereau, réception), bucket
  **privé**, URLs signées.
- **`gaz_mouvements_bouteilles`, `gaz_promo_receptions`** — bouteilles de gaz (pleines/vides/
  consignées) et gaz en dépôt-vente (stock/prix suivis séparément du gaz normal).
- **`stock_declarations_snapshot`** — stock théorique figé au moment de la déclaration (pour
  reconstruire l'écart initial même après des mouvements de régularisation ultérieurs).

Toute cette séquence d'écriture (point du jour + snapshot + dépenses + livraisons + versements +
mouvements de stock + soumission) est **une seule transaction** côté base, via la fonction
`enregistrer_saisie_jour(...)` — avant cette fonction (migration historique), ~10 appels réseau
séparés pouvaient laisser une saisie à moitié enregistrée en cas d'échec/timeout en cours de
route (cause de doublons de mouvements de stock constatée en production).

### 5.3 Catalogue produits et prix

- **`products`** — catalogue **par organisation** (pas par station, malgré une colonne
  `station_id` nullable qui ne sert qu'à la provenance d'une proposition en attente), catégories
  `carburant/gaz/gaz_promo/lubrifiant/superette/autre`, `prix_achat/prix_vente, actif, statut
  (valide/en_attente)`. Un compte sans droit d'administration peut **proposer** un produit
  (`statut='en_attente'`), un directeur/admin le valide.
- **`price_history`, `product_price_requests`** — historique des changements de prix, et
  workflow de demande de changement par un rôle non-admin (ex. « Chef de piste »).
- **`station_machines`** (migration v182) — pompes ↔ types de carburant : `station_id, numero
  (1–10), cote ('a'|'b'), produit_id`. Chaque machine a deux côtés, comme le modèle historique
  (un côté essence, un côté gasoil) mais désormais chacun pointe vers n'importe quel produit du
  catalogue carburant — une machine peut demain être Essence+Super95 au lieu d'Essence+Gasoil.

### 5.4 Stock, commandes, inventaire

- **`fuel_orders`** — commandes (tous pôles), workflow `proposee → validee → lancee → partielle →
  recue → annulee`, traçabilité complète (qui/quand à chaque étape), paiement (bons/chèque/
  espèces).
- **`order_receptions`** — réceptions partielles d'une commande (plusieurs réceptions possibles).
- **`stock_movements`** — journal des mouvements (entrée/sortie/ajustement), toutes catégories.
- **`superette_sales`** — ventes supérette détaillées par article (inventaire réel, pas une
  simple déclaration quotidienne globale).
- **`suppliers`** — fournisseurs.

### 5.5 Finance, RH, back-office commercial

- **`charges`** — charges mensuelles par station (loyer, salaires, impôts, …).
- **`factures`** — facturation PumpIT → client, `statut (emise/payee/annulee), montant_ht,
  montant_ttc, date_emission` — source de vérité du MRR et des statistiques de revenu.
- **`client_remboursements`, `dettes_personnel`, `dettes_personnel_remboursements`** — clients à
  crédit et dettes du personnel (manques de caisse, pertes de livraison imputables).
- **`conges_demandes`, `demandes_explication`** — module RH léger (congés/absences, demandes
  d'explication adressées à un employé).
- **`agent_commission_versements`** — commissions versées aux commerciaux (vs dues, calculées par
  `v_solde_commission_agent`).
- **`compte_bancaire_mouvements`, `compte_bancaire_solde_initial`, `bank_lines`,
  `bank_line_categories`** — rapprochement bancaire (import CSV, appariement, catégorisation).
- **`finance_bons_reconciliation`, `finance_periodes_verrouillees`, `finance_soldes_ouverture`** —
  Point financier (verrouillage de période, soldes d'ouverture, réconciliation des bons).

### 5.6 Multi-pays et multi-types de carburant (évolutions récentes)

**Multi-pays** (phases A/B/C, additif, rétrocompatible) : `organisations.pays` (texte libre,
défaut Bénin), `devise_symbole` (défaut `F`, lu une fois à la connexion et stocké dans une
variable module `format.js` plutôt que passé en paramètre à chaque appel de `fcfa()` — évite de
faire traverser un paramètre devise dans ~100 sites d'appel existants), `taux_impot_resultat`
(défaut 0,1 %, remplace une constante codée en dur dans le calcul du Point financier).

**Multi-types de carburant** (phases 0/1/2, construites dans cet ordre précisément pour rester
additives à chaque étape) :
- *Phase 0* : le catalogue `products(categorie='carburant')` est rétro-rempli avec Essence/Gasoil
  depuis `settings`, sans rien changer au comportement existant — Essence/Gasoil restent pilotés
  par `settings.essence_*/gasoil_*`. Un admin peut dès cette phase ajouter un type supplémentaire
  (ex. « Super 95 ») au catalogue.
- *Phase 1* : `station_machines` matérialise quelle pompe (côté A/B) vend quel produit du
  catalogue. Rétro-remplie Essence/Gasoil pour toutes les machines existantes (zéro changement de
  comportement). L'écran « Pompes — type de carburant par côté » n'apparaît dans Stations que si
  un type a été ajouté au-delà d'Essence/Gasoil.
- *Phase 2* : `daily_reports.carburant_extra` (jsonb) permet de réellement **vendre** un type
  supplémentaire dans la saisie du jour — Essence/Gasoil restent sur leurs colonnes dédiées
  (`ess_*/gas_*`), inchangées. Le prix de vente d'un type supplémentaire vient toujours du
  catalogue (`products.prix_vente`) au moment de la saisie, jamais d'un champ figé — même
  principe que la correction appliquée à Essence/Gasoil (le prix de vente affiché et utilisé pour
  le contrôle d'écart est **toujours** celui actuellement déclaré dans Produits, jamais une valeur
  entrée manuellement ou mise en cache). Les vues de commission (`v_ventes_mensuelles`,
  `v_recette_groupe_jour`) ont été étendues pour inclure ces ventes, avec la **même marge au
  litre** que le reste du carburant (pas encore de marge dédiée par type).
- **Limite connue, non couverte à ce stade** : les relevés compteur par machine (`e1..e10/
  g1..g10`), le suivi de cuve (capacité, stock) et les commandes fournisseur restent
  Essence/Gasoil uniquement — un type supplémentaire ne bénéficie pas encore du contrôle
  anti-fraude par compteur ni du suivi de cuve dédié.

### 5.7 Back-office PumpIT (hors périmètre tenant)

- **`demo_requests`** — demandes de démo (site vitrine), avec pays/ville.
- **`assistance_demandes` / `assistance_messages`** — support intégré, par organisation.
- **`activite_backoffice`** — journal d'audit cross-tenant de l'équipe PumpIT elle-même.
- **`connexions_log`** — connexions réussies/échouées sur toute la plateforme.
- **`notification_rules` / `notification_log` / `notification_cursors`** — moteur de
  notifications paramétrable (déclencheurs, gabarits, envoi via Brevo).
- **`plateforme_charges`, `plateforme_reglages`** — comptabilité interne PumpIT et réglages
  globaux (ex. durée d'essai max, formule d'essai par défaut, `suspendre_fin_essai`).
- **`vitrine_contenu`** — contenu du site vitrine (offres, promos) édité depuis le back-office.

### 5.8 Vues notables

| Vue | Rôle |
|---|---|
| `v_ventes_mensuelles` | Agrégat mensuel par station : litres/CA/commission carburant, ventes par pôle, recettes espèces, versé/dépensé — base de Finance, export mensuel et des statistiques admin. |
| `v_recette_groupe_jour` | Recette espèces par groupe de pôle et par jour — réconciliation anti-coulage caisse. |
| `v_stock_recon`, `v_pertes_livraison`, `v_pertes_mensuelles` | Anti-coulage cuve et pertes de livraison vs seuil accepté. |
| `v_reorder`, `v_delai_moyen` | Prévision de commande (délai de livraison mesuré réellement, pas seulement un paramètre fixe). |
| `v_alerts` | Moteur d'alertes consolidé (versement incomplet/manquant, écart compteur, stock bas, écart cuve, point manquant). |
| `v_solde_commission_agent`, `v_commission_commerciale` | Commission due/versée par commercial référent. |
| `v_compte_bancaire` | Solde du compte bancaire reconstruit depuis les mouvements. |

---

## 6. Edge Functions

| Fonction | Rôle | Autorisation |
|---|---|---|
| `ocr-bordereau` | Lit automatiquement montant/date/référence sur la photo d'un bordereau (API Anthropic Vision), compare au montant déclaré. | Client `service_role` (lit `deposits`/Storage) ; vérifie l'appelant avant de contourner le RLS. |
| `admin-update-email` | Change l'e-mail d'un membre d'équipe (nécessite l'API Admin Auth, donc `service_role`, impossible depuis le front). | Vérifie la permission de l'appelant avant d'utiliser `service_role`. |
| `admin-create-agent` | Crée directement un compte agent back-office (ou rattache un rôle à un compte existant), génère un lien de récupération de mot de passe pointant vers l'app. | `agent_can('agents')` ; lien de récupération **uniquement** sur un compte réellement nouveau (voir §4.6). |
| `send-notification` | Déclenche l'envoi d'une notification via Brevo. | `agent_can('notifications')` — corrigé après avoir été un relais ouvert (§4.6). |
| `notification-poller` | Job planifié : évalue les règles de notification et envoie ce qui doit l'être. | Appelable uniquement avec un JWT `role: service_role` décodé par la fonction elle-même — le job pg_cron existant envoie déjà ce jeton, donc pas de secret supplémentaire nécessaire. |
| `export-financier-mensuel` | Le 1er de chaque mois, envoie par e-mail l'export financier du mois précédent à chaque directeur. | Même mécanisme que `notification-poller` (JWT `service_role`). |

Toutes utilisent le pattern `edgeErrorMessage()` côté front (`lib/supabase.js`) pour remonter le
vrai message d'erreur : `supabase.functions.invoke()` renvoie par défaut un message générique
(« Edge Function returned a non-2xx status code ») pour toute réponse non-2xx, y compris une
erreur métier volontaire — le vrai message est dans `error.context` (un `Response`), à relire via
`await error.context.json()`.

---

## 7. Front-end

### 7.1 Routage et chargement

`main.jsx` : `BrowserRouter > AuthProvider > App`. Toutes les pages sont chargées via
`React.lazy()`, une par route, pour qu'un rôle à accès restreint (gérant, pompiste, vendeuse) ne
télécharge jamais le code des écrans qu'il ne peut pas voir. Les routes back-office
(`/admin/*`) sont un sous-arbre séparé (`AdminApp.jsx`), avec sa propre navigation construite
dynamiquement depuis `agentCan(...)`.

### 7.2 Conventions notables

- **Design system `src/ds/pumpit`** : tokens CSS centralisés (`tokens.css` — couleurs, typo,
  espacements), composants réutilisables (`Panel`, `Button`, `Input`, `Select`, `DataTable`,
  `Tabs`, `MetricTile`, `Badge`, …). Règle du projet : **jamais de couleur codée en dur**, toujours
  un token déjà porté par le design system.
- **`Icon.jsx`** : registre explicite des icônes `lucide-react` utilisées. Un nom absent du
  registre ne lève pas d'erreur — il rend silencieusement `null` (icône manquante invisible à
  l'œil, déjà source de deux bugs distincts dans l'historique du projet).
- **Nombres « à la française »** (`format.js`) : `numFR` interprète point/espace comme séparateur
  de milliers et la virgule comme décimale. `fcfa()` lit un symbole de devise mutable au niveau
  module (voir §5.6), pas un paramètre.
- **Brouillon local (localStorage)** sur la saisie du jour : protège contre une perte de saisie en
  cours (ex. la prise de photo native sur mobile peut recharger l'onglet et vider la mémoire React
  non sauvegardée) — jamais les photos elles-mêmes (non sérialisables), mais tous les champs
  texte/numériques déjà saisis.
- **Upsert idempotent** : toutes les écritures critiques utilisent `upsert(..., {onConflict:…})`
  ou le pattern « delete puis insert » pour les collections d'un jour (dépenses, versements,
  livraisons) — permet une resaisie/correction sans créer de doublons.
- **Requêtes parallèles** : chaque chargement de page groupe ses requêtes Supabase en
  `Promise.all` plutôt qu'en série.
- **Garde-fou anti-double-clic** sur les actions sensibles (ex. `save()` de la saisie du jour) :
  posé avant toute vérification réseau, pour qu'un double-tap sur un téléphone lent ne lance pas
  deux écritures concurrentes.

---

## 8. Déploiement

### 8.1 Front (Vercel)

- **`pumpit-app`** (production, `pro.pumpits.fr`) : déploiement **automatique** à chaque push sur
  `main`. La branche `staging` suit le même code, pointée sur le projet Supabase staging via ses
  propres variables d'environnement Vercel (`VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`).
- **`pumpit-vitrine`** (site vitrine, `pumpits.fr`) : déploiement **manuel**
  (`vercel --prod --yes`), pas d'auto-déploiement configuré.

### 8.2 Base de données (Supabase)

Deux projets Supabase totalement séparés (staging / production), chacun avec son propre jeu de
migrations appliquées à la main (`psql` direct, jamais de migration automatique au déploiement).
Flux de changement de schéma, systématique :
1. Écrire la migration (`supabase/migration_v<NN+1>_<sujet>.sql`), idempotente.
2. L'appliquer sur **staging**, vérifier via des transactions de test (JWT simulé,
   `rollback` systématique) que le comportement attendu est correct ET que rien d'existant ne
   régresse.
3. Comparer, quand c'est pertinent, le résultat d'une vue critique avant/après sur les
   **vraies données de production** (snapshot texte, `diff`) avant d'appliquer à la main sur
   production.
4. Commit + push sur `main` (déploie le front) et `staging` (garde les deux branches alignées).

### 8.3 CI/CD

Pas de pipeline CI/CD formel (pas de GitHub Actions) : le déploiement front est délégué à
l'intégration Git native de Vercel ; le déploiement de schéma est manuel et volontairement non
automatisé (cf. principe structurant §1.5).

---

## 9. Dette technique et points de vigilance connus

1. **`station_machines`/`carburant_extra` ne couvrent pas encore les compteurs, la cuve ni les
   commandes fournisseur** — un type de carburant ajouté au-delà d'Essence/Gasoil n'a pas (encore)
   de contrôle anti-fraude par compteur ni de suivi de cuve dédié (voir §5.6).
2. **Pas de marge dédiée par type de carburant supplémentaire** : la commission sur un type
   au-delà d'Essence/Gasoil utilise la même marge au litre que le reste (`settings.marge_unitaire`
   / `stations.marge_bon`), pas un paramètre par produit.
3. **Doublon historique de catalogue lubrifiant** : `lubrifiant_types` (ancien) et
   `products(categorie='lubrifiant')` coexistent encore dans le schéma.
4. **Pas de CI/CD automatisé, pas de TypeScript** : la vérification de non-régression des
   migrations repose sur la discipline manuelle décrite en §8.2, pas sur un pipeline. Voir
   `docs/PLAN_DE_TESTS.md` pour la stratégie de test complète (unitaire automatisé, fonctionnel et
   sécurité en plan structuré).
5. **`settings` reste une table à une ligne par organisation** (`organisation_id` est sa vraie clé
   — la colonne `id` vaut toujours `1` sur chaque ligne, piège classique pour toute requête
   `.eq('id', 1)` écrite par erreur dans un contexte multi-tenant).

---

*Fin du document. Toutes les références de fichiers sont relatives à la racine du dépôt
`pumpit-app`.*
