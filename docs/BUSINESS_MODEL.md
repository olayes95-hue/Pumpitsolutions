# Business model — PumpIT Pro

**Statut** : v1 (2026-12-04). Document de référence pour le modèle d'affaires, distinct du `PLAN_COMMERCIAL.md` (feuille de route opérationnelle) et de `STRATEGIE_MARKETING.md` (positionnement et canaux). Les montants sont ceux réellement en production (`formules`), à ajuster ici si la grille change au backoffice.

---

## 1. Synthèse exécutive

PumpIT Pro est un SaaS vertical de gestion quotidienne pour stations-service multi-pôles (carburant, gaz, lubrifiant, supérette) en Afrique de l'Ouest francophone. Le produit transforme un suivi papier/WhatsApp — truffé d'angles morts (coulage, écarts de caisse, versements manquants, pertes de livraison invisibles) — en un système de détection d'écarts quasi temps réel, avec preuve photo et traçabilité complète.

Le modèle économique est un **abonnement mensuel par station** à trois paliers (25 000 / 50 000 / 85 000 F CFA), vendu en direct et, à terme, via des partenariats avec des compagnies pétrolières qui ouvrent l'accès à un réseau entier de stations en un seul cycle de décision.

Particularité différenciante au stade actuel : le produit n'est pas une promesse — il tourne en production sur des stations réelles (Beaurivage, Vedoko) et a déjà détecté de vraies pertes. La démonstration commerciale s'appuie sur des données réelles, pas sur une maquette.

## 2. Business Model Canvas

### 2.1 Segments de clientèle

| Segment | Profil | Valeur perçue |
|---|---|---|
| **Cœur de cible** | Station-service multi-pôles (carburant + gaz + lubrifiant + souvent supérette), propriétaire non présent au quotidien, gérant salarié en première ligne | Très forte — configuration à risque de fuite élevé |
| **Expansion naturelle** | Groupes multi-stations (2 à 10+ stations), structure organisée, besoin de consolidation | Forte — le palier Maxi et l'export consolidé répondent directement à ce besoin |
| **Canal de volume** | Compagnies pétrolières opérant un réseau de stations affiliées/franchisées | Stratégique — un partenariat ouvre tout un réseau sans démarchage station par station |

Hors cible à ce stade : stations mono-pôle très simples (carburant seul, sans gérant salarié) — le ratio valeur/prix y est moins favorable, et les stations d'un pays où la langue de l'interface (français uniquement à ce jour) ou le mode de paiement (Mobile Money Bénin) ne sont pas adaptés.

### 2.2 Propositions de valeur

Trois bénéfices, dans l'ordre de priorité de vente :

1. **Visibilité temps réel** — stock en cuve, bons en cours, écart de versement, sans attendre un rapport de fin de mois.
2. **Détection avant le dommage** — alertes anti-coulage, écart de compteur, perte de livraison hors seuil : le problème est signalé avant de devenir une perte actée.
3. **Mémoire institutionnelle** — historique complet, photos-preuves, journal d'audit : le propriétaire ne dépend plus de la mémoire ou de la bonne foi du gérant.

Un quatrième bénéfice, plus tardif dans le discours mais réel : **le point financier et le rapprochement bancaire automatisés** remplacent un travail de comptabilité manuel récurrent — pertinent surtout au-delà d'une station.

Angle de positionnement : PumpIT ne se vend pas comme « un logiciel de gestion » mais comme un outil qui **détecte les fuites d'argent** dans l'exploitation — avec, dès la démonstration, des exemples tirés de l'activité réelle du prospect si possible (premiers jours d'essai sur ses propres données).

### 2.3 Canaux

| Canal | Rôle | Économie |
|---|---|---|
| **Démarchage direct** | Validation prix/discours, premiers clients de référence, cas d'usage à montrer | Coût marginal élevé par client (temps commercial), scalabilité faible |
| **Partenariat compagnie pétrolière** | Canal de volume — un contrat ouvre un réseau entier de stations | Coût d'acquisition élevé une fois (cycle de négociation long), puis quasi nul par station ajoutée |
| **Site vitrine (pumpits.fr)** | Génération de demandes de démo entrantes, vitrine du produit, grille de prix publique avec promotions | Coût marginal quasi nul, volume dépendant du trafic généré par les deux canaux ci-dessus et du bouche-à-oreille |
| **Présence physique en station** (flyers) | Visibilité auprès d'autres stations non clientes, amorce de conversation | Faible coût, portée locale, complète le démarchage direct |

### 2.4 Relation client

- **Onboarding accompagné** : création de compte, configuration de la station (seuils, offre, pays/devise), prise en main des rôles (gérant, pompiste, vendeuse).
- **Support réactif de proximité** : canal WhatsApp Business plutôt qu'un système de tickets occidental — cohérent avec les usages du marché cible. Module Assistance intégré à l'application pour les échanges tracés.
- **Auto-service pour l'essentiel du quotidien** : le produit est conçu pour que le gérant opère sans assistance une fois formé (champs guidés, erreurs bloquantes explicites, aide contextuelle par rôle dans l'application).
- **Relation de confiance long terme** avec le propriétaire/directeur, qui est le véritable décideur de renouvellement — le gérant est l'utilisateur quotidien mais rarement le payeur.

### 2.5 Sources de revenus

- **Abonnement récurrent mensuel par station**, trois paliers :
  - Essentiel — 25 000 F/mois
  - Pro — 50 000 F/mois (palier recommandé)
  - Maxi — 85 000 F/mois
- **Tarif volume négocié** pour un partenariat compagnie pétrolière, ancré sur le palier Maxi mais distinct de la grille publique.
- Revenu actuellement **100 % récurrent**, aucun revenu de mise en place/implémentation facturé séparément (l'onboarding est inclus) — à réévaluer si le coût de support par nouveau client augmente avec le volume.

### 2.6 Ressources clés

- **Le produit lui-même** : plateforme multi-tenant déployée (React/Vite + Supabase/Postgres, Vercel), avec isolation stricte des données par organisation (RLS), et un historique de fiabilisation (sécurité, exactitude des calculs financiers) qui constitue une barrière à l'entrée pour un concurrent qui partirait de zéro.
- **Les données de référence** : l'historique réel des stations pilotes (preuve de valeur immédiatement montrable).
- **La marque et le nom de domaine** (pumpits.fr / pro.pumpits.fr), charte graphique posée.
- **Le savoir-faire métier** (règles de commission carburant, anti-coulage, rapprochement bancaire) encodé dans le produit — difficile à répliquer sans la même proximité avec des stations réelles.

### 2.7 Activités clés

- **Développement et fiabilisation produit** (actuellement solo) — priorité à la correction rapide des écarts de calcul (la confiance du gérant/directeur dans les chiffres est la valeur centrale du produit).
- **Prospection et négociation** (direct + partenariat).
- **Onboarding et support client.**
- **Administration/exploitation de la plateforme** (backoffice PumpIT : supervision des clients, facturation, statistiques, gestion des agents commerciaux).

### 2.8 Partenariats clés

- **Compagnie(s) pétrolière(s)** — canal de distribution prioritaire (voir §4 Risques).
- **Fournisseur d'infrastructure** (Supabase pour la base/auth/Edge Functions, Vercel pour l'hébergement) — dépendance technique à surveiller mais standard pour ce type de SaaS, coût proportionnel à l'usage.
- **Opérateurs Mobile Money** (MTN/Moov) — moyen de paiement principal de la facturation.
- À construire : **réseau de gérants/propriétaires déjà clients** comme apporteurs d'affaires informels (bouche-à-oreille structuré).

### 2.9 Structure de coûts

Coûts actuels, modèle solo :

| Poste | Nature | Comportement à l'échelle |
|---|---|---|
| Infrastructure (Supabase + Vercel) | Variable, proportionnel au nombre de clients/volume de données | Faible à ce stade, à surveiller au-delà de quelques dizaines de clients |
| Temps fondateur (développement + vente + support) | Fixe (pas de salaire externe) | Point de bascule identifié : le support ne tiendra plus sur une seule personne une fois le volume monté — premier recrutement probable |
| Marketing (flyers, présence) | Faible, ponctuel | Croît avec l'extension géographique |
| Légal/conformité (CGU, structure de facturation) | Fixe, à engager avant le premier client externe | — |

Modèle à coûts marginaux faibles par client ajouté (SaaS multi-tenant classique) une fois l'infrastructure de support dimensionnée — la vraie contrainte de croissance est humaine (support, négociation partenariat), pas technique.

## 3. Unité économique (par station cliente)

Hypothèses de travail, à affiner avec les premières données réelles externes à Beaurivage/Vedoko :

- **Revenu mensuel moyen par station (ARPU)** : dépend du mix de paliers vendus — un ARPU de référence autour de **45 000 à 55 000 F/mois** est raisonnable si le palier Pro domine (effet d'ancrage recherché, voir `PLAN_COMMERCIAL.md` §5).
- **Coût marginal de service par station** : infrastructure quasi négligeable ; le coût réel est le temps de support, non encore mesuré à volume.
- **Commission commerciale** (agent apporteur d'affaires) : modèle déjà en place côté plateforme (`v_solde_commission_agent`) — un taux de commission, récurrent ou unique selon l'agent, est déduit du revenu avant marge nette pour les clients apportés par un commercial.
- **Churn** : aucune donnée encore significative (base de clients trop restreinte) — à instrumenter dès les premiers clients externes (le palier Essentiel marque explicitement le risque de résiliation la plus faible à justifier commercialement, voir `PLAN_COMMERCIAL.md`).

## 4. Risques du modèle

- **Dépendance au canal partenariat** : la stratégie recommandée privilégie un acteur unique (compagnie pétrolière) pour scaler vite en mode solo — un refus ferme ce canal et ralentit fortement la croissance. Mitigation : maintenir 2-3 conversations directes en parallèle pour ne pas dépendre d'un seul interlocuteur.
- **Concentration du risque produit** : développement solo — toute indisponibilité du fondateur est un point de défaillance unique pour le support ET l'évolution du produit.
- **Confiance dans les chiffres** : la proposition de valeur entière repose sur l'exactitude des calculs financiers (commission, écarts) — une erreur de calcul découverte par un client est un risque de confiance disproportionné par rapport à sa taille technique (déjà traité comme priorité absolue dans l'historique du projet).
- **Expansion géographique** : la fondation technique multi-pays existe, mais la langue de l'interface et les moyens de paiement locaux restent à construire avant une expansion réelle hors Bénin.
- **Cadre légal non finalisé** : CGU, structure juridique de facturation et garanties de confidentialité entre clients restent à sécuriser avant le premier client externe (voir `PLAN_COMMERCIAL.md` §9).

## 5. Leviers de croissance, par horizon

- **Court terme** : valider le prix auprès de 3-5 propriétaires réels ; signer le premier client hors Beaurivage/Vedoko pour valider l'onboarding en conditions réelles.
- **Moyen terme** : signer un partenariat pilote avec une compagnie pétrolière ; structurer le support (premier recrutement) avant que le volume ne le rende nécessaire dans l'urgence.
- **Long terme** : étendre la couverture géographique (Afrique de l'Ouest francophone) en s'appuyant sur la fondation multi-pays déjà construite ; envisager un palier ou une offre dédiée aux groupes multi-stations au-delà de Maxi si la demande le justifie.
