# Profiler — Applicant Tracking (React + Supabase)

Profiler is an applicant tracking system: publish job openings, move candidates through a hiring pipeline, and keep recruiting settings (locations, departments, screening forms) in one place.

This branch (`react-supabase`) is the rewrite of the original Laravel 11 / Jetstream / Livewire app (still on `dev`) to **React + Supabase**.

## Stack

- **Frontend:** Vite 8, React 19, TypeScript, React Router 8, TanStack Query, Tailwind CSS 4, lucide-react
- **Backend:** Supabase (Postgres, Auth, Row Level Security) — project `Profiler` (`uhcxmvxvppiskkiwngez`, eu-west-1)

## Getting started

```bash
npm install
cp .env.example .env    # already points at the Profiler Supabase project
npm run dev             # http://localhost:5173
```

Open `/signup`, create an account with your organization name. Sign-up creates the company and makes you its admin.

> Supabase Auth requires email confirmation by default. For local testing you can turn it off in
> Supabase Dashboard → Authentication → Sign In / Providers → Email → "Confirm email",
> and set Site URL to `http://localhost:5173` under Authentication → URL Configuration.

## Data model & security

Every business table carries a `company_id`. RLS policies restrict each signed-in user to rows of their own company, and `company_id` defaults to the caller's company, so the client never sends it.

| Laravel table          | Supabase table          | Notes |
|------------------------|-------------------------|-------|
| `users`                | `auth.users` + `profiles` | Passwords handled by Supabase Auth |
| `companies`            | `companies`             | |
| `locations`            | `locations`             | `code_postal` → `postal_code` |
| `departments`          | `departments`           | |
| `screeningquestions`   | `screening_templates`   | `data` → `name` |
| `questions`            | `questions`             | `screeningquestion_id` → `template_id`, new `position`, `options text[]` for predefined answers, `type` limited to 8 field types |
| `openings`             | `openings`              | `status` is an enum; `user_id` → `created_by`; `code` auto-generated per company (`FABR-001`) when blank |
| `applicants`           | `applicants`            | **added `company_id`** (was missing → data leaked across companies); `skills` is `text[]`; one record per email per company; CV paths point to Storage |
| —                      | `interviews`            | new: one row per interview, linked to an application; venue, interviewer and application must be in the same company |
| `openingapplicants`    | `opening_applicants`    | own `id`, `stage` enum, unique (opening, applicant) incl. one talent-pool row, `answers jsonb` for screening answers. Read through the `applications` view |

Migrations live in `supabase/migrations/` and are already applied to the project. Tenancy helpers live in a non-exposed `private` schema. Triggers stop non-admins from changing their role/status, stop anyone from switching companies, and stop an opening from referencing another company's location, department or template.

CVs and cover letters live in the private Storage bucket `resumes` under `<company_id>/<applicant_id>/`. Storage policies only let a company read or write its own folder; the app opens files through 10-minute signed URLs.

### Public careers page

`/careers/<company-slug>` lists a company's **published** openings; `/careers/<slug>/jobs/<id>` shows one and takes applications (no account needed). The company link is in **Settings**, and each published opening shows its own application link.

Anonymous visitors have **no table privileges at all**. They only call three `SECURITY DEFINER` functions, which Supabase's advisor lists as warnings on purpose:

| Function | What it allows |
|---|---|
| `get_careers_page(slug)` | Company name + published openings |
| `get_public_opening(slug, id)` | One published opening + its screening questions |
| `submit_application(...)` | Validates name/email/phone/city/experience, the CV upload, required answers and allowed options; reuses the candidate by email; refuses duplicates; source = "Career page" |

Candidates upload files insert-only to `<company_id>/applications/<random>/` — only for companies with a published opening, and they can't list or read anything back.

Known limits: no CAPTCHA/rate limiting yet, and a file uploaded by a candidate who then abandons the form stays in Storage.

Deploying: the SPA needs a catch-all rewrite to `index.html` so `/careers/...` links work — `vercel.json` (Vercel) and `public/_redirects` (Netlify) are included.

### Team & roles

| Role | Can do |
|---|---|
| **Admin** | Everything, plus users & invitations, locations, departments |
| **Recruiter** | Openings, screening templates, candidates, applications, interviews, CV uploads |
| **Viewer** | Read everything (incl. opening CVs), change nothing except their own name |

Roles are enforced by RLS (`private.can_edit()`, `private.is_company_admin()`) and Storage policies; the UI only hides what a role can't use. Deactivated users get no rows at all. A trigger keeps at least one active admin per company.

Invitations: an admin creates one in **Settings → Users** and shares the link (copy or prefilled email). `/invite/<token>` lets the person set a password; the sign-up trigger checks the token, the email and expiry, then adds them to the company with the chosen role instead of creating a new company. Someone who already has a Profiler account can't join a second company yet.

### Activity log, email templates, reports

- `activity_log` is written **only** by `SECURITY DEFINER` triggers (`private.trg_log_*`); members can read their company's log through `activity_feed`, nobody can edit or delete it. The candidate's history survives the candidate's deletion.
- Emails open in the user's own mail app (`mailto:`); `log_email_prepared()` lets editors add "Email to X: subject" to the timeline after checking role and company. Sending emails automatically would need an email provider (e.g. Resend/Brevo via an Edge Function).
- `report_summary(from, to, opening?)` is `SECURITY INVOKER`, so RLS limits it to the caller's company. The funnel counts the highest stage each application ever reached (from the activity log), so a candidate rejected after an interview still counts as "Interviewed". Time to hire = first move to *Hired* minus application date.

### Domaine, contrats et langue

- **Domaine** (`openings.domain` + `subdomain`, ex-`industry`) : un seul référentiel pour les offres et les candidats (`applicants.domain`), défini dans `src/lib/domains.ts` (17 domaines et leurs sous-domaines). Le champ se cherche en tapant (`DomainPicker`), sans tenir compte des accents. Un candidat qui postule prend le domaine de l'offre ; la vue `applications` expose le domaine de l'offre, ou celui du candidat dans le vivier. Les rapports regroupent les candidatures par domaine (`by_domain`). La colonne `source` reste en base mais n'est plus affichée.
- **Types de contrat** : CDI, CDD, Stage, Prestation (contrainte `openings_type_check`).
- **Interface en français** : écrans, dates (`fr-FR`), messages d'erreur des fonctions SQL et historique (`activity_log`, y compris les entrées existantes, traduites par la migration `20261129000016`). Les modèles d'e-mail restent disponibles en français et en anglais.

### Candidate scoring

Every application gets a **0–100 match score** against its opening, computed in the database by `private.compute_score()` (migration `20261129000015_application_scoring.sql`):

| Criterion | Weight | Set on |
|---|---|---|
| Required skills | 35 | opening (`required_skills`) |
| Nice-to-have skills | 15 | opening (`preferred_skills`) |
| Experience | 20 | opening (`min_experience`, full marks at the minimum, proportional below) |
| Screening answers | 20 | questions with an `ideal_answer` (yes/no, accepted options, wanted options, minimum number) |
| Location | 5 | opening (`preferred_cities`) |
| CV attached | 5 | always |

- Only the criteria that are set count; the score is rescaled to 100. No criteria → no score (shown as "—").
- A **knockout** question answered the wrong way sets `knockout = true` (shown as "KO", sorted last). An unanswered one does not.
- Skills are matched against what the candidate declared (careers form, add/edit candidate), ignoring case and accents; "Soudure TIG" matches "soudure tig" and "Soudure TIG/MIG".
- The score is written by a `BEFORE` trigger on every insert/update, so the client cannot set it; it is refreshed when the candidate's profile, the opening's criteria or the questions change (without touching `updated_at` or the activity log). The breakdown is stored in `score_details` and shown in the candidate panel.
- The score is a triage aid for large volumes, not a decision: it only sees declared data, not the CV's content.

Regenerate types after schema changes: `npm run gen:types` (needs the Supabase CLI and `supabase login`).

## Workflow de recrutement

Statuts : Nouveau → Présélectionné → Entretien → Offre → **Embauché** (final) ; **Refusé** (final, avec motif) depuis toute étape en cours ; **Vivier** depuis toute étape en cours, réactivable sur une offre (retour à Nouveau). Candidature spontanée → Vivier. Les transitions sont imposées par la base ; l'interface ne propose que les actions possibles. Date limite de candidature et nombre de postes par offre ; clôture avec vivier/refus des candidats restants, archivage et e-mails groupés.

Détail, tableau des transitions et schéma : [docs/workflow-recrutement.md](docs/workflow-recrutement.md).

## Mise en production

### Hébergement (Vercel)
- `vercel.json` force le HTTPS (HSTS 2 ans) et pose les en-têtes de sécurité : CSP stricte (scripts du domaine uniquement, connexions vers `*.supabase.co`), `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`. `public/_headers` reprend les mêmes règles pour Netlify.
- Variables d'environnement Vercel : `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (clé **publiable** : aucune clé secrète n'est utilisée côté navigateur ni dans les fonctions).
- Fonctions (`api/`) :
  | Route | Rôle |
  |---|---|
  | `/careers/:slug`, `/careers/:slug/jobs/:id` → `api/share.ts` | sert l'application avec le titre, la description, l'image d'aperçu et les données structurées `JobPosting` de l'offre (WhatsApp, LinkedIn, Facebook, X, Google Emplois) |
  | `/api/og?slug=&id=` → `api/og.ts` | image d'aperçu 1200×630 générée par offre (satori + resvg, police Inter embarquée) |
  | `/sitemap.xml` → `api/sitemap.ts` | pages publiques + pages carrières + offres publiées |
  | `/robots.txt` → `api/robots.ts` | n'autorise que les pages publiques, pointe vers le sitemap |
- Vérification de types des fonctions : `npx tsc -p tsconfig.api.json`.

### Sécurité des comptes
- **3 essais puis verrouillage 15 min** : `login_attempt(email, mot de passe)` vérifie le mot de passe côté base et compte les échecs par e-mail (`private.login_attempts`). Message unique « Mot de passe ou email incorrect », que le compte existe ou non.
- Pour appliquer la même règle aux appels directs à l'API Auth (offres Team/Enterprise) : activer `public.hook_password_verification_attempt` dans Supabase → Authentication → Hooks → *Password Verification Attempt*.
- **Déconnexion après 15 min d'inactivité** dans le navigateur (avertissement 1 min avant, activité partagée entre onglets ; pas dans l'application installée). La saisie des formulaires est conservée dans l'onglet (`useFormDraft`) et restaurée après reconnexion ; une session expirée renvoie à la connexion avec un message, puis à la page d'origine.

### Anti-spam
Pot de miel + délai minimum de 3 s (candidature et inscription), et quotas serveur dans `submit_application` : 10 candidatures/heure par adresse IP, 5/heure par e-mail.

### Données personnelles, cookies, audience
- Pages `/privacy` (loi sénégalaise 2008-12, CDP) et `/terms` : **compléter les champs entre crochets** (raison sociale, RCCM/NINEA, adresse, contacts) et faire relire par un juriste.
- Bandeau de consentement (« Refuser » / « Accepter » de même poids, choix redemandé après 6 mois, lien « Gérer les cookies » en pied de page).
- Mesure d'audience : Vercel Web Analytics, chargé **uniquement après accord**. À activer dans le projet Vercel → Analytics.

### États de l'interface
Squelettes de chargement, barre de progression et indication « connexion lente » au-delà de 4 s, bandeau hors ligne, erreurs avec « Réessayer », page d'erreur au lieu d'un écran blanc, suggestions quand une recherche ne donne rien, accès refusé expliqué avec un chemin de retour, validation des formulaires sous chaque champ (`src/lib/formValidation.ts`), notifications de succès avec l'étape suivante, parcours « premiers pas » sur un tableau de bord vide.

### Mesures (build de production, mobile 390 px, 4G lente 1,6 Mb/s + 150 ms, CPU ×4, sans cache)
| Page | FCP | LCP |
|---|---|---|
| /login | 1,5 s | 1,5 s |
| /careers/…/jobs/… | 1,9 s | 2,1 s |
| /dashboard | 1,5 s | 2,0 s |
| /openings/:id | 1,5 s | 2,2 s |
| /applications | 1,5 s | 1,9 s |
| /reports | 1,5 s | 1,9 s |

Toutes les pages ont un LCP < 2,5 s. Pages chargées à la demande (`React.lazy`), bibliothèques dans des fichiers séparés mis en cache 1 an. Audit axe-core (WCAG 2 A/AA) sans erreur sur 16 pages en 1366 px et 390 px ; 29 liens internes vérifiés.

## Migration status

| Area | Status |
|------|--------|
| Auth (sign up, sign in, sign out), app shell | ✅ |
| Dashboard (pipeline + opening stats) | ✅ |
| Settings → Locations (list/create/edit/delete) | ✅ |
| Settings → Departments (list/create/edit/delete) | ✅ |
| Settings → Screening question templates (questions, predefined answers, ordering, form preview) | ✅ |
| Job openings (status tabs + search, create, edit, details with pipeline, status switch) | ✅ |
| Applications (stage tabs, filters, search, pagination, bulk stage moves, ratings) | ✅ |
| Candidate panel (stage, rating, notes, CV open/replace, screening answers, move to another opening, talent pool, delete) | ✅ |
| Add candidate (dedupe by email, CV + cover letter upload, screening answers) | ✅ |
| Public careers page + online application (screening questions, CV upload, consent) | ✅ |
| Interviews: schedule / reschedule / cancel from the candidate panel, feedback with hire–maybe–no-hire + rating, Interviews page (upcoming, pending feedback, feedback given, cancelled), dashboard card, email invitation (mailto) + calendar file (.ics) | ✅ |
| Users & roles: invitations by link (single-use, 14 days), Admin / Recruiter / Viewer enforced in RLS and Storage, deactivation, last-admin protection, My profile + password | ✅ |
| Activity log: recorded by database triggers (openings, applications, stage changes, ratings, interviews, team, settings), Settings page with filters, timeline in the candidate panel | ✅ |
| Email templates: EN + FR defaults per company, editor with placeholders and live preview, "Email" from the candidate panel, interview invitation/cancellation use them | ✅ |
| Opening page: add candidate / new opening without leaving, candidate list with in-page panel, company talent pool card + "Add from talent pool"; move talent-pool candidates to an opening (panel, bulk bar) via `move_to_opening()` | ✅ |
| Candidate scoring: criteria on the opening, ideal answers + knockout on screening questions, skills on the careers form, match score + breakdown, sort by best match, score filter | ✅ |
| Recruitment workflow: enforced stage transitions, rejection reasons, hire protection + admin reopen, application deadline, positions, closing wizard (talent pool / reject, archive, bulk emails), spontaneous applications → talent pool | ✅ |
| Production readiness: legal pages, cookie consent + analytics, meta/OG per offer, sitemap/robots, security headers, login lockout, idle logout, anti-spam, UI states, inline validation, a11y/contrast, code splitting | ✅ |
| Reports: KPIs, hiring funnel (uses stage history), applications per week, sources, interviews, per-opening table, CSV export | ✅ |

## Partage des offres sur les réseaux sociaux

À la publication d'une offre (changement de statut ou enregistrement en « Publiée »), une fenêtre de partage s'ouvre ; le bouton « Partager » reste disponible tant que l'offre est ouverte.

- Réseaux : LinkedIn, Facebook, WhatsApp, X, Telegram, e-mail, plus le partage natif sur mobile.
- Message pré-rempli et modifiable (entreprise, poste, contrat, ville, date limite, hashtags). LinkedIn et Facebook n'acceptent que le lien : message et lien sont copiés dans le presse-papiers avant l'ouverture de leur fenêtre, il suffit de coller.
- Les liens partagés utilisent `VITE_PUBLIC_SITE_URL` (adresse publique du site). Un lien `localhost` ne peut pas être lu par LinkedIn ni Facebook : la fenêtre de partage l'indique.
- Chaque lien porte `?utm_source=<réseau>` ; `submit_application(p_source)` enregistre le canal (LinkedIn, WhatsApp…) sur la candidature. Il est visible dans la fiche du candidat et dans le rapport « Canaux d'origine ».
- La publication automatique sur les pages entreprise (API LinkedIn Pages / Facebook Graph, ou un webhook Make/Zapier) n'est pas branchée : elle nécessite de connecter les comptes.
