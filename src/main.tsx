import { lazy, StrictMode, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import { AuthProvider } from '@/lib/auth'
import { installFormValidation } from '@/lib/formValidation'
import { RequireAuth, RequireRole } from '@/components/AppLayout'
import { RootLayout } from '@/components/RootLayout'
import { notify, type Toast } from '@/components/Toaster'
import { LoginPage, SignupPage } from '@/pages/AuthPages'
import { NotFound, RouteError } from '@/pages/NotFound'

/** Chargement à la demande : chaque page est un fichier séparé, téléchargé au premier affichage. */
function page<M extends Record<string, unknown>>(load: () => Promise<M>, name: keyof M) {
  return lazy(() => load().then((m) => ({ default: m[name] as ComponentType })))
}

const DashboardPage = page(() => import('@/pages/DashboardPage'), 'DashboardPage')
const SettingsPage = page(() => import('@/pages/settings/SettingsPage'), 'SettingsPage')
const LocationsListPage = page(() => import('@/pages/settings/LocationsPages'), 'LocationsListPage')
const LocationFormPage = page(() => import('@/pages/settings/LocationsPages'), 'LocationFormPage')
const DepartmentsListPage = page(() => import('@/pages/settings/DepartmentsPages'), 'DepartmentsListPage')
const DepartmentFormPage = page(() => import('@/pages/settings/DepartmentsPages'), 'DepartmentFormPage')
const ScreeningTemplatesListPage = page(() => import('@/pages/settings/ScreeningTemplatesPages'), 'ScreeningTemplatesListPage')
const ScreeningTemplateDetailPage = page(() => import('@/pages/settings/ScreeningTemplatesPages'), 'ScreeningTemplateDetailPage')
const OpeningsListPage = page(() => import('@/pages/openings/OpeningsListPage'), 'OpeningsListPage')
const OpeningFormPage = page(() => import('@/pages/openings/OpeningFormPage'), 'OpeningFormPage')
const OpeningDetailPage = page(() => import('@/pages/openings/OpeningDetailPage'), 'OpeningDetailPage')
const ApplicationsPage = page(() => import('@/pages/applications/ApplicationsPage'), 'ApplicationsPage')
const AddCandidatePage = page(() => import('@/pages/applications/AddCandidatePage'), 'AddCandidatePage')
const CareersPage = page(() => import('@/pages/careers/CareersPage'), 'CareersPage')
const JobPage = page(() => import('@/pages/careers/JobPage'), 'JobPage')
const SpontaneousPage = page(() => import('@/pages/careers/SpontaneousPage'), 'SpontaneousPage')
const InterviewsPage = page(() => import('@/pages/InterviewsPage'), 'InterviewsPage')
const UsersPage = page(() => import('@/pages/settings/UsersPage'), 'UsersPage')
const ProfilePage = page(() => import('@/pages/settings/ProfilePage'), 'ProfilePage')
const AcceptInvitePage = page(() => import('@/pages/AcceptInvitePage'), 'AcceptInvitePage')
const ActivityLogPage = page(() => import('@/pages/settings/ActivityLogPage'), 'ActivityLogPage')
const EmailTemplatesListPage = page(() => import('@/pages/settings/EmailTemplatesPages'), 'EmailTemplatesListPage')
const EmailTemplateEditorPage = page(() => import('@/pages/settings/EmailTemplatesPages'), 'EmailTemplateEditorPage')
const ReportsPage = page(() => import('@/pages/ReportsPage'), 'ReportsPage')
const PrivacyPage = page(() => import('@/pages/LegalPages'), 'PrivacyPage')
const TermsPage = page(() => import('@/pages/LegalPages'), 'TermsPage')

declare module '@tanstack/react-query' {
  interface Register {
    /** Une mutation peut annoncer son succès : `meta: { success: { title, next } }`. */
    mutationMeta: { success?: Omit<Toast, 'id'> }
  }
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
  mutationCache: new MutationCache({
    onSuccess: (_data, _vars, _ctx, mutation) => {
      if (mutation.meta?.success) notify(mutation.meta.success)
    },
  }),
})

installFormValidation()

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/signup', element: <SignupPage /> },
      { path: '/invite/:token', element: <AcceptInvitePage /> },
      { path: '/privacy', element: <PrivacyPage /> },
      { path: '/terms', element: <TermsPage /> },
      // site carrières public (sans compte)
      { path: '/careers/:slug', element: <CareersPage /> },
      { path: '/careers/:slug/jobs/:openingId', element: <JobPage /> },
      { path: '/careers/:slug/candidature-spontanee', element: <SpontaneousPage /> },
      {
        element: <RequireAuth />,
        errorElement: <RouteError />,
        children: [
          { index: true, element: <Navigate to="/dashboard" replace /> },
          { path: 'dashboard', element: <DashboardPage /> },
          { path: 'openings', element: <OpeningsListPage /> },
          { path: 'openings/new', element: <RequireRole edit><OpeningFormPage /></RequireRole> },
          { path: 'openings/:id', element: <OpeningDetailPage /> },
          { path: 'openings/:id/edit', element: <RequireRole edit><OpeningFormPage key="edit" /></RequireRole> },
          { path: 'applications', element: <ApplicationsPage /> },
          { path: 'applications/new', element: <RequireRole edit><AddCandidatePage /></RequireRole> },
          { path: 'interviews', element: <InterviewsPage /> },
          { path: 'reports', element: <ReportsPage /> },
          { path: 'settings', element: <SettingsPage /> },
          { path: 'settings/locations', element: <LocationsListPage /> },
          { path: 'settings/locations/new', element: <RequireRole admin><LocationFormPage /></RequireRole> },
          { path: 'settings/locations/:id/edit', element: <RequireRole admin><LocationFormPage /></RequireRole> },
          { path: 'settings/departments', element: <DepartmentsListPage /> },
          { path: 'settings/departments/new', element: <RequireRole admin><DepartmentFormPage /></RequireRole> },
          { path: 'settings/departments/:id/edit', element: <RequireRole admin><DepartmentFormPage /></RequireRole> },
          { path: 'settings/users', element: <UsersPage /> },
          { path: 'settings/activity-log', element: <ActivityLogPage /> },
          { path: 'settings/email-templates', element: <EmailTemplatesListPage /> },
          { path: 'settings/email-templates/new', element: <RequireRole edit><EmailTemplateEditorPage /></RequireRole> },
          { path: 'settings/email-templates/:id', element: <EmailTemplateEditorPage /> },
          { path: 'settings/profile', element: <ProfilePage /> },
          { path: 'settings/screening-templates', element: <ScreeningTemplatesListPage /> },
          { path: 'settings/screening-templates/:id', element: <ScreeningTemplateDetailPage /> },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
)
