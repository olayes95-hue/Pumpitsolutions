# Stratégie marketing — PumpIT Pro

**Statut** : v1 (2026-12-04). Complète `PLAN_COMMERCIAL.md` (canaux de vente, prix, feuille de route) et `BUSINESS_MODEL.md` (modèle d'affaires) sur le volet positionnement, messages et exécution marketing. Exécution pensée pour une équipe solo — chaque action proposée est dimensionnée pour être réalisable sans recrutement immédiat.

---

## 1. Positionnement

**Ce que PumpIT Pro est** : l'outil qui détecte les fuites d'argent dans une station-service, en temps quasi réel, avec preuve photo.

**Ce que PumpIT Pro n'est pas** : un simple logiciel de caisse ou de comptabilité — le positionnement évite délibérément le mot « logiciel de gestion », perçu comme une dépense administrative plutôt qu'un gain, au profit d'un vocabulaire de **détection et de protection**.

**Promesse centrale** : *« Je vous montre, avec vos propres chiffres, où partent les fuites d'argent de votre station — avant qu'elles ne deviennent une perte actée. »*

**Preuve** : le produit tourne déjà en production sur des stations réelles (Beaurivage, Vedoko) et y a détecté de vraies pertes de livraison et de vrais écarts de caisse — PumpIT peut montrer un historique réel plutôt qu'une maquette. C'est l'atout différenciant le plus fort à ce stade et doit apparaître dans chaque support (PPT, flyer, site).

## 2. Segmentation et personas

| Persona | Rôle | Ce qu'il veut entendre |
|---|---|---|
| **Le propriétaire absent** | Décideur, paie l'abonnement, ne va pas sur place quotidiennement | « Vous voyez votre station comme si vous y étiez — sans y être. » |
| **Le directeur/gérant de confiance** | Opère ou supervise au quotidien, souvent le contact principal pour la démo | « Moins de paperasse, moins de disputes sur les chiffres, des alertes avant le problème. » |
| **Le décideur compagnie pétrolière** | Évalue un déploiement réseau, cycle de décision long | « Un outil déjà prouvé, déployable station par station sans bouleverser vos process, avec reporting consolidé. » |

Le propriétaire est le payeur, le directeur/gérant est le prescripteur quotidien et souvent la porte d'entrée de la conversation — les deux doivent être adressés, mais avec un angle différent (bénéfice financier pour l'un, confort opérationnel pour l'autre).

## 3. Messages clés, par ordre de présentation

1. **Visibilité temps réel** — stock, bons, écarts de versement, sans attendre la fin du mois.
2. **Détection avant le dommage** — anti-coulage, écart de compteur, perte de livraison hors seuil.
3. **Fin de la dépendance à la mémoire** — historique, photos-preuves, journal d'audit.
4. **Pour les structures organisées (multi-stations)** — point financier consolidé, rapprochement bancaire, export mensuel/annuel automatique.

Chaque message doit, autant que possible, être illustré par un chiffre ou un cas réel (ex. : montant d'un écart détecté, délai avant alerte) plutôt que par une affirmation générique — la crédibilité du produit vient de sa trace réelle, pas de l'adjectif.

## 4. Canaux et actions

### 4.1 Terrain (priorité immédiate, coût quasi nul)

- **Flyer en station** (voir livrable associé) — déposé chez des stations non clientes repérées lors de déplacements ou de prospection directe. Objectif : amorcer une conversation avec le propriétaire/directeur, pas une vente en un passage.
- **Démonstration sur données réelles** — dès qu'un prospect est identifié, proposer un court essai (déjà existant dans le produit : `essai_jusqu_au`) sur sa propre station plutôt qu'une démo générique.
- **Bouche-à-oreille structuré** — demander explicitement à chaque client satisfait une mise en relation avec un autre propriétaire de station (le secteur est en réseau relationnel dense).

### 4.2 Digital (support, pas moteur principal à ce stade)

- **pumpits.fr** — vitrine déjà existante avec grille de prix publique et promotions visibles ; rôle : convertir une recommandation ou un flyer en demande de démo, pas générer du trafic froid à ce stade (pas de budget publicitaire identifié).
- **Formulaire de demande de démo** — déjà tracké par pays (table `demo_requests`), permettant de mesurer quel canal/zone convertit le mieux une fois le volume de demandes suffisant.
- **WhatsApp Business** — canal déjà retenu pour le support (`PLAN_COMMERCIAL.md` §8) ; à utiliser aussi en avant-vente (réponse rapide à une demande entrante), cohérent avec les usages du marché cible.

### 4.3 Partenariat (canal de volume, cycle long)

- Le partenariat compagnie pétrolière est un canal COMMERCIAL avant d'être marketing (négociation directe) — le rôle du marketing ici est de préparer un support de présentation crédible (voir PPT) et des références chiffrées issues des clients directs déjà signés, utilisables comme preuve sociale dans la négociation.

## 5. Tunnel de conversion et mesure

Le tunnel réel, déjà instrumenté dans le produit (admin > Statistiques, voir `BUSINESS_MODEL.md`) :

```
Visite pumpits.fr → Demande de démo (par pays) → Essai (essai_jusqu_au) → Client payant (actif/retard) → Renouvellement
```

Indicateurs déjà disponibles côté backoffice, à suivre mensuellement :

- **Conversion essai → payant**, par mois de cohorte (déjà calculée côté frontend admin, sans requête supplémentaire).
- **Répartition par pays** des clients et du revenu — utile dès qu'une expansion hors Bénin démarre.
- **MRR réellement facturé** (revenu dans le temps), distinct du revenu théorique de la grille d'offres.
- **Performance par commercial** (clients apportés, revenu généré, commission due/versée) — dès qu'un canal démarchage direct avec plusieurs agents se structure.
- **Nombre de clients en résultat positif/négatif** — argument commercial à double usage : preuve de valeur (« vos clients similaires gagnent X ») ET signal d'alerte (un client en résultat négatif est un risque de churn à traiter en priorité par le support, pas seulement une donnée marketing).

Recommandation : revoir ces indicateurs une fois par mois, au moment où le point financier mensuel est généré, pour ajuster le discours commercial sur les faits plutôt que sur l'impression.

## 6. Calendrier d'exécution (3 premiers mois, rythme solo)

| Semaine | Action | Objectif |
|---|---|---|
| 1-2 | Produire et imprimer le flyer ; identifier 10-15 stations non clientes accessibles | Matériel prêt, liste de dépôt établie |
| 2-4 | Dépôt flyer + 3-5 conversations directes propriétaires | Valider le prix et le discours, pas seulement le présenter |
| 3-6 | Préparer le support de présentation partenariat (PPT) avec les premiers chiffres clients réels | Support prêt pour une première prise de contact compagnie pétrolière |
| En continu | Demander une mise en relation à chaque client satisfait | Amorcer le bouche-à-oreille structuré |
| Fin de mois 1, 2, 3 | Relecture des indicateurs du tunnel (admin > Statistiques) | Ajuster le discours sur les faits |

## 7. Budget

Le modèle actuel ne prévoit pas de budget média/publicité — les coûts marketing identifiés sont : impression du flyer (faible, ponctuel), temps de déplacement pour le dépôt et les conversations directes. Si un budget digital devait être engagé plus tard (SEO local, campagnes ciblées), ce document devra être complété en conséquence — ce n'est pas une priorité tant que le canal partenariat n'a pas été testé.

## 8. Cohérence de marque

Tous les supports externes (PPT, flyer, pumpits.fr) doivent utiliser la même charte graphique que l'application (`src/ds/pumpit/tokens.css` : vert PumpIT #00C26A, fond Nuit #0B1F17, typographies Outfit/Rubik) et les logos officiels (`public/brand/`). Un support qui diverge de l'identité visuelle de l'application affaiblit la preuve de sérieux qui fait justement la force du discours commercial (« ce n'est pas une promesse, c'est un vrai produit »).
