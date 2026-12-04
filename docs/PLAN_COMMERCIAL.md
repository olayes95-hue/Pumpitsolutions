# Plan commercial & opérationnel

*Faire de l'outil de gestion de station un produit vendable à d'autres stations, sans perturber la production actuelle (Beaurivage, Vedoko).*

**Statut** : v2 (2026-12-04) — la fondation multi-tenant et multi-pays décrite comme chantier futur en v1 est désormais construite et en production (organisations.pays/devise_symbole/taux_impot_resultat). Les sections ci-dessous sont mises à jour en conséquence ; les décisions encore ouvertes restent listées en §11.
**Portée** : commercial + opérationnel. Voir aussi `BUSINESS_MODEL.md` (modèle d'affaires formalisé) et `STRATEGIE_MARKETING.md` (positionnement, messages, canaux) — ce document reste la référence pour la feuille de route commerciale et les prix.

---

## 1. Synthèse

Le produit tourne déjà en production sur deux stations réelles — rare pour un premier client SaaS : la plupart des fondateurs vendent une promesse, ici on peut montrer un tableau de bord qui a déjà détecté de vraies pertes de livraison et de vrais écarts de caisse.

Ambition : **croissance rapide**, exécution **solo** pour l'instant, sur **deux canaux** (démarchage direct + partenariat compagnie pétrolière). Conséquence directe : un solo qui veut scaler vite ne peut pas vendre station par station en priorité — le canal partenariat doit passer devant.

## 2. Proposition de valeur

Ce que l'outil remplace : un suivi papier/WhatsApp de la caisse, des ventes et des commandes — avec les angles morts que ça implique (versements jamais arrivés en banque, écarts de compteur non détectés, pertes de livraison invisibles).

Ordre de vente recommandé :
1. Voir sa caisse en temps réel (stock cuve, bons en cours, écart de versement).
2. Être alerté avant que ça devienne un problème (anti-coulage, écart compteur, perte livraison hors seuil).
3. Ne plus dépendre de la mémoire du gérant (historique, photos-preuves, journal d'audit).

**Angle de vente recommandé** : ne pas vendre « un logiciel de gestion » mais « je détecte les fuites d'argent dans ta station » — avec des exemples réels de ta propre exploitation.

## 3. Marché cible

Profil type : station-service multi-pôles (carburant + gaz + lubrifiant + souvent supérette), gérée à distance par un propriétaire non présent au quotidien, avec un gérant salarié en première ligne — configuration à risque de fuite élevé, donc valeur perçue forte.

Démarré au Bénin ; la fondation multi-tenant et multi-pays (devise, taux d'impôt sur les résultats par pays) est désormais construite et en production — chaque nouveau marché d'Afrique de l'Ouest francophone se configure donc au niveau du client (pays/devise/fiscalité par organisation), sans nouveau chantier technique. Reste hors périmètre à ce jour : la langue de l'interface (toujours français uniquement) et les moyens de paiement locaux par pays (facturation pensée Mobile Money Bénin, voir §8).

## 4. Canaux de distribution

| Canal | Effort par client gagné | Vitesse d'accès à beaucoup de stations | Dépendance |
|---|---|---|---|
| Partenariat compagnie pétrolière | Élevé une fois, puis nul | Un contrat → tout un réseau | Forte — un refus ferme le canal |
| Démarchage direct | Constant, par station | Lente, un par un | Faible — chaque client est indépendant |

**Recommandation** : prioriser le partenariat, précisément parce que l'exécution est solo et l'ambition rapide — seul canal capable d'un saut de clients sans saut proportionnel de temps. Mener 2-3 conversations directes en parallèle sert à affiner prix et discours, pas à remplacer le partenariat.

Risque du tout-partenariat : dépendance à un seul acteur, cycle de décision plus long. D'où l'intérêt de ne pas abandonner le direct.

## 5. Modèle de prix

Trois paliers — montants **à jour au 2026-12-04, alignés sur la grille réellement en production** (`formules`, modifiable depuis le backoffice PumpIT > Offres ; toute évolution de prix s'y fait directement, ce document doit simplement rester synchronisé après coup). Logique de construction : écart modéré Essentiel→Pro (×2), écart plus resserré Pro→Maxi (×1,7) — le palier du milieu (Pro) reste celui mis en avant (effet d'ancrage, « stratégie McDo ») : un Maxi nettement plus cher rend Pro évident sans paraître décoratif, puisque Maxi reste un produit crédible pour un vrai acheteur (pas un leurre pur).

**Essentiel — 25 000 F/mois**
- Saisie quotidienne (gérant, vendeuse, pompiste)
- Stock temps réel & autonomie, inventaire par comptage
- Commandes & réceptions
- Écart de caisse & versement manquant (alertes les moins coûteuses à produire)
- Historique des points

**Pro — 50 000 F/mois** ⭐ palier recommandé — tout l'Essentiel, plus :
- Alertes anti-fraude complètes (anti-coulage cuve, écart compteur)
- Prévision de commande

**Maxi — 85 000 F/mois** — tout Pro, plus :
- Point financier & rapprochement bancaire
- Vérification OCR des bordereaux
- Export & audit complet
- Idéal multi-stations ; sert aussi de base de négociation pour un tarif partenariat volume (compagnie pétrolière)

Point clé qui corrige une version précédente du plan : même le palier Essentiel délivre une partie de la promesse de vente (« je détecte les fuites d'argent ») via les alertes caisse/versement — plus de palier bas qui ne tient pas le discours commercial. Le partenariat compagnie pétrolière négocie un tarif volume séparé, ancré sur Maxi, pas cette grille publique.

Les trois paliers peuvent en outre bénéficier d'une **promotion temporaire** (remise annuelle ou mensuelle, affichée automatiquement sur pumpits.fr avec le gain chiffré pour le client — voir Offres au backoffice).

## 6. Feuille de route commerciale

| Horizon | Étape | Objectif |
|---|---|---|
| Fait | Fondation technique | Multi-tenant, multi-pays (devise/fiscalité), catalogue carburant multi-types — tout en production |
| En cours | Valider le prix | 3-5 conversations propriétaires de station — tester la fourchette (25k/50k/85k), pas juste la présenter |
| En cours | Identifier le partenaire pilote | Lister les compagnies pétrolières accessibles, préparer une démo basée sur les vraies données |
| Prochaine étape | Premier client hors Beaurivage/Vedoko | Valider l'onboarding réel (création de compte agent direct, support), pas juste la démo |
| Puis | Signer le partenariat | Déploiement progressif sur le réseau du partenaire |

## 7. Organisation & ressources

Solo aujourd'hui, mais « croissance rapide + partenariat qui marche » crée un point de bascule prévisible : le support (onboarding, questions gérants, incidents) ne tiendra pas sur une seule personne en plus de la vente une fois le volume monté.

- Premier recrutement probable = **support/onboarding**, avant un deuxième commercial.
- Documenter dès maintenant ce qui se fait « de tête » (réponses aux gérants, configuration d'une station) → futur manuel de formation.

## 8. Outils opérationnels à mettre en place

- **Suivi commercial** — même léger (tableur structuré) : qui a été contacté, où en est la conversation.
- **Support client** — WhatsApp Business, canal le plus naturel dans ce contexte, plutôt qu'un système de tickets occidental.
- **Facturation** — Mobile Money (MTN/Moov) comme moyen de paiement principal.
- **Démo** — environnement séparé de la prod réelle, données d'exemple crédibles (pas les vraies données Beaurivage).

## 9. Légal & conformité

À sécuriser avant le premier client externe :
- **Conditions générales** — propriété des données, sort des données à la résiliation, garanties de disponibilité.
- **Structure juridique** — la société qui facturera est-elle celle de la station, ou une entité séparée ? Impact sur la responsabilité en cas de litige.
- **Confidentialité entre clients** — devoir explicite, et vérifié techniquement (pas juste promis), qu'un client ne voit jamais les données d'un autre.

*Un premier jet de CGU peut être rédigé, mais doit être relu par un juriste habilité au Bénin avant présentation à un vrai client — ceci n'est pas un conseil juridique.*

## 10. Financement

Tension à trancher : la croissance rapide a un coût (développement, recrutement, prospection) que les revenus des premiers clients ne couvriront pas immédiatement.

Option A : scaler sur les revenus de la station actuelle en attendant les premiers abonnements externes.
Option B : chercher un financement externe pour aller plus vite dès le départ.

Un partenariat compagnie pétrolière abouti peut lui-même devenir l'argument principal pour lever des fonds ensuite, plutôt que l'inverse.

## 11. Décisions qui appartiennent à l'utilisateur

- ~~Prix des paliers~~ — tranché (§5) : 25 000 / 40 000 / 70 000 F, à confronter aux premières conversations réelles.
- Compagnie(s) pétrolière(s) à approcher en premier, et qui porte la relation.
- Structure juridique de facturation (société existante ou nouvelle entité).
- Financement : bootstrap sur revenus actuels, ou capital externe.
