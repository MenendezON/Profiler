import { Link } from 'react-router'
import { Building2, ClipboardList, History, Mail, MapPin, UserCircle, Users } from 'lucide-react'
import { Badge, Card, PageHeader } from '@/components/ui'
import { CopyField } from '@/components/CopyField'
import { useProfile } from '@/lib/auth'
import { careersUrl } from '@/lib/careers'

const sections = [
  { to: '/settings/locations', title: 'Sites', description: 'Bureaux et sites de vos offres.', icon: MapPin, ready: true },
  { to: '/settings/departments', title: 'Départements', description: 'Équipes responsables des offres.', icon: Building2, ready: true },
  { to: '/settings/screening-templates', title: 'Questionnaires', description: 'Modèles de questions réutilisables pour les candidatures.', icon: ClipboardList, ready: true },
  { to: '/settings/users', title: 'Utilisateurs', description: 'Invitez des recruteurs et gérez les rôles.', icon: Users, ready: true },
  { to: '/settings/profile', title: 'Mon profil', description: 'Votre nom, votre fonction et votre mot de passe.', icon: UserCircle, ready: true },
  { to: '/settings/email-templates', title: "Modèles d'e-mail", description: 'Messages envoyés aux candidats.', icon: Mail, ready: true },
  { to: '/settings/activity-log', title: "Journal d'activité", description: 'Qui a modifié quoi, et quand.', icon: History, ready: true },
]

export function SettingsPage() {
  const { data: profile } = useProfile()
  return (
    <>
      <PageHeader title="Paramètres" description="Configurez Profiler pour votre organisation." />
      {profile?.company && (
        <Card className="mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <div className="flex-1">
            <h2 className="font-semibold text-slate-900">Page carrières</h2>
            <p className="mt-1 text-sm text-slate-500">
              Partagez ce lien sur votre site, LinkedIn ou WhatsApp. Il présente vos offres <strong>publiées</strong> et permet aux candidats de postuler avec leur CV.
            </p>
          </div>
          <div className="sm:w-96"><CopyField value={careersUrl(profile.company.slug)} label="Lien de la page carrières" /></div>
        </Card>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {sections.map(({ to, title, description, icon: Icon, ready }) => {
          const body = (
            <Card className={ready ? 'h-full p-5 transition-colors hover:border-brand-300' : 'h-full p-5 opacity-60'}>
              <div className="flex items-start justify-between">
                <div className="rounded-lg bg-brand-50 p-2.5 text-brand-700"><Icon className="size-5" /></div>
                {!ready && <Badge>Bientôt</Badge>}
              </div>
              <h2 className="mt-4 font-semibold text-slate-900">{title}</h2>
              <p className="mt-1 text-sm text-slate-500">{description}</p>
            </Card>
          )
          return ready ? <Link key={to} to={to}>{body}</Link> : <div key={to}>{body}</div>
        })}
      </div>
    </>
  )
}
