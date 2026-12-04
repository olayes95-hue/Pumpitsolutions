import { useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth.jsx'
import { Panel } from '../ds/pumpit/components/core/Panel.jsx'
import { Icon } from '../ds/pumpit/components/core/Icon.jsx'
import { Button } from '../ds/pumpit/components/core/Button.jsx'

const ROLE_LABEL = { super_admin: 'Super administrateur', admin: 'Administrateur', support: 'Support', comptable: 'Comptable', commercial: 'Commercial' }

function StepNum({ n }) {
  return <span style={{ width: 24, height: 24, borderRadius: '50%', background: 'var(--accent-quiet)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto', font: 'var(--fw-semibold) 14px/1.25 var(--font-data)' }}>{n}</span>
}

function StepPanel({ n, title, action, children }) {
  return (
    <Panel>
      <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-4)', marginBottom: 'var(--sp-4)', flexWrap: 'wrap' }}>
        {n != null && <StepNum n={n} />}
        <h2 style={{ font: 'var(--fw-semibold) 15px/1.2 var(--font-ui)', color: 'var(--text-primary)', margin: 0, flex: 1 }}>{title}</h2>
        {action}
      </div>
      <ul style={{ lineHeight: 1.9, fontSize: 15, margin: 0, paddingLeft: 18, color: 'var(--text-body)' }}>{children}</ul>
    </Panel>
  )
}

function Faq({ q, children }) {
  return (
    <details style={{ marginBottom: 'var(--sp-3)' }}>
      <summary style={{ font: 'var(--fw-semibold) 15px/1.3 var(--font-ui)', color: 'var(--text-primary)', cursor: 'pointer' }}>{q}</summary>
      <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', marginTop: 'var(--sp-2)' }}>{children}</p>
    </details>
  )
}

// Guide du backoffice PumpIT (équipe interne, distincte des clients) — une section par
// permission réellement accordée à l'agent connecté, même principe que l'Aide côté client
// (src/pages/Aide.jsx) : le contenu s'adapte au rôle au lieu d'un script fixe unique, étant
// donné que super_admin/admin/commercial/support/comptable ont des métiers très différents.
export default function Aide() {
  const nav = useNavigate()
  const { profile, agentCan } = useAuth()
  const role = profile?.plateforme_role
  const roleLabel = ROLE_LABEL[role] || 'Agent PumpIT'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-5)' }}>
      <Panel>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--sp-4)', marginBottom: 'var(--sp-3)' }}>
          <Icon name="circle-question-mark" size={18} color="var(--accent)" />
          <h2 style={{ font: 'var(--fw-semibold) 15px/1.2 var(--font-ui)', color: 'var(--text-primary)', margin: 0 }}>Guide du backoffice PumpIT</h2>
        </div>
        <p style={{ font: '400 14px/1.4 var(--font-ui)', color: 'var(--text-muted)', margin: 0 }}>
          Vous êtes connecté en tant que <b>{roleLabel}</b>. Ce qui suit ne montre que les rubriques réellement accessibles à votre rôle — la base applique les mêmes permissions à chaque lecture et à chaque action, ce guide ne fait qu'en refléter le résultat.
        </p>
      </Panel>

      {agentCan('supervision') && (
        <StepPanel title="Supervision et statistiques" action={<Button size="sm" onClick={() => nav('/admin')}>Aller à Supervision</Button>}>
          <li><b>Supervision</b> : liste de tous les clients avec leur état (essai, actif, retard, suspendu), leurs stations, leurs alertes et factures impayées.</li>
          <li><b>Statistiques</b> : revenu facturé dans le temps (MRR), conversion essai → payant, répartition par pays, performance par commercial, et combien de clients sont en résultat positif/négatif ce mois-ci.</li>
          <li>Un client apparaît grisé ou absent ? Vérifiez qu'il n'est pas hors de votre périmètre (un commercial ne voit que les clients qu'il a lui-même apportés, sauf s'il a aussi la permission « équipe »).</li>
        </StepPanel>
      )}

      {agentCan('clients') && (
        <StepPanel title="Clients et demandes de démo" action={<Button size="sm" onClick={() => nav('/admin/clients')}>Aller à Clients</Button>}>
          <li>Onglet <b>Clients</b> : fiche complète (stations, équipe, abonnement, pays/devise, impôt sur les résultats) — cliquez une ligne pour l'ouvrir.</li>
          <li>Onglet <b>Demandes de démo</b> (sous-onglet de Clients) : chaque demande venue de pumpits.fr, avec son pays — à transformer en client ou à classer.</li>
          <li>Le champ <b>pays</b> d'un client pilote sa devise d'affichage et son taux d'impôt sur les résultats dans toute l'application — à vérifier à la création d'un client hors Bénin.</li>
        </StepPanel>
      )}

      {agentCan('offres') && (
        <StepPanel title="Offres et fonctions" action={<Button size="sm" onClick={() => nav('/admin/offres')}>Aller à Offres</Button>}>
          <li>Les trois paliers (Essentiel / Pro / Maxi) et leur prix mensuel — modifiable ici, répercuté immédiatement sur la grille publique de pumpits.fr.</li>
          <li>Les <b>fonctions incluses</b> par offre (finance, prévision, bordereaux OCR, audit…) : une case décochée retire l'accès à la fonction pour tous les clients de cette offre, sans toucher à leurs données.</li>
          <li>Les <b>promotions</b> (remise temporaire sur une offre) : affichées automatiquement sur pumpits.fr pendant leur période de validité, avec le gain affiché au client.</li>
        </StepPanel>
      )}

      {agentCan('facturation') && (
        <StepPanel title="Comptabilité" action={<Button size="sm" onClick={() => nav('/admin/comptabilite')}>Aller à Comptabilité</Button>}>
          <li>Factures émises par client, leur statut (émise, payée, en retard, annulée) et le total impayé.</li>
          <li>Le 1er de chaque mois, chaque directeur reçoit par e-mail l'export financier de sa ou ses stations ; le 1er janvier, le bilan annuel — automatique, rien à déclencher ici.</li>
        </StepPanel>
      )}

      {agentCan('assistance') && (
        <StepPanel title="Assistance" action={<Button size="sm" onClick={() => nav('/admin/assistance')}>Aller à Assistance</Button>}>
          <li>Boîte de réception des demandes envoyées par les directeurs/gérants depuis leur application — répondez directement, le client reçoit la réponse dans son propre espace Assistance.</li>
          <li>Une pastille sur l'icône du menu indique le nombre de demandes non lues, rafraîchie toutes les 30 secondes.</li>
        </StepPanel>
      )}

      {agentCan('agents') && (<>
        <StepPanel title="Équipe PumpIT" action={<Button size="sm" onClick={() => nav('/admin/equipe')}>Aller à Équipe PumpIT</Button>}>
          <li><b>Créer un nouvel agent</b> : compte directement opérationnel, non rattaché à une station — contrairement à un compte client. Un lien d'initialisation de mot de passe est envoyé automatiquement.</li>
          <li><b>Rattacher un compte existant</b> : donne un rôle backoffice à un e-mail déjà inscrit côté client (ex. un directeur qui devient aussi commercial) — le compte garde son accès client en plus de son nouveau rôle PumpIT. Aucun lien de mot de passe n'est renvoyé dans ce cas : par sécurité, ce flux ne doit jamais permettre de reprendre le mot de passe d'un compte qui existe déjà.</li>
          <li>Pour un commercial : son <b>solde de commission</b> (dû − déjà versé) se calcule automatiquement sur les clients qu'il a apportés — visible dans Statistiques → Performance commerciale.</li>
        </StepPanel>
        <StepPanel title="Journal d'activité" action={<Button size="sm" onClick={() => nav('/admin/activite')}>Aller au Journal d'activité</Button>}>
          <li>Onglet <b>Journal</b> : chaque modification faite par un membre de l'équipe PumpIT (rôle changé, offre modifiée, etc.).</li>
          <li>Onglet <b>Connexions</b> : qui s'est connecté, où, et les tentatives échouées.</li>
          <li>Onglet <b>Activité clients</b> : dernière activité de chaque client, tous pays confondus.</li>
        </StepPanel>
      </>)}

      {agentCan('notifications') && (
        <StepPanel title="Notifications" action={<Button size="sm" onClick={() => nav('/admin/notifications')}>Aller à Notifications</Button>}>
          <li>Règles d'alerte envoyées automatiquement aux clients (saisie manquante, écart de caisse…) — modifiables ici sans toucher au code.</li>
        </StepPanel>
      )}

      {agentCan('reglages') && (
        <StepPanel title="Réglages plateforme" action={<Button size="sm" onClick={() => nav('/admin/reglages')}>Aller à Réglages</Button>}>
          <li>Paramètres globaux de la plateforme (hors paramètres propres à chaque client, qui restent dans leur propre espace Stations & équipe).</li>
        </StepPanel>
      )}

      <Panel title="Questions fréquentes">
        <Faq q="Je ne vois pas une rubrique dont j'ai besoin ?">Les rubriques affichées dépendent des permissions de votre rôle backoffice — demandez à un super administrateur ou administrateur de les ajuster.</Faq>
        <Faq q="Quelle différence entre « Administrateur » et « Super administrateur » ?">L'Administrateur a les mêmes permissions opérationnelles que le Super administrateur, mais ne peut jamais modifier les rôles/permissions de la plateforme ni le contenu du site vitrine — une limite posée au niveau de la base, pas seulement de l'affichage.</Faq>
        <Faq q="Un agent commercial peut-il voir tous les clients ?">Non, sauf s'il a en plus la permission « équipe » (agents) : par défaut, un commercial ne voit que les clients qu'il a lui-même apportés (son périmètre).</Faq>
        <Faq q="Mot de passe oublié ?">Cliquez « Mot de passe oublié ? » sur l'écran de connexion : un lien de réinitialisation vous est envoyé par e-mail.</Faq>
      </Panel>
    </div>
  )
}
