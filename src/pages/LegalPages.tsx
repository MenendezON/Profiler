import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { PublicShell } from '@/components/PublicChrome'
import { openCookieSettings } from '@/components/CookieConsent'

/*
 * Textes à faire relire par un juriste avant la mise en production.
 * Les éléments entre crochets [ ] sont à compléter avec les informations de l'éditeur.
 */
const EDITOR = {
  name: '[Raison sociale de l’éditeur]',
  address: '[Adresse du siège], Dakar, Sénégal',
  registry: '[RCCM] · [NINEA]',
  email: '[contact@votre-domaine.sn]',
  dpo: '[dpo@votre-domaine.sn]',
}
const UPDATED = '30 novembre 2026'

function LegalLayout({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <PublicShell>
      <article className="mx-auto max-w-3xl px-6 py-12">
        <p className="text-sm text-slate-600">Dernière mise à jour : {UPDATED}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-4 text-slate-700">{intro}</p>
        <div className="legal mt-10 space-y-8 text-[15px] leading-relaxed text-slate-700">{children}</div>
      </article>
    </PublicShell>
  )
}

function Section({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20">
      <h2 className="mb-3 text-lg font-semibold text-slate-900">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  )
}

export function PrivacyPage() {
  return (
    <LegalLayout
      title="Politique de confidentialité"
      intro="Cette politique explique quelles données personnelles Profiler traite, pourquoi, combien de temps et comment exercer vos droits. Elle s’applique aux candidats qui postulent via une page carrières et aux utilisateurs des équipes de recrutement."
    >
      <Section title="1. Qui est responsable de vos données ?">
        <p>
          <strong>Candidats :</strong> l’organisation qui publie l’offre (l’employeur) décide de l’usage de votre candidature ;
          elle est <em>responsable du traitement</em>. Profiler, édité par {EDITOR.name}, {EDITOR.address} ({EDITOR.registry}),
          agit pour son compte en qualité de <em>sous-traitant</em>.
        </p>
        <p><strong>Utilisateurs de l’application :</strong> {EDITOR.name} est responsable du traitement des données de votre compte.</p>
        <p>
          Ces traitements respectent la loi sénégalaise n° 2008-12 du 25 janvier 2008 sur la protection des données à caractère
          personnel et son décret d’application, sous le contrôle de la Commission de Protection des Données Personnelles (CDP).
        </p>
      </Section>

      <Section title="2. Données collectées">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Candidature :</strong> nom, prénom, e-mail, téléphone, ville, années d’expérience, compétences, CV, lettre de motivation, réponses au questionnaire de l’offre.</li>
          <li><strong>Évaluation :</strong> score calculé automatiquement, étape du recrutement, notes et comptes rendus d’entretien des recruteurs.</li>
          <li><strong>Compte utilisateur :</strong> nom, e-mail professionnel, organisation, rôle, mot de passe (stocké chiffré, jamais lisible).</li>
          <li><strong>Sécurité :</strong> journal des actions dans l’application, tentatives de connexion échouées, adresse IP lors de l’envoi d’une candidature (anti-spam).</li>
          <li><strong>Mesure d’audience</strong> (uniquement avec votre accord) : pages vues, navigateur, pays, sans identifiant personnel.</li>
        </ul>
      </Section>

      <Section title="3. Pourquoi et sur quelle base ?">
        <ul className="list-disc space-y-1 pl-5">
          <li>Étudier votre candidature et vous recontacter — mesures précontractuelles prises à votre demande.</li>
          <li>Fournir le service aux équipes de recrutement — exécution du contrat.</li>
          <li>Sécuriser le service (verrouillage après 3 échecs de connexion, lutte contre le spam) — intérêt légitime.</li>
          <li>Mesurer l’audience — votre consentement, retirable à tout moment.</li>
        </ul>
        <p>
          <strong>Score automatique :</strong> le score aide les recruteurs à trier les candidatures selon les critères de l’offre
          (compétences, expérience, ville, réponses). Il ne prend jamais seul une décision : un recruteur examine toujours les candidatures.
          Vous pouvez demander une intervention humaine et des explications sur ce score.
        </p>
      </Section>

      <Section title="4. Qui peut voir vos données ?">
        <p>
          Seuls les membres de l’équipe de recrutement de l’organisation concernée y ont accès, selon leur rôle. Chaque organisation
          est isolée des autres dans la base de données. Nous ne vendons ni ne louons aucune donnée.
        </p>
        <p>
          Hébergeurs techniques : Supabase (base de données, fichiers, authentification) et Vercel (diffusion du site). Leurs serveurs
          peuvent se situer hors du Sénégal ; ces transferts sont encadrés par des engagements contractuels de protection et déclarés
          auprès de la CDP conformément à la loi.
        </p>
      </Section>

      <Section title="5. Durées de conservation">
        <ul className="list-disc space-y-1 pl-5">
          <li>Candidatures : 2 ans après le dernier contact, sauf demande de suppression anticipée ou accord pour une durée plus longue.</li>
          <li>Comptes utilisateurs : pendant toute la durée du contrat, puis suppression sous 3 mois.</li>
          <li>Journal d’activité : 1 an.</li>
          <li>Tentatives de connexion échouées : jusqu’à la connexion réussie suivante ; verrouillage de 15 minutes.</li>
          <li>Adresses IP liées à l’envoi d’une candidature : 24 heures.</li>
        </ul>
      </Section>

      <Section id="cookies" title="6. Cookies et stockage local">
        <p>
          Nécessaires (sans consentement) : la session de connexion, vos brouillons de formulaires (le temps de l’onglet) et votre choix
          concernant les cookies. Optionnelle : la mesure d’audience Vercel Web Analytics, chargée uniquement si vous l’acceptez.
          Aucun cookie publicitaire n’est utilisé.
        </p>
        <p>
          <button type="button" onClick={openCookieSettings} className="font-medium text-brand-700 underline-offset-2 hover:underline">
            Modifier mes choix de cookies
          </button>
        </p>
      </Section>

      <Section title="7. Sécurité">
        <p>
          Connexion chiffrée (HTTPS forcé), mots de passe hachés, verrouillage du compte pendant 15 minutes après 3 essais incorrects,
          déconnexion automatique après 15 minutes d’inactivité, cloisonnement des données par organisation et droits par rôle.
        </p>
      </Section>

      <Section title="8. Vos droits">
        <p>
          Vous disposez d’un droit d’accès, de rectification, d’opposition et de suppression de vos données. Candidats : adressez-vous
          d’abord à l’organisation à laquelle vous avez postulé ; vous pouvez aussi écrire à {EDITOR.dpo}, nous transmettrons votre demande.
          Réponse sous un mois. Vous pouvez saisir la CDP (www.cdp.sn) si vous estimez que vos droits ne sont pas respectés.
        </p>
      </Section>

      <Section title="9. Contact">
        <p>{EDITOR.name} — {EDITOR.address} — {EDITOR.email}</p>
      </Section>
    </LegalLayout>
  )
}

export function TermsPage() {
  return (
    <LegalLayout
      title="Conditions générales d’utilisation"
      intro="Ces conditions encadrent l’utilisation de Profiler, logiciel de suivi des candidatures, par les organisations clientes, leurs utilisateurs et les candidats qui postulent via les pages carrières."
    >
      <Section title="1. Éditeur">
        <p>Profiler est édité par {EDITOR.name}, {EDITOR.address}, {EDITOR.registry}. Contact : {EDITOR.email}.</p>
      </Section>

      <Section title="2. Objet du service">
        <p>
          Profiler permet à une organisation de publier des offres d’emploi, de recevoir et d’évaluer des candidatures, de planifier des
          entretiens et de suivre ses recrutements. Les candidats peuvent consulter les offres publiées et postuler sans créer de compte.
        </p>
      </Section>

      <Section title="3. Comptes et accès">
        <ul className="list-disc space-y-1 pl-5">
          <li>Le créateur d’un espace en devient administrateur et invite les membres de son équipe avec un rôle : administrateur, recruteur ou lecteur.</li>
          <li>Chaque utilisateur garde ses identifiants confidentiels. Après 3 essais incorrects, le compte est verrouillé 15 minutes.</li>
          <li>Après 15 minutes d’inactivité dans le navigateur, la session est fermée ; la saisie en cours est conservée.</li>
        </ul>
      </Section>

      <Section title="4. Engagements de l’organisation cliente">
        <ul className="list-disc space-y-1 pl-5">
          <li>Publier des offres réelles, licites et non discriminatoires, conformes au Code du travail sénégalais.</li>
          <li>N’utiliser les données des candidats que pour le recrutement, et les informer de l’usage de leurs données.</li>
          <li>Ne pas fonder une décision de refus sur le seul score automatique.</li>
          <li>Respecter les durées de conservation et répondre aux demandes des candidats.</li>
        </ul>
      </Section>

      <Section title="5. Engagements des candidats">
        <p>
          Fournir des informations exactes, ne déposer que des documents dont vous êtes l’auteur, sans contenu illicite ni logiciel
          malveillant. Les envois automatisés (robots) sont interdits et bloqués.
        </p>
      </Section>

      <Section title="6. Disponibilité et responsabilité">
        <p>
          L’éditeur met en œuvre les moyens raisonnables pour assurer la disponibilité et la sécurité du service, sans garantie
          d’absence d’interruption. Il n’est pas partie aux décisions de recrutement, qui relèvent de la seule organisation cliente.
        </p>
      </Section>

      <Section title="7. Données personnelles">
        <p>Le traitement des données est décrit dans la <Link to="/privacy" className="font-medium text-brand-700 hover:underline">politique de confidentialité</Link>.</p>
      </Section>

      <Section title="8. Propriété intellectuelle">
        <p>
          Le logiciel, sa marque et son interface appartiennent à l’éditeur. Les offres et les données saisies restent la propriété de
          l’organisation cliente ; les candidatures restent celles des candidats.
        </p>
      </Section>

      <Section title="9. Résiliation">
        <p>
          L’organisation peut fermer son espace à tout moment ; ses données sont exportables puis supprimées sous 3 mois. L’éditeur peut
          suspendre un compte en cas de manquement grave à ces conditions, après notification sauf urgence.
        </p>
      </Section>

      <Section title="10. Droit applicable">
        <p>
          Ces conditions sont régies par le droit sénégalais. À défaut d’accord amiable, tout litige relève du Tribunal de commerce
          hors classe de Dakar.
        </p>
      </Section>
    </LegalLayout>
  )
}
