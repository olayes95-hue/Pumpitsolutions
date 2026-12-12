# Sécurité — authentification et accès (Supabase Auth)

Dette technique, Lot 6, sous-point « Sécurité » (`docs/PLAN_DETTE_TECHNIQUE.md`).
Constats vérifiés le 2026-12-10, pour éviter de dupliquer en code ce que la
plateforme fait déjà.

## Déjà couvert nativement par Supabase Auth (rien à écrire)

- **Limitation des tentatives de connexion** : Supabase Auth applique un rate
  limiting intégré sur les tentatives de connexion, les envois d'OTP et les
  réinitialisations de mot de passe. Non contournable depuis le code applicatif,
  pas une protection à dupliquer côté PumpIT.
- **Politique de mot de passe** (longueur minimale, complexité exigée) : réglage
  disponible dans le tableau de bord Supabase → **Authentication → Policies**, pas
  dans le code. La valeur exacte actuellement en place n'est pas lisible via l'API
  publique (`/auth/v1/settings` ne l'expose pas) — **action restante côté
  utilisateur** : vérifier/durcir ce réglage, sur production ET staging.

## Inscription ouverte — vérifié, pas une faille

L'API publique confirme `disable_signup: false` : n'importe qui avec la clé
publique (déjà visible dans le bundle front, par construction) peut appeler
`supabase.auth.signUp()`. C'est voulu — `Login.jsx` l'utilise pour l'inscription
avec code d'organisation (`org_code`) — mais vérifié que ce n'est pas un trou :

- `handle_new_user()` (trigger de production) crée systématiquement le nouveau
  profil avec `approved = false`.
- Les policies RLS déjà en place (vues tout au long des lots précédents : `v_alerts`,
  `daily_reports`, etc.) filtrent partout sur `approved` — un compte auto-inscrit
  reste sans accès réel tant qu'un admin ne l'approuve pas explicitement.

Aucun changement nécessaire ici.

## URLs signées (bucket `bordereaux`) — vérifié, durée jugée correcte

Un seul point de génération dans le code : `src/lib/photos.jsx`, `DUREE = 3600`
secondes (1h), lien caché côté client 50 minutes. Chaque lien n'est délivré que si
la policy RLS `can_read_photo` l'autorise **au moment de la génération** — la durée
ne change pas qui peut voir quoi, seulement combien de temps un lien déjà délivré
reste valide s'il est intercepté. 1h est un compromis raisonnable (ni une fenêtre
d'exposition excessive, ni un re-fetch incessant). Aucun autre bucket du projet ne
génère de lien signé (`vitrine` utilise `getPublicUrl` — intentionnellement public).

## En-têtes HTTP (`vercel.json`)

CSP stricte possible : confirmé qu'aucune page ne charge de ressource externe hors
`*.supabase.co` (API, Storage, Realtime), aucun script inline, aucun
`dangerouslySetInnerHTML`. Voir `vercel.json` pour le détail des en-têtes ajoutés
(CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy,
Permissions-Policy).

**À vérifier avant de fusionner sur `main`** : un déploiement preview Vercel réel,
avec la console du navigateur ouverte, pour confirmer qu'aucune requête légitime
n'est bloquée par la CSP — un en-tête mal calibré casse l'app silencieusement, sans
que `npm run build` ni les tests ne le détectent.
