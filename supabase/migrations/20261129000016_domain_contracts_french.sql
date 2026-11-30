-- =====================================================================
-- Domaine, types de contrat, niveaux d'expérience et textes en français
--
-- * openings.industry devient openings.domain (+ subdomain) : le même référentiel
--   « Domaine » sert pour les offres et les candidats (applicants.domain).
-- * Types de contrat : CDI, CDD, Stage, Prestation.
-- * Niveaux d'expérience en français.
-- * Messages d'erreur, historique (activity_log) et libellés générés en français ;
--   l'historique existant est traduit.
-- =====================================================================

-- les mises à jour de reprise ci-dessous ne doivent pas remplir l'historique
-- (et l'ancien déclencheur cite encore « industry », redéfini plus bas)
alter table public.openings disable trigger log_activity;

-- ---------- domaine ----------
alter table public.openings rename column industry to domain;
alter table public.openings add column subdomain text not null default '';
alter table public.applicants
  add column domain text not null default '',
  add column subdomain text not null default '';

update public.openings set domain = case domain
  when 'Manufacturing' then 'Production'
  when 'Information Technology and Services' then 'Technologies de l''information'
  when 'Computer Software' then 'Technologies de l''information'
  when 'Internet' then 'Technologies de l''information'
  when 'Telecommunications' then 'Technologies de l''information'
  when 'Human Resources' then 'Ressources humaines'
  when 'Staffing and Recruiting' then 'Ressources humaines'
  when 'Accounting' then 'Finance et comptabilité'
  when 'Banking' then 'Finance et comptabilité'
  when 'Financial Services' then 'Finance et comptabilité'
  when 'Insurance' then 'Finance et comptabilité'
  when 'Logistics and Supply Chain' then 'Logistique et supply chain'
  when 'Warehousing' then 'Logistique et supply chain'
  when 'Transportation/Trucking/Railroad' then 'Logistique et supply chain'
  when 'Marketing and Advertising' then 'Commercial et marketing'
  when 'Retail' then 'Commercial et marketing'
  when 'Customer Support' then 'Commercial et marketing'
  when 'Legal Services' then 'Juridique'
  when 'Mechanical or Industrial Engineering' then 'Ingénierie et méthodes'
  when 'Industrial Automation' then 'Maintenance'
  when 'Public Relations and Communications' then 'Communication'
  when 'Executive Office' then 'Direction'
  when 'Management Consulting' then 'Direction'
  when 'Non-Profit Organization Management' then 'Projets et suivi-évaluation'
  when 'Research' then 'Projets et suivi-évaluation'
  when 'Hospital & Health Care' then 'Santé'
  when 'Facilities Services' then 'Administration et services généraux'
  when 'Environmental Services' then 'QHSE'
  when '' then ''
  else 'Autre' end;

-- offres de démonstration : domaine et sous-domaine d'après l'intitulé
update public.openings o set domain = x.d, subdomain = x.sd
from (values
  ('Technicien de maintenance industrielle', 'Maintenance', 'Électromécanique'),
  ('Soudeur qualifié (TIG / MIG)', 'Production', 'Soudure et chaudronnerie'),
  ('Responsable QHSE', 'QHSE', 'Sécurité'),
  ('Comptable fournisseurs', 'Finance et comptabilité', 'Comptabilité'),
  ('Chef d''équipe production', 'Production', 'Encadrement de production'),
  ('Magasinier cariste', 'Logistique et supply chain', 'Magasin et stocks'),
  ('Commercial B2B — Matériaux métalliques', 'Commercial et marketing', 'Vente B2B'),
  ('Ingénieur méthodes', 'Ingénierie et méthodes', 'Méthodes'),
  ('Assistant(e) ressources humaines', 'Ressources humaines', 'Administration du personnel et paie'),
  ('Technicien support informatique', 'Technologies de l''information', 'Support informatique')
) as x(t, d, sd)
where o.title = x.t and o.description like '[DÉMO]%';

-- domaine du candidat = celui de sa candidature la plus récente
update public.applicants a set domain = x.domain, subdomain = x.subdomain
from (select distinct on (oa.applicant_id) oa.applicant_id, o.domain, o.subdomain
      from public.opening_applicants oa join public.openings o on o.id = oa.opening_id
      order by oa.applicant_id, oa.created_at desc) x
where x.applicant_id = a.id;

-- ---------- types de contrat ----------
update public.openings set type = case type
  when 'Full Time' then 'CDI' when 'Part Time' then 'CDD' when 'Contract' then 'CDD'
  when 'Internship' then 'Stage' when 'Other' then 'Prestation' else type end;
update public.openings set type = 'CDI' where type not in ('CDI', 'CDD', 'Stage', 'Prestation');
alter table public.openings alter column type set default 'CDI';
alter table public.openings add constraint openings_type_check check (type in ('CDI', 'CDD', 'Stage', 'Prestation'));

-- ---------- niveaux d'expérience ----------
update public.openings set experience = case experience
  when 'Internship' then 'Stage' when 'Entry Level' then 'Débutant' when 'Associate' then 'Intermédiaire'
  when 'Mid-Senior Level' then 'Confirmé' when 'Director/ Vice-President' then 'Manager'
  when 'Executive/ President' then 'Direction' else experience end;

-- ---------- libellés ----------
create or replace function private.stage_label(s public.applicant_stage)
returns text language sql immutable set search_path = '' as $$
  select case s when 'new' then 'Nouveau' when 'shortlisted' then 'Présélectionné' when 'interviewed' then 'Entretien'
                when 'offered' then 'Offre' when 'hired' then 'Embauché' when 'rejected' then 'Refusé'
                else 'Vivier' end
$$;

create or replace function private.role_label(r public.user_role)
returns text language sql immutable set search_path = '' as $$
  select case r when 'admin' then 'administrateur' when 'recruiter' then 'recruteur' else 'lecteur' end
$$;

create or replace function private.opening_status_label(s public.opening_status)
returns text language sql immutable set search_path = '' as $$
  select case s when 'published' then 'publiée' when 'internal' then 'interne' else 'brouillon' end
$$;
revoke execute on function private.role_label(public.user_role) from public, anon;
revoke execute on function private.opening_status_label(public.opening_status) from public, anon;

-- ---------- vue des candidatures : domaine ----------
create or replace view public.applications with (security_invoker = true) as
  select
    oa.id, oa.stage, oa.rating, oa.source, oa.notes, oa.created_at, oa.updated_at, oa.opening_id,
    o.title  as opening_title,
    o.code   as opening_code,
    o.status as opening_status,
    a.id     as applicant_id,
    a.first_name, a.last_name,
    (a.first_name || ' ' || a.last_name) as full_name,
    a.email, a.phone, a.city, a.experience, a.skills, a.resume_path,
    oa.score, oa.knockout, oa.score_details,
    coalesce(nullif(o.domain, ''), a.domain) as domain,
    case when nullif(o.domain, '') is not null then o.subdomain else a.subdomain end as subdomain
  from public.opening_applicants oa
  join public.applicants a on a.id = oa.applicant_id
  left join public.openings o on o.id = oa.opening_id;


create or replace function public.get_careers_page(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'company', jsonb_build_object('name', c.name, 'slug', c.slug, 'website', c.website),
    'openings', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', o.id, 'title', o.title, 'code', o.code, 'type', o.type, 'remote', o.remote,
               'experience', o.experience, 'domain', o.domain, 'subdomain', o.subdomain, 'created_at', o.created_at,
               'department', d.name,
               'location', case when l.id is null then null
                                else jsonb_build_object('name', l.name, 'city', l.city, 'country', l.country) end)
             order by o.created_at desc)
      from public.openings o
      left join public.departments d on d.id = o.department_id
      left join public.locations l on l.id = o.location_id
      where o.company_id = c.id and o.status = 'published'
    ), '[]'::jsonb)
  )
  from public.companies c
  where c.slug = p_slug and c.status = 'active'
$$;

create or replace function public.get_public_opening(p_slug text, p_opening_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'company', jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug, 'website', c.website),
    'opening', jsonb_build_object(
      'id', o.id, 'title', o.title, 'code', o.code, 'description', o.description, 'type', o.type,
      'remote', o.remote, 'experience', o.experience, 'domain', o.domain, 'subdomain', o.subdomain, 'created_at', o.created_at,
      'department', d.name,
      'skills', to_jsonb(o.required_skills || o.preferred_skills),
      'location', case when l.id is null then null
                       else jsonb_build_object('name', l.name, 'city', l.city, 'country', l.country) end),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'title', q.title, 'type', q.type,
                                          'required', q.required, 'options', to_jsonb(q.options))
                       order by q.position)
      from public.questions q where q.template_id = o.template_id and q.type <> 'file'
    ), '[]'::jsonb)
  )
  from public.openings o
  join public.companies c on c.id = o.company_id
  left join public.departments d on d.id = o.department_id
  left join public.locations l on l.id = o.location_id
  where o.id = p_opening_id and c.slug = p_slug and o.status = 'published' and c.status = 'active'
$$;

create or replace function public.submit_application(
  p_opening_id uuid,
  p_first_name text,
  p_last_name text,
  p_email text,
  p_phone text,
  p_city text,
  p_experience int,
  p_resume_path text,
  p_cover_letter_path text default null,
  p_answers jsonb default '{}'::jsonb,
  p_skills text[] default '{}'
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_opening public.openings%rowtype;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_prefix text;
  v_applicant uuid;
  v_answers jsonb := '{}'::jsonb;
  v_skills text[];
  q record;
  v jsonb;
begin
  select * into v_opening from public.openings where id = p_opening_id and status = 'published';
  if not found then
    raise exception 'Cette offre n''accepte plus de candidatures.' using errcode = 'P0001';
  end if;

  if length(trim(coalesce(p_first_name, ''))) not between 1 and 100
     or length(trim(coalesce(p_last_name, ''))) not between 1 and 100 then
    raise exception 'Veuillez indiquer votre prénom et votre nom.' using errcode = 'P0001';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then
    raise exception 'Veuillez indiquer une adresse e-mail valide.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_phone, ''))) not between 6 and 30 then
    raise exception 'Veuillez indiquer un numéro de téléphone valide.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_city, ''))) not between 1 and 100 then
    raise exception 'Veuillez indiquer votre ville.' using errcode = 'P0001';
  end if;
  if p_experience is null or p_experience not between 0 and 60 then
    raise exception 'Veuillez indiquer vos années d''expérience.' using errcode = 'P0001';
  end if;

  -- skills: trimmed, non-empty, unique (case-insensitive), at most 30 of 60 characters
  select coalesce(array_agg(s order by n), '{}') into v_skills from (
    select distinct on (lower(trim(s))) trim(s) as s, n
    from unnest(coalesce(p_skills, '{}')) with ordinality as t(s, n)
    where trim(s) <> ''
    order by lower(trim(s)), n) x;
  if cardinality(v_skills) > 30 or exists (select 1 from unnest(v_skills) s where length(s) > 60) then
    raise exception '30 compétences au maximum, de 60 caractères chacune.' using errcode = 'P0001';
  end if;

  v_prefix := v_opening.company_id::text || '/applications/';
  if p_resume_path is null or left(p_resume_path, length(v_prefix)) <> v_prefix
     or not exists (select 1 from storage.objects where bucket_id = 'resumes' and name = p_resume_path) then
    raise exception 'Veuillez joindre votre CV.' using errcode = 'P0001';
  end if;
  if p_cover_letter_path is not null and (left(p_cover_letter_path, length(v_prefix)) <> v_prefix
     or not exists (select 1 from storage.objects where bucket_id = 'resumes' and name = p_cover_letter_path)) then
    raise exception 'L''envoi de la lettre de motivation a échoué. Veuillez réessayer.' using errcode = 'P0001';
  end if;

  for q in
    select qq.id, qq.title, qq.type, qq.required, qq.options
    from public.questions qq
    where qq.template_id = v_opening.template_id and qq.type <> 'file'
  loop
    v := coalesce(p_answers, '{}'::jsonb) -> q.id::text;
    if v is null or v = 'null'::jsonb or v = '""'::jsonb or v = '[]'::jsonb then
      if q.required then
        raise exception 'Veuillez répondre à : %', q.title using errcode = 'P0001';
      end if;
      continue;
    end if;
    if q.type = 'dropdown' and not (jsonb_typeof(v) = 'string' and (v #>> '{}') = any (q.options)) then
      raise exception 'Réponse invalide pour : %', q.title using errcode = 'P0001';
    elsif q.type = 'multiple_choice' and not (jsonb_typeof(v) = 'array'
          and not exists (select 1 from jsonb_array_elements_text(v) x where x <> all (q.options))) then
      raise exception 'Réponse invalide pour : %', q.title using errcode = 'P0001';
    elsif q.type = 'yes_no' and jsonb_typeof(v) <> 'boolean' then
      raise exception 'Réponse invalide pour : %', q.title using errcode = 'P0001';
    elsif q.type = 'number' and jsonb_typeof(v) <> 'number' then
      raise exception 'Réponse invalide pour : %', q.title using errcode = 'P0001';
    elsif q.type in ('short_text', 'long_text', 'date') and (jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 5000) then
      raise exception 'Réponse invalide pour : %', q.title using errcode = 'P0001';
    end if;
    v_answers := v_answers || jsonb_build_object(q.id::text, v);
  end loop;

  select id into v_applicant from public.applicants
   where company_id = v_opening.company_id and lower(email) = v_email;

  if v_applicant is null then
    insert into public.applicants (company_id, first_name, last_name, email, phone, city, experience,
                                   resume_path, cover_letter_path, skills, source, domain, subdomain)
    values (v_opening.company_id, trim(p_first_name), trim(p_last_name), v_email, trim(p_phone), trim(p_city),
            p_experience, p_resume_path, p_cover_letter_path, v_skills, 'Career page', v_opening.domain, v_opening.subdomain)
    returning id into v_applicant;
  else
    if exists (select 1 from public.opening_applicants where opening_id = v_opening.id and applicant_id = v_applicant) then
      raise exception 'Vous avez déjà postulé à cette offre.' using errcode = 'P0001';
    end if;
    -- keep skills already on file and add the new ones
    update public.applicants
       set phone = trim(p_phone), city = trim(p_city), experience = p_experience,
           resume_path = p_resume_path,
           cover_letter_path = coalesce(p_cover_letter_path, cover_letter_path),
           domain = case when domain = '' then v_opening.domain else domain end,
           subdomain = case when domain = '' then v_opening.subdomain else subdomain end,
           skills = (select coalesce(array_agg(s order by n), '{}') from (
                       select distinct on (lower(trim(s))) trim(s) as s, n
                       from unnest(skills || v_skills) with ordinality as t(s, n)
                       where trim(s) <> '' order by lower(trim(s)), n) x)
     where id = v_applicant;
  end if;

  insert into public.opening_applicants (opening_id, applicant_id, stage, source, answers)
  values (v_opening.id, v_applicant, 'new', 'Career page', v_answers);

  return true;
end $$;

create or replace function private.guard_profile_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.company_id is distinct from old.company_id then
    raise exception 'L''entreprise d''un utilisateur ne peut pas être modifiée.';
  end if;
  if new.email is distinct from old.email and (select auth.uid()) is not null then
    raise exception 'L''e-mail est géré par la connexion et ne peut pas être modifié ici.';
  end if;
  if (new.role is distinct from old.role or new.status is distinct from old.status)
     and (select auth.uid()) is not null
     and not private.is_company_admin() then
    raise exception 'Seuls les administrateurs peuvent changer un rôle ou un statut.';
  end if;
  if old.role = 'admin' and old.status = 'active'
     and (new.role <> 'admin' or new.status <> 'active')
     and not exists (select 1 from public.profiles p
                     where p.company_id = old.company_id and p.id <> old.id and p.role = 'admin' and p.status = 'active') then
    raise exception 'L''entreprise doit garder au moins un administrateur actif.';
  end if;
  return new;
end $$;

create or replace function private.check_opening_refs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.location_id is not null and not exists (
       select 1 from public.locations where id = new.location_id and company_id = new.company_id) then
    raise exception 'Ce site n''appartient pas à votre entreprise.' using errcode = '23503';
  end if;
  if new.department_id is not null and not exists (
       select 1 from public.departments where id = new.department_id and company_id = new.company_id) then
    raise exception 'Ce département n''appartient pas à votre entreprise.' using errcode = '23503';
  end if;
  if new.template_id is not null and not exists (
       select 1 from public.screening_templates where id = new.template_id and company_id = new.company_id) then
    raise exception 'Ce questionnaire n''appartient pas à votre entreprise.' using errcode = '23503';
  end if;
  return new;
end $$;

create or replace function private.check_interview_refs()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
       select 1 from public.opening_applicants oa
       join public.applicants a on a.id = oa.applicant_id
       where oa.id = new.application_id and a.company_id = new.company_id) then
    raise exception 'Cette candidature n''appartient pas à votre entreprise.' using errcode = '23503';
  end if;
  if new.location_id is not null and not exists (
       select 1 from public.locations where id = new.location_id and company_id = new.company_id) then
    raise exception 'Ce site n''appartient pas à votre entreprise.' using errcode = '23503';
  end if;
  if new.interviewer_id is not null and not exists (
       select 1 from public.profiles where id = new.interviewer_id and company_id = new.company_id) then
    raise exception 'Cet intervieweur n''appartient pas à votre entreprise.' using errcode = '23503';
  end if;
  return new;
end $$;

create or replace function private.check_invitation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.email := lower(trim(new.email));
  if new.status = 'pending' and exists (
       select 1 from public.profiles p where p.company_id = new.company_id and lower(p.email) = new.email) then
    raise exception 'Cette personne fait déjà partie de votre équipe.' using errcode = 'P0001';
  end if;
  return new;
end $$;

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text := coalesce(nullif(meta->>'company_name', ''), split_part(new.email, '@', 2));
  v_inv public.invitations%rowtype;
begin
  if nullif(meta->>'invite_token', '') is not null then
    select * into v_inv from public.invitations
     where token = meta->>'invite_token' for update;
    if not found or v_inv.status <> 'pending' or v_inv.expires_at < now() then
      raise exception 'Cette invitation n''est plus valide.';
    end if;
    if lower(new.email) <> v_inv.email then
      raise exception 'Cette invitation a été envoyée à une autre adresse e-mail.';
    end if;

    insert into public.profiles (id, company_id, first_name, last_name, email, role, designation)
    values (new.id, v_inv.company_id, coalesce(meta->>'first_name', ''), coalesce(meta->>'last_name', ''),
            lower(new.email), v_inv.role, v_inv.role::text);
    update public.invitations set status = 'accepted', accepted_at = now(), accepted_by = new.id where id = v_inv.id;
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('company_slug'));
  insert into public.companies (name, code, website, slug)
  values (
    v_name,
    upper(left(regexp_replace(v_name, '[^a-zA-Z]', '', 'g'), 4)),
    nullif(meta->>'company_website', ''),
    private.unique_company_slug(v_name)
  )
  returning id into v_company;

  insert into public.profiles (id, company_id, first_name, last_name, email, role)
  values (new.id, v_company, coalesce(meta->>'first_name', ''), coalesce(meta->>'last_name', ''), lower(new.email), 'admin');

  perform private.seed_email_templates(v_company);
  return new;
end $$;

create or replace function public.move_to_opening(p_application_ids uuid[], p_opening uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  r record;
  n int;
  moved int := 0;
  skipped text[] := '{}';
begin
  if not exists (select 1 from public.openings where id = p_opening) then
    raise exception 'Offre introuvable.' using errcode = 'P0001';
  end if;

  for r in
    select oa.id, oa.applicant_id, oa.opening_id, trim(a.first_name || ' ' || a.last_name) as name
    from public.opening_applicants oa
    join public.applicants a on a.id = oa.applicant_id
    where oa.id = any (p_application_ids)
  loop
    if r.opening_id is distinct from p_opening and exists (
         select 1 from public.opening_applicants x where x.applicant_id = r.applicant_id and x.opening_id = p_opening) then
      skipped := skipped || r.name;
      continue;
    end if;
    update public.opening_applicants set opening_id = p_opening, stage = 'new' where id = r.id;
    get diagnostics n = row_count;
    if n = 0 then
      raise exception 'Vous n''êtes pas autorisé à déplacer des candidats.' using errcode = 'P0001';
    end if;
    moved := moved + 1;
  end loop;

  return jsonb_build_object('moved', moved, 'skipped', to_jsonb(skipped));
end $$;

create or replace function public.log_email_prepared(p_application_id uuid, p_template_name text, p_subject text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_applicant uuid;
  v_opening uuid;
  v_name text;
begin
  if not private.can_edit() then
    raise exception 'Action non autorisée.';
  end if;
  select a.company_id, a.id, oa.opening_id, trim(a.first_name || ' ' || a.last_name)
    into v_company, v_applicant, v_opening, v_name
    from public.opening_applicants oa join public.applicants a on a.id = oa.applicant_id
   where oa.id = p_application_id;
  if v_company is null or v_company <> private.current_company_id() then
    raise exception 'Candidature introuvable.';
  end if;
  perform private.log_activity(v_company, 'email', p_application_id, 'email_prepared',
    format('E-mail à %s : %s', v_name, left(coalesce(p_subject, ''), 200)),
    jsonb_build_object('template', left(coalesce(p_template_name, ''), 120)), v_applicant, v_opening);
end $$;

create or replace function private.trg_log_openings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.company_id, 'opening', new.id, 'created',
      format('Offre créée : %s (%s)', new.title, new.code), jsonb_build_object('status', new.status), null, new.id);
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      perform private.log_activity(new.company_id, 'opening', new.id, 'status_changed',
        format('%s : %s → %s', new.title, private.opening_status_label(old.status), private.opening_status_label(new.status)), jsonb_build_object('from', old.status, 'to', new.status), null, new.id);
    end if;
    if (new.title, new.description, new.type, new.experience, new.domain, new.subdomain, new.remote, new.location_id, new.department_id, new.template_id)
       is distinct from
       (old.title, old.description, old.type, old.experience, old.domain, old.subdomain, old.remote, old.location_id, old.department_id, old.template_id) then
      perform private.log_activity(new.company_id, 'opening', new.id, 'updated', format('Offre modifiée : %s', new.title), '{}', null, new.id);
    end if;
  elsif tg_op = 'DELETE' then
    perform private.log_activity(old.company_id, 'opening', old.id, 'deleted', format('Offre supprimée : %s (%s)', old.title, old.code), '{}', null, old.id);
  end if;
  return null;
end $$;

create or replace function private.trg_log_applications()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r public.opening_applicants := coalesce(new, old);
  v_company uuid;
  v_name text;
  v_title text;
  v_old_title text;
begin
  select a.company_id, trim(a.first_name || ' ' || a.last_name) into v_company, v_name
    from public.applicants a where a.id = r.applicant_id;
  if v_company is null then
    return null; -- candidate is being deleted: logged by the candidate trigger
  end if;
  select title into v_title from public.openings where id = r.opening_id;

  if tg_op = 'INSERT' then
    perform private.log_activity(v_company, 'application', new.id, 'applied',
      case when new.opening_id is null then format('%s ajouté(e) au vivier', v_name)
           else format('%s a postulé à %s', v_name, v_title) end,
      jsonb_build_object('source', new.source, 'stage', new.stage), new.applicant_id, new.opening_id);
  elsif tg_op = 'UPDATE' then
    if new.stage is distinct from old.stage then
      perform private.log_activity(v_company, 'application', new.id, 'stage_changed',
        format('%s : %s → %s%s', v_name, private.stage_label(old.stage), private.stage_label(new.stage),
               coalesce(' (' || v_title || ')', '')),
        jsonb_build_object('from', old.stage, 'to', new.stage), new.applicant_id, new.opening_id);
    end if;
    if new.opening_id is distinct from old.opening_id then
      select title into v_old_title from public.openings where id = old.opening_id;
      perform private.log_activity(v_company, 'application', new.id, 'moved',
        format('%s déplacé(e) de %s vers %s', v_name, coalesce(v_old_title, 'aucune offre'), coalesce(v_title, 'aucune offre')),
        jsonb_build_object('from_opening', old.opening_id, 'to_opening', new.opening_id), new.applicant_id, new.opening_id);
    end if;
    if new.rating is distinct from old.rating then
      perform private.log_activity(v_company, 'application', new.id, 'rated',
        format('%s noté(e) %s/5', v_name, new.rating), jsonb_build_object('from', old.rating, 'to', new.rating), new.applicant_id, new.opening_id);
    end if;
  elsif tg_op = 'DELETE' then
    perform private.log_activity(v_company, 'application', old.id, 'removed',
      format('Candidature de %s supprimée%s', v_name, coalesce(' (' || v_title || ')', '')), '{}', old.applicant_id, old.opening_id);
  end if;
  return null;
end $$;

create or replace function private.trg_log_applicants()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.resume_path is distinct from old.resume_path and new.resume_path is not null then
      perform private.log_activity(new.company_id, 'candidate', new.id, 'cv_uploaded',
        format('Nouveau CV pour %s %s', new.first_name, new.last_name), '{}', new.id, null);
    end if;
    if (new.first_name, new.last_name, new.email, new.phone, new.city, new.experience, new.skills)
       is distinct from (old.first_name, old.last_name, old.email, old.phone, old.city, old.experience, old.skills) then
      perform private.log_activity(new.company_id, 'candidate', new.id, 'updated',
        format('Profil modifié : %s %s', new.first_name, new.last_name), '{}', new.id, null);
    end if;
  elsif tg_op = 'DELETE' then
    perform private.log_activity(old.company_id, 'candidate', old.id, 'deleted',
      format('Candidat supprimé : %s %s', old.first_name, old.last_name), jsonb_build_object('email', old.email), old.id, null);
  end if;
  return null;
end $$;

create or replace function private.trg_log_interviews()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r public.interviews := coalesce(new, old);
  v_name text;
  v_applicant uuid;
  v_opening uuid;
  v_when text := to_char(r.scheduled_at at time zone 'UTC', 'DD/MM/YYYY HH24:MI') || ' UTC';
begin
  select a.id, trim(a.first_name || ' ' || a.last_name), oa.opening_id into v_applicant, v_name, v_opening
    from public.opening_applicants oa join public.applicants a on a.id = oa.applicant_id
   where oa.id = r.application_id;
  if v_applicant is null then
    return null;
  end if;

  if tg_op = 'INSERT' then
    perform private.log_activity(new.company_id, 'interview', new.id, 'scheduled',
      format('Entretien avec %s prévu le %s', v_name, v_when), jsonb_build_object('type', new.type), v_applicant, v_opening);
  elsif tg_op = 'UPDATE' then
    if new.status = 'cancelled' and old.status <> 'cancelled' then
      perform private.log_activity(new.company_id, 'interview', new.id, 'cancelled',
        format('Entretien avec %s annulé', v_name), jsonb_build_object('reason', new.cancel_reason), v_applicant, v_opening);
    elsif new.status = 'scheduled' and (new.scheduled_at is distinct from old.scheduled_at or old.status <> 'scheduled') then
      perform private.log_activity(new.company_id, 'interview', new.id, 'rescheduled',
        format('Entretien avec %s déplacé au %s', v_name, v_when), '{}', v_applicant, v_opening);
    end if;
    if new.status = 'completed' and (old.status <> 'completed' or new.decision is distinct from old.decision) then
      perform private.log_activity(new.company_id, 'interview', new.id, 'feedback',
        format('Compte rendu d''entretien pour %s : %s', v_name,
               case new.decision when 'hire' then 'à embaucher' when 'no_hire' then 'ne pas embaucher' else 'à revoir' end),
        jsonb_build_object('decision', new.decision, 'rating', new.rating), v_applicant, v_opening);
    end if;
  end if;
  return null;
end $$;

create or replace function private.trg_log_profiles()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_name text := coalesce(nullif(trim(new.first_name || ' ' || new.last_name), ''), new.email);
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.company_id, 'user', new.id, 'joined', format('%s a rejoint l''équipe (%s)', v_name, private.role_label(new.role)), '{}');
  elsif tg_op = 'UPDATE' then
    if new.role is distinct from old.role then
      perform private.log_activity(new.company_id, 'user', new.id, 'role_changed', format('%s : %s → %s', v_name, private.role_label(old.role), private.role_label(new.role)),
        jsonb_build_object('from', old.role, 'to', new.role));
    end if;
    if new.status is distinct from old.status then
      perform private.log_activity(new.company_id, 'user', new.id, case when new.status = 'active' then 'reactivated' else 'deactivated' end,
        format('%s %s', v_name, case when new.status = 'active' then 'réactivé(e)' else 'désactivé(e)' end), '{}');
    end if;
  end if;
  return null;
end $$;

create or replace function private.trg_log_invitations()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.company_id, 'invitation', new.id, 'invited', format('Invitation envoyée à %s (%s)', new.email, private.role_label(new.role)), '{}');
  elsif new.status = 'revoked' and old.status <> 'revoked' then
    perform private.log_activity(new.company_id, 'invitation', new.id, 'invitation_revoked', format('Invitation révoquée : %s', new.email), '{}');
  end if;
  return null;
end $$;

create or replace function private.trg_log_named()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  kind text := tg_argv[0];
  label text := case tg_argv[0] when 'template' then 'questionnaire' when 'location' then 'site' when 'department' then 'département' else tg_argv[0] end;
begin
  if tg_op = 'INSERT' then
    perform private.log_activity(new.company_id, kind, new.id, 'created', format('Création du %s « %s »', label, new.name), '{}');
  elsif tg_op = 'UPDATE' and new.name is distinct from old.name then
    perform private.log_activity(new.company_id, kind, new.id, 'renamed', format('%s renommé : « %s » → « %s »', initcap(label), old.name, new.name), '{}');
  elsif tg_op = 'DELETE' then
    perform private.log_activity(old.company_id, kind, old.id, 'deleted', format('Suppression du %s « %s »', label, old.name), '{}');
  end if;
  return null;
end $$;

create or replace function public.report_summary(p_from date, p_to date, p_opening uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with
  bounds as (select p_from::timestamptz as t0, (p_to + 1)::timestamptz as t1),
  apps as (
    select oa.id, oa.created_at, oa.stage, oa.source, oa.opening_id,
           coalesce(nullif(o.domain, ''), ap.domain) as domain
    from public.opening_applicants oa
    join public.applicants ap on ap.id = oa.applicant_id
    left join public.openings o on o.id = oa.opening_id, bounds b
    where oa.created_at >= b.t0 and oa.created_at < b.t1
      and (p_opening is null or oa.opening_id = p_opening)
  ),
  rank_of(stage, rnk) as (values ('new', 1), ('shortlisted', 2), ('interviewed', 3), ('offered', 4), ('hired', 5)),
  reached as (
    select a.id, greatest(
             coalesce((select rnk from rank_of where stage = a.stage::text), 0),
             coalesce((select max(r.rnk) from public.activity_log l join rank_of r on r.stage = l.details->>'to'
                        where l.entity_id = a.id and l.action = 'stage_changed'), 0),
             1) as max_rank
    from apps a
  ),
  hires as (
    select distinct on (l.entity_id) l.entity_id, l.created_at as hired_at, oa.created_at as applied_at, oa.opening_id
    from public.activity_log l, bounds b, public.opening_applicants oa
    where l.action = 'stage_changed' and l.details->>'to' = 'hired'
      and l.created_at >= b.t0 and l.created_at < b.t1
      and oa.id = l.entity_id
      and (p_opening is null or oa.opening_id = p_opening)
    order by l.entity_id, l.created_at
  ),
  weeks as (
    select generate_series(date_trunc('week', p_from::timestamp), date_trunc('week', p_to::timestamp), interval '1 week') as wk
  ),
  ivs as (
    select i.* from public.interviews i
    join public.opening_applicants oa on oa.id = i.application_id, bounds b
    where i.scheduled_at >= b.t0 and i.scheduled_at < b.t1
      and (p_opening is null or oa.opening_id = p_opening)
  )
  select jsonb_build_object(
    'applications', (select count(*) from apps),
    'hires', (select count(*) from hires),
    'avg_days_to_hire', (select round(avg(extract(epoch from hired_at - applied_at) / 86400)::numeric, 1) from hires),
    'rejected', (select count(*) from apps where stage = 'rejected'),
    'in_pipeline', (select count(*) from apps where stage in ('new', 'shortlisted', 'interviewed', 'offered')),
    'funnel', (select jsonb_agg(jsonb_build_object('stage', r.stage, 'count', (select count(*) from reached where max_rank >= r.rnk)) order by r.rnk) from rank_of r),
    'by_week', (select jsonb_agg(jsonb_build_object('week', to_char(w.wk, 'YYYY-MM-DD'),
                                 'count', (select count(*) from apps a where date_trunc('week', a.created_at at time zone 'UTC') = w.wk)) order by w.wk) from weeks w),
    'by_source', coalesce((select jsonb_agg(jsonb_build_object('source', source, 'count', n, 'hired', h) order by n desc)
                           from (select source, count(*) n, count(*) filter (where stage = 'hired') h from apps group by source) s), '[]'::jsonb),
    'by_domain', coalesce((select jsonb_agg(jsonb_build_object('domain', domain, 'count', n, 'hired', h) order by n desc)
                           from (select coalesce(nullif(domain, ''), 'Non renseigné') as domain, count(*) n, count(*) filter (where stage = 'hired') h
                                 from apps group by 1) s), '[]'::jsonb),
    'by_opening', coalesce((select jsonb_agg(x order by (x->>'total')::int desc) from (
                    select jsonb_build_object(
                      'opening_id', o.id, 'title', o.title, 'code', o.code, 'status', o.status,
                      'total', count(a.id),
                      'active', count(a.id) filter (where a.stage in ('new', 'shortlisted', 'interviewed', 'offered')),
                      'interviewed', count(a.id) filter (where a.stage in ('interviewed', 'offered', 'hired')),
                      'hired', count(a.id) filter (where a.stage = 'hired'),
                      'rejected', count(a.id) filter (where a.stage = 'rejected')) as x
                    from public.openings o left join apps a on a.opening_id = o.id
                    where p_opening is null or o.id = p_opening
                    group by o.id
                    having count(a.id) > 0 or o.status = 'published') q), '[]'::jsonb),
    'interviews', jsonb_build_object(
      'total', (select count(*) from ivs),
      'scheduled', (select count(*) from ivs where status = 'scheduled'),
      'completed', (select count(*) from ivs where status = 'completed'),
      'cancelled', (select count(*) from ivs where status = 'cancelled'),
      'hire', (select count(*) from ivs where decision = 'hire'),
      'maybe', (select count(*) from ivs where decision = 'maybe'),
      'no_hire', (select count(*) from ivs where decision = 'no_hire'))
  )
$$;

-- ---------- historique existant en français ----------
update public.activity_log set summary = case
  when action = 'applied' and summary like '% added to the talent pool' then regexp_replace(summary, ' added to the talent pool$', ' ajouté(e) au vivier')
  when action = 'applied' then regexp_replace(summary, '^(.*) applied to (.*)$', '\1 a postulé à \2')
  when action = 'stage_changed' then
    substring(summary from '^(.*?): ') || ' : ' || private.stage_label((details->>'from')::public.applicant_stage) || ' → '
      || private.stage_label((details->>'to')::public.applicant_stage) || coalesce(' ' || substring(summary from ' (\(.*\))$'), '')
  when action = 'moved' then replace(regexp_replace(summary, '^(.*) moved from (.*) to (.*)$', '\1 déplacé(e) de \2 vers \3'), 'no opening', 'aucune offre')
  when action = 'rated' then regexp_replace(summary, '^(.*) rated (\d)/5$', '\1 noté(e) \2/5')
  when action = 'removed' then regexp_replace(regexp_replace(summary, '^Removed (.*)’s application to (.*)$', 'Candidature de \1 supprimée (\2)'), '^Removed (.*)’s application$', 'Candidature de \1 supprimée')
  when action = 'cv_uploaded' then regexp_replace(summary, '^New CV for ', 'Nouveau CV pour ')
  when entity_type = 'candidate' and action = 'updated' then regexp_replace(summary, '^Edited profile of ', 'Profil modifié : ')
  when entity_type = 'candidate' and action = 'deleted' then regexp_replace(summary, '^Deleted candidate ', 'Candidat supprimé : ')
  when entity_type = 'opening' and action = 'created' then regexp_replace(summary, '^Created opening ', 'Offre créée : ')
  when entity_type = 'opening' and action = 'updated' then regexp_replace(summary, '^Edited opening ', 'Offre modifiée : ')
  when entity_type = 'opening' and action = 'deleted' then regexp_replace(summary, '^Deleted opening ', 'Offre supprimée : ')
  when entity_type = 'opening' and action = 'status_changed' then
    substring(summary from '^(.*?): ') || ' : ' || private.opening_status_label((details->>'from')::public.opening_status) || ' → '
      || private.opening_status_label((details->>'to')::public.opening_status)
  when action = 'scheduled' then regexp_replace(summary, '^Interview with (.*) scheduled for (.*)$', 'Entretien avec \1 prévu le \2')
  when action = 'cancelled' then regexp_replace(summary, '^Interview with (.*) cancelled$', 'Entretien avec \1 annulé')
  when action = 'rescheduled' then regexp_replace(summary, '^Interview with (.*) moved to (.*)$', 'Entretien avec \1 déplacé au \2')
  when action = 'feedback' then replace(replace(replace(regexp_replace(summary, '^Interview feedback for (.*): (.*)$', 'Compte rendu d''entretien pour \1 : \2'),
       ': No hire', ': ne pas embaucher'), ': Hire', ': à embaucher'), ': Maybe', ': à revoir')
  when action = 'joined' then regexp_replace(regexp_replace(regexp_replace(regexp_replace(summary, '^(.*) joined as (\w+)$', '\1 a rejoint l''équipe (\2)'),
       '\(admin\)$', '(administrateur)'), '\(recruiter\)$', '(recruteur)'), '\(viewer\)$', '(lecteur)')
  when action = 'role_changed' then
    substring(summary from '^(.*?): ') || ' : ' || private.role_label((details->>'from')::public.user_role) || ' → ' || private.role_label((details->>'to')::public.user_role)
  when action = 'reactivated' then regexp_replace(summary, ' reactivated$', ' réactivé(e)')
  when action = 'deactivated' then regexp_replace(summary, ' deactivated$', ' désactivé(e)')
  when action = 'invited' then regexp_replace(regexp_replace(regexp_replace(regexp_replace(summary, '^Invited (.*) as (\w+)$', 'Invitation envoyée à \1 (\2)'),
       '\(admin\)$', '(administrateur)'), '\(recruiter\)$', '(recruteur)'), '\(viewer\)$', '(lecteur)')
  when action = 'invitation_revoked' then regexp_replace(summary, '^Revoked invitation for ', 'Invitation révoquée : ')
  when entity_type in ('template', 'location', 'department') and action = 'created' then
    regexp_replace(summary, '^Created (template|location|department) (.*)$', 'Création du ' ||
      case entity_type when 'template' then 'questionnaire' when 'location' then 'site' else 'département' end || ' « \2 »')
  when entity_type in ('template', 'location', 'department') and action = 'renamed' then
    regexp_replace(summary, '^Renamed (template|location|department) (.*) → (.*)$',
      case entity_type when 'template' then 'Questionnaire' when 'location' then 'Site' else 'Département' end || ' renommé : « \2 » → « \3 »')
  when entity_type in ('template', 'location', 'department') and action = 'deleted' then
    regexp_replace(summary, '^Deleted (template|location|department) (.*)$', 'Suppression du ' ||
      case entity_type when 'template' then 'questionnaire' when 'location' then 'site' else 'département' end || ' « \2 »')
  when action = 'email_prepared' then regexp_replace(summary, '^Email to (.*?): ', 'E-mail à \1 : ')
  else summary end;

alter table public.openings enable trigger log_activity;
