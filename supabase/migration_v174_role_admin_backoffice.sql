-- ============================================================
--  MIGRATION v174 — Rôle "Administrateur" dérivé de super_admin.
--
--  Demande utilisateur : un rôle "admin" pour le back-office, avec
--  les mêmes droits opérationnels que super_admin, mais PAS la place
--  de super_admin lui-même — à assigner à Rachad à la place.
--
--  Vérifié : is_platform_admin() (qui gère plateforme_roles,
--  roles/permissions/role_permissions globaux, notification_rules,
--  vitrine_contenu, factures…) est câblée en dur sur
--  plateforme_role = 'super_admin' — un rôle "admin" différent n'aura
--  donc JAMAIS ces droits-là, quels que soient ses `permissions`
--  (agent_can, lui, est bien basé sur le tableau `permissions`).
--  Garde-fou déjà présent dans le schéma, pas quelque chose à ajouter.
--
--  Au passage (signalement utilisateur) : un compte agent existait déjà
--  comme gérant d'un client AVANT la tentative de création d'agent —
--  "Créer un nouvel agent" est alors tombé sur le même e-mail et a
--  basculé sur le rattachement d'un compte existant (agent_definir),
--  qui ne touche jamais à l'organisation ni au rôle tenant
--  (comportement voulu pour un vrai double rôle, comme pour un autre
--  profil déjà vu plus tôt). Ici ce n'était pas voulu — traité à part,
--  en une commande non versionnée (pas d'adresse email réelle dans
--  l'historique git), pas dans ce fichier.
--
--  À exécuter dans Supabase > SQL Editor > Run (après v173).
-- ============================================================

begin;

insert into public.plateforme_roles (key, label, description, permissions, ordre)
select 'admin', 'Administrateur', 'Mêmes droits opérationnels que le Super administrateur, sans la gestion des rôles/permissions de la plateforme elle-même.',
       permissions, 0
from public.plateforme_roles where key = 'super_admin'
on conflict (key) do nothing;

commit;
