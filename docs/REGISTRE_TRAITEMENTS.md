# Registre des traitements de données personnelles — PumpIT Pro

Dette technique, Lot 6 (`docs/PLAN_DETTE_TECHNIQUE.md`). Inventaire technique des
données personnelles réellement stockées, point de départ pour la mise en
conformité — **pas un avis juridique**. Les durées de conservation marquées
« à confirmer » doivent être validées avec un conseil juridique/l'APDP avant d'être
appliquées ou communiquées à un client.

## Cadre légal applicable

- **Bénin** : Loi n°2017-20 du 20 avril 2018 portant Code du numérique en
  République du Bénin, Livre 5 (protection des données à caractère personnel),
  modifiée par la loi n°2020-35 du 6 janvier 2021. Autorité de contrôle :
  **APDP** (Autorité de Protection des Données Personnelles).
- **Pays réellement configurés** aujourd'hui dans `pays` : Bénin (`BJ`, actif,
  seul pays avec une organisation cliente réelle) et Niger (`NJ`, actif dans le
  référentiel, **aucune organisation réelle n'y est encore rattachée** —
  `select distinct pays from organisations` ne renvoie que « Bénin » à ce jour).
  Le Burkina Faso, cité dans le plan de dette technique, **n'existe pas** dans le
  référentiel `pays` au moment de la rédaction — à ajouter avec son propre cadre
  légal le jour où un client y est réellement créé, pas avant.
- **Hébergement** : Supabase (infrastructure AWS eu-west-1, Irlande) — à
  documenter dans toute politique de confidentialité communiquée aux clients
  (transfert hors zone CEDEAO/UEMOA).

## Méthode

Inventaire par lecture directe du schéma de production (`\d <table>`) et du code,
pas par recherche de mots-clés seule — pour chaque table, confirmation des colonnes
réellement personnelles plutôt qu'une liste supposée.

## 1. Comptes et équipe (`profiles`, `auth.users`)

| Donnée | Table.colonne | Finalité | Base légale (à confirmer) | Conservation actuelle |
|---|---|---|---|---|
| Email | `auth.users.email` | Authentification | Exécution du contrat de service | Tant que le compte existe |
| Nom complet | `profiles.full_name` | Identification dans l'équipe, traçabilité des saisies | Exécution du contrat | Tant que le compte existe |
| Salaire mensuel | `profiles.salaire_mensuel` | Suivi RH interne du client (paie) | Intérêt légitime du client employeur | Tant que le compte existe |
| Statut CNSS, visite médicale, assurance maladie | `profiles.cnss_declare`, `visite_medicale_le`, `visite_medicale_mois`, `assurance_maladie_fin` | Conformité sociale du client (Code du travail) | Obligation légale du client employeur | Tant que le compte existe |
| Type/fin de contrat | `profiles.contrat_type`, `contrat_fin` | Gestion RH | Exécution du contrat | Tant que le compte existe |
| Commission (taux/type) | `profiles.commission_type`, `commission_taux` | Rémunération variable | Exécution du contrat | Tant que le compte existe |

**Aucune durée de conservation automatique** (pas de purge programmée) — confirmé
par absence de tout job de nettoyage sur `profiles`/`auth.users` dans les
migrations. Seul mécanisme de fin de vie : résiliation client (voir
`supabase/migration_v212_resiliation_client_export_anonymisation.sql`, Lot 6) —
anonymise `full_name`, pas de suppression de compte sauf usage de
`delete_organisation()` (suppression dure, distincte).

## 2. Clients finaux de la station (`clients`)

| Donnée | Table.colonne | Finalité | Conservation actuelle |
|---|---|---|---|
| Nom | `clients.nom` | Gestion du crédit carburant/boutique | Tant que le client existe |
| Téléphone | `clients.telephone` | Contact | Tant que le client existe |

Anonymisable via `anonymiser_organisation()` (Lot 6).

## 3. Photos et pièces jointes

11 tables portent un chemin vers le bucket Storage privé `bordereaux`
(`attachments`, `assistance_messages`, `charges`, `client_remboursements`,
`compte_bancaire_mouvements`, `deposits`, `dettes_personnel_remboursements`,
`expenses`, `gaz_promo_receptions`, `order_receptions` → `photo_path` ;
`inspections` → `fiche_photo_path`). Accès gated par policy RLS `can_read_photo`,
lien signé d'1h (`src/lib/photos.jsx`, revu et jugé correct au sous-point
« Sécurité » de ce lot). Peuvent contenir des visages, plaques, documents
d'identité selon ce qui est photographié (bordereau, pièce comptable) — **aucune
classification automatique du contenu des photos n'existe**, à traiter au cas par
cas par le client. Suppression Storage : manuelle (SQL n'y a pas accès), via
`delete_organisation()` ou l'anonymisation.

## 4. Journaux de connexion (`connexions_log`)

**Table globale, hors `organisation_id`** — contrairement à toutes les autres
tables du schéma. `user_id` (nullable) + `email_tentative` (texte libre, peut être
une adresse erronée/inconnue, pas forcément un vrai compte). Finalité :
sécurité (détection de tentatives suspectes), lue via `connexions_plateforme()`,
réservée aux agents avec la permission `agents`. Conservation actuelle :
**illimitée, aucune purge**. Seules les lignes où `user_id` est résolu vers un
profil d'une organisation résiliée peuvent être anonymisées (Lot 6) ; les
tentatives à email inconnu ne sont rattachables à personne de façon fiable.

**Point ouvert, à trancher** : une purge automatique des lignes de plus de N mois
(ex. 12) réduirait le risque sans perdre l'utilité sécurité à court terme — pas
implémentée dans ce lot (changerait un comportement existant, hors périmètre
"inventaire").

## 5. Données pré-client (`demo_requests`)

Nom, email, téléphone d'un prospect ayant demandé une démo (vitrine) — table
globale, hors `organisation_id` (cohérent : pas encore client). Conservation
actuelle : illimitée, aucune purge. **Point ouvert** : une durée de conservation
courte (ex. 6-12 mois sans suite) serait plus défendable qu'une conservation
indéfinie — à trancher avec l'utilisateur.

## 6. Journaux d'activité plateforme (`activite_backoffice`, `notification_log`)

- `activite_backoffice.changed_by_email` : email de l'agent/admin ayant fait une
  action sensible (audit interne PumpIT, pas client). Conservation illimitée,
  cohérent avec un usage de preuve/audit — pas de changement recommandé ici.
- `notification_log.destinataire_email` : email du destinataire d'une
  notification envoyée. Conservation illimitée.

## 7. Texte libre narratif — limite connue

`attachments.note`, les motifs de `demandes_explication`, et tout autre champ
texte libre peuvent contenir un nom ou un détail personnel tapé à la main par un
utilisateur. **Aucun outil automatique de ce registre ou de l'anonymisation
(Lot 6) ne peut détecter ça de façon fiable** — signalé comme limite, pas une
tâche réalisable dans ce lot.

## Droits des personnes (export / suppression / rectification)

- **Export** : `export_organisation_donnees()` (Lot 6) couvre tout le schéma
  `public` pour une organisation entière, pas encore un export **individuel**
  (un seul employé/client au sein d'une organisation active) — à construire
  séparément si un employé exerce son droit d'accès sans que son organisation ne
  résilie.
- **Suppression/anonymisation sur demande** : possible aujourd'hui seulement au
  niveau d'une organisation entière (`delete_organisation()` ou
  `anonymiser_organisation()`), pas au niveau d'une seule personne au sein d'une
  organisation active (ex. un employé qui quitterait le client sans que le client
  lui-même ne résilie) — **point ouvert**, à trancher selon le volume réel de
  demandes individuelles attendu.
- **Rectification** : déjà possible via les écrans existants (Stations.jsx pour
  les employés, Clients.jsx pour l'organisation elle-même) — rien à ajouter ici.

## Reste à faire (hors ce lot)

- [ ] Décider des durées de conservation pour `connexions_log` et
  `demo_requests` (actuellement illimitées) — avec l'utilisateur, pas une
  décision technique seule.
- [ ] Export/suppression au niveau d'une seule personne (pas toute
  l'organisation) si le volume de demandes individuelles le justifie.
- [ ] Faire valider ce registre par un conseil juridique/l'APDP avant toute
  communication externe (politique de confidentialité, réponse à un client).
