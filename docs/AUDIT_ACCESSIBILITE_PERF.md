# Audit accessibilité et performance mobile — Lot 6

Dette technique, Lot 6, sous-point « Accessibilité et performance mobile »
(`docs/PLAN_DETTE_TECHNIQUE.md` : « Audit Lighthouse sur les écrans de saisie,
corrections des points bloquants. »)

## Limite de portée, à dire clairement

Lighthouse a besoin d'un vrai navigateur Chrome/Chromium et d'une session
authentifiée pour atteindre un **écran de saisie** (`Submit.jsx`, derrière
connexion). Cette session n'a ni extension Claude in Chrome connectée, ni moyen
simple de préauthentifier une session Lighthouse (le SDK Supabase stocke la
session dans `localStorage`, pas un cookie qu'on peut injecter facilement).
**Seul l'écran public de connexion (`Login.jsx`) a pu être audité** — pas
`Submit.jsx` ni les autres écrans derrière authentification. À refaire par
l'utilisateur (Chrome DevTools → onglet Lighthouse, connecté) pour les vrais
écrans de saisie, ou dans une session future avec un navigateur piloté connecté.

## Résultats — page de connexion (`Login.jsx`)

Lighthouse CLI (`npx lighthouse`), Chrome headless local.

**Avant correction** (`npm run dev`, bureau) :
- Accessibilité : 93/100
- `color-contrast` (score 0) : les 3 liens-boutons (« Mot de passe oublié ? »,
  « Créer un compte », « Se connecter ») utilisaient `var(--text-link)`
  (`#00874a`) sur fond `#f3f6f4` → contraste mesuré 4,22, sous le seuil WCAG AA
  de 4,5 pour du texte de 13-14px.
- `landmark-one-main` (score 0) : aucun élément `<main>` dans la page.

**Corrections** (`src/pages/Login.jsx`) :
- Couleur du style `link` passée à `#00753f` (contraste 5,34, calculé) —
  **localement à ce fichier seulement**, pas le jeton global `--text-link`
  (changer le jeton toucherait tous les liens de l'app, hors scope de cet audit
  d'un seul écran — à son propre lot si une revue plus large est voulue).
- Conteneur racine `<div className="pi-auth">` → `<main className="pi-auth">`
  (aucune règle CSS ne dépend du nom de balise — vérifié, toutes les règles sont
  en sélecteur de classe).

**Après correction** : accessibilité 100/100, 0 défaut restant.

**Performance mobile** (build de production réel, `vite preview`, émulation
mobile Lighthouse) : 97/100. Premier rendu de contenu 2,0 s, LCP 2,0 s, TBT 0 ms,
CLS 0,003 — aucun point bloquant trouvé sur cette page.

## Reste à faire

- [ ] Auditer les vrais écrans de saisie (`Submit.jsx` en premier lieu) avec une
  session authentifiée — pas fait dans ce lot (limite d'outillage de cette
  session, pas une décision de portée).
- [ ] Décider si le jeton global `--text-link` doit être durci partout (toucherait
  tous les liens de l'app, pas seulement `Login.jsx`).
- [ ] Étendre `<main>` aux autres pages qui en manquent probablement aussi
  (`Viewport.jsx` ne rend pas de conteneur DOM lui-même — chaque page doit le
  faire individuellement, fichier par fichier, pas un correctif global).
