-- =====================================================================
-- 19. Workflow de recrutement
--   * transitions d'étape autorisées (contrôlées par la base)
--   * deux statuts finaux : Embauché et Refusé (avec motif)
--   * protection de l'embauche, réouverture réservée aux administrateurs
--   * date limite de candidature et nombre de postes par offre
--   * clôture d'une offre : refus / vivier des candidats restants, archivage
--   * candidature spontanée → vivier
-- =====================================================================

-- ---------------------------------------------------------------------
-- A. Colonnes
-- ---------------------------------------------------------------------
alter table public.openings
  add column if not exists closes_at date,               -- dernier jour pour postuler (inclus)
  add column if not exists positions int not null default 1;
alter table public.openings drop constraint if exists openings_positions_check;
alter table public.openings add constraint openings_positions_check check (positions between 1 and 999);

alter table public.opening_applicants
  add column if not exists stage_reason text,              -- motif d'un refus
  add column if not exists previous_stage public.applicant_stage; -- étape avant la dernière décision
alter table public.opening_applicants drop constraint if exists opening_applicants_stage_reason_check;
alter table public.opening_applicants add constraint opening_applicants_stage_reason_check
  check (stage_reason is null or stage_reason in
    ('not_retained', 'interview_failed', 'offer_declined', 'withdrawn', 'position_filled'));

-- ---------------------------------------------------------------------
-- B. Libellés
-- ---------------------------------------------------------------------
create or replace function private.opening_status_label(s public.opening_status)
returns text language sql immutable set search_path = '' as $$
  select case s when 'published' then 'publiée' when 'internal' then 'interne'
                when 'archived' then 'archivée' else 'brouillon' end
$$;

create or replace function private.stage_reason_label(r text)
returns text language sql immutable set search_path = '' as $$
  select case r when 'not_retained' then 'candidature non retenue'
                when 'interview_failed' then 'entretien non concluant'
                when 'offer_declined' then 'offre déclinée'
                when 'withdrawn' then 'désistement'
                when 'position_filled' then 'poste pourvu' end
$$;

-- ---------------------------------------------------------------------
-- C. Transitions autorisées
--   Nouveau        → Présélectionné, Entretien, Refusé, Vivier
--   Présélectionné → Entretien, Refusé, Vivier
--   Entretien      → Offre, Refusé, Vivier
--   Offre          → Embauché, Refusé, Vivier
--   Vivier         → Nouveau (réactivation sur une offre)
--   Embauché, Refusé : statuts finaux
-- ---------------------------------------------------------------------
create or replace function private.stage_transition_allowed(p_from public.applicant_stage, p_to public.applicant_stage)
returns boolean language sql immutable set search_path = '' as $$
  select case p_from
    when 'new'         then p_to in ('shortlisted', 'interviewed', 'rejected', 'talentpool')
    when 'shortlisted' then p_to in ('interviewed', 'rejected', 'talentpool')
    when 'interviewed' then p_to in ('offered', 'rejected', 'talentpool')
    when 'offered'     then p_to in ('hired', 'rejected', 'talentpool')
    when 'talentpool'  then p_to = 'new'
    else false
  end
$$;

create or replace function private.trg_enforce_stage()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_status public.opening_status;
begin
  if coalesce(current_setting('profiler.reopen', true), '') = 'on' then
    return new; -- réouverture par un administrateur (public.reopen_application)
  end if;

  if new.opening_id is not null then
    select status into v_status from public.openings where id = new.opening_id;
  end if;

  if tg_op = 'INSERT' then
    -- Sans offre (candidature spontanée, ajout manuel) : directement dans le vivier.
    if new.opening_id is null then
      new.stage := 'talentpool';
    elsif new.stage in ('hired', 'rejected') then
      raise exception 'Une nouvelle candidature commence à l''étape « Nouveau » (ou une étape en cours), pas à « % ».',
        private.stage_label(new.stage) using errcode = 'P0001';
    end if;
    if v_status = 'archived' then
      raise exception 'Cette offre est archivée : elle ne reçoit plus de candidats.' using errcode = 'P0001';
    end if;
    new.stage_reason := case when new.stage = 'rejected' then new.stage_reason end;
    return new;
  end if;

  -- Changement d'offre (déplacement ou réactivation depuis le vivier)
  if new.opening_id is distinct from old.opening_id then
    if old.stage = 'hired' then
      raise exception 'Candidature embauchée : elle ne peut pas être déplacée.' using errcode = 'P0001';
    elsif old.stage = 'rejected' then
      raise exception 'Candidature refusée (statut final) : elle ne peut pas être déplacée.' using errcode = 'P0001';
    end if;
    if new.opening_id is null then
      new.stage := 'talentpool';
    elsif v_status = 'archived' then
      raise exception 'Cette offre est archivée : choisissez une offre en cours.' using errcode = 'P0001';
    elsif new.stage <> 'new' then
      raise exception 'Un candidat déplacé vers une offre repart à l''étape « Nouveau ».' using errcode = 'P0001';
    end if;
    new.previous_stage := old.stage;
    new.stage_reason := null;
    return new;
  end if;

  if new.stage is distinct from old.stage then
    if old.stage = 'hired' then
      raise exception 'Ce candidat est embauché : son étape ne peut plus changer. Un administrateur peut annuler l''embauche s''il s''agit d''une erreur.'
        using errcode = 'P0001';
    elsif old.stage = 'rejected' then
      raise exception 'Cette candidature est refusée (statut final). Un administrateur peut la rouvrir s''il s''agit d''une erreur.'
        using errcode = 'P0001';
    elsif v_status = 'archived' then
      raise exception 'Cette offre est archivée : ses candidatures ne changent plus d''étape.' using errcode = 'P0001';
    elsif old.stage = 'talentpool' and new.stage = 'new' and new.opening_id is null then
      raise exception 'Choisissez une offre pour réactiver ce candidat.' using errcode = 'P0001';
    elsif not private.stage_transition_allowed(old.stage, new.stage) then
      raise exception 'Passage impossible de « % » à « % ».', private.stage_label(old.stage), private.stage_label(new.stage)
        using errcode = 'P0001';
    end if;
    new.previous_stage := old.stage;
    if new.stage = 'rejected' then
      new.stage_reason := coalesce(new.stage_reason, case old.stage
        when 'interviewed' then 'interview_failed'
        when 'offered' then 'offer_declined'
        else 'not_retained' end);
    else
      new.stage_reason := null;
    end if;
  elsif new.stage_reason is distinct from old.stage_reason and new.stage <> 'rejected' then
    new.stage_reason := null;
  end if;
  return new;
end $$;

drop trigger if exists aa_enforce_stage on public.opening_applicants;
create trigger aa_enforce_stage before insert or update on public.opening_applicants
  for each row execute function private.trg_enforce_stage();

-- Le motif apparaît dans le journal d'activité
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
    return null;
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
        format('%s : %s → %s%s%s', v_name, private.stage_label(old.stage), private.stage_label(new.stage),
               coalesce(' — ' || private.stage_reason_label(new.stage_reason), ''),
               coalesce(' (' || v_title || ')', '')),
        jsonb_build_object('from', old.stage, 'to', new.stage, 'reason', new.stage_reason), new.applicant_id, new.opening_id);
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

-- ---------------------------------------------------------------------
-- D. Réouverture d'un statut final (administrateurs, en cas d'erreur)
--    Embauché → Offre ; Refusé → étape précédente
-- ---------------------------------------------------------------------
create or replace function public.reopen_application(p_application uuid)
returns public.applicant_stage
language plpgsql security invoker set search_path = '' as $$
declare
  v_row public.opening_applicants%rowtype;
  v_to public.applicant_stage;
begin
  if not private.is_company_admin() then
    raise exception 'Seul un administrateur peut rouvrir une candidature.' using errcode = 'P0001';
  end if;
  select * into v_row from public.opening_applicants where id = p_application;
  if not found then
    raise exception 'Candidature introuvable.' using errcode = 'P0001';
  end if;
  if v_row.stage = 'hired' then
    v_to := 'offered';
  elsif v_row.stage = 'rejected' then
    v_to := case when v_row.previous_stage in ('new', 'shortlisted', 'interviewed', 'offered') then v_row.previous_stage else 'new' end;
  else
    raise exception 'Seule une candidature embauchée ou refusée peut être rouverte.' using errcode = 'P0001';
  end if;
  perform set_config('profiler.reopen', 'on', true);
  update public.opening_applicants set stage = v_to, stage_reason = null, previous_stage = v_row.stage where id = p_application;
  perform set_config('profiler.reopen', '', true);
  return v_to;
end $$;
revoke all on function public.reopen_application(uuid) from public, anon;
grant execute on function public.reopen_application(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- E. Déplacement vers une offre : les statuts finaux sont ignorés (et signalés)
-- ---------------------------------------------------------------------
create or replace function public.move_to_opening(p_application_ids uuid[], p_opening uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  r record;
  n int;
  moved int := 0;
  skipped text[] := '{}';
  finals text[] := '{}';
begin
  if not exists (select 1 from public.openings where id = p_opening) then
    raise exception 'Offre introuvable.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.openings where id = p_opening and status = 'archived') then
    raise exception 'Cette offre est archivée : choisissez une offre en cours.' using errcode = 'P0001';
  end if;

  for r in
    select oa.id, oa.applicant_id, oa.opening_id, oa.stage, trim(a.first_name || ' ' || a.last_name) as name
    from public.opening_applicants oa
    join public.applicants a on a.id = oa.applicant_id
    where oa.id = any (p_application_ids)
  loop
    if r.stage in ('hired', 'rejected') then
      finals := finals || r.name;
      continue;
    end if;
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

  return jsonb_build_object('moved', moved, 'skipped', to_jsonb(skipped), 'final', to_jsonb(finals));
end $$;

-- ---------------------------------------------------------------------
-- F. Clôture d'une offre : candidats restants au vivier ou refusés, archivage
-- ---------------------------------------------------------------------
create or replace function public.close_opening(
  p_opening uuid, p_to_pool uuid[] default '{}', p_to_reject uuid[] default '{}', p_archive boolean default true
)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_pool int := 0;
  v_rejected int := 0;
begin
  if not private.can_edit() then
    raise exception 'Vous n''êtes pas autorisé à clôturer une offre.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.openings where id = p_opening) then
    raise exception 'Offre introuvable.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.openings where id = p_opening and status = 'archived') then
    raise exception 'Cette offre est déjà archivée.' using errcode = 'P0001';
  end if;

  -- Un candidat déjà embauché ailleurs ne retourne pas au vivier : il est refusé pour ce poste.
  update public.opening_applicants oa set stage = 'rejected', stage_reason = 'position_filled'
   where oa.opening_id = p_opening and oa.stage in ('new', 'shortlisted', 'interviewed', 'offered')
     and (oa.id = any (p_to_reject)
          or (oa.id = any (p_to_pool) and exists (select 1 from public.opening_applicants h
                                                   where h.applicant_id = oa.applicant_id and h.stage = 'hired')));
  get diagnostics v_rejected = row_count;

  update public.opening_applicants set stage = 'talentpool'
   where opening_id = p_opening and stage in ('new', 'shortlisted', 'interviewed', 'offered') and id = any (p_to_pool);
  get diagnostics v_pool = row_count;

  if p_archive then
    update public.openings set status = 'archived' where id = p_opening;
  end if;

  return jsonb_build_object('pool', v_pool, 'rejected', v_rejected, 'archived', p_archive,
    'remaining', (select count(*) from public.opening_applicants
                   where opening_id = p_opening and stage in ('new', 'shortlisted', 'interviewed', 'offered')));
end $$;
revoke all on function public.close_opening(uuid, uuid[], uuid[], boolean) from public, anon;
grant execute on function public.close_opening(uuid, uuid[], uuid[], boolean) to authenticated;

-- ---------------------------------------------------------------------
-- G. Vue des candidatures : motif, étape précédente, « déjà embauché », offre
-- ---------------------------------------------------------------------
create or replace view public.applications with (security_invoker = true) as
select oa.id, oa.stage, oa.rating, oa.source, oa.notes, oa.created_at, oa.updated_at, oa.opening_id,
       o.title as opening_title, o.code as opening_code, o.status as opening_status,
       a.id as applicant_id, a.first_name, a.last_name, (a.first_name || ' ' || a.last_name) as full_name,
       a.email, a.phone, a.city, a.experience, a.skills, a.resume_path,
       oa.score, oa.knockout, oa.score_details,
       coalesce(nullif(o.domain, ''), a.domain) as domain,
       case when nullif(o.domain, '') is not null then o.subdomain else a.subdomain end as subdomain,
       oa.stage_reason, oa.previous_stage,
       exists (select 1 from public.opening_applicants h
                where h.applicant_id = oa.applicant_id and h.stage = 'hired' and h.id <> oa.id) as already_hired
  from public.opening_applicants oa
  join public.applicants a on a.id = oa.applicant_id
  left join public.openings o on o.id = oa.opening_id;

-- ---------------------------------------------------------------------
-- H. Site carrières : date limite
-- ---------------------------------------------------------------------
create or replace function private.opening_is_open(o public.openings)
returns boolean language sql stable set search_path = '' as $$
  select o.status = 'published' and (o.closes_at is null or o.closes_at >= current_date)
$$;

create or replace function public.get_careers_page(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'company', jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug, 'website', c.website),
    'openings', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', o.id, 'title', o.title, 'code', o.code, 'type', o.type, 'remote', o.remote,
               'experience', o.experience, 'domain', o.domain, 'subdomain', o.subdomain, 'created_at', o.created_at,
               'closes_at', o.closes_at, 'department', d.name,
               'location', case when l.id is null then null
                                else jsonb_build_object('name', l.name, 'city', l.city, 'country', l.country) end)
             order by o.created_at desc)
      from public.openings o
      left join public.departments d on d.id = o.department_id
      left join public.locations l on l.id = o.location_id
      where o.company_id = c.id and private.opening_is_open(o)
    ), '[]'::jsonb)
  )
  from public.companies c
  where c.slug = p_slug and c.status = 'active'
$$;

-- L'offre reste lisible après la date limite (pour afficher « candidatures closes »), mais n'accepte plus de candidats.
create or replace function public.get_public_opening(p_slug text, p_opening_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'company', jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug, 'website', c.website),
    'opening', jsonb_build_object(
      'id', o.id, 'title', o.title, 'code', o.code, 'description', o.description, 'type', o.type,
      'remote', o.remote, 'experience', o.experience, 'domain', o.domain, 'subdomain', o.subdomain, 'created_at', o.created_at,
      'closes_at', o.closes_at, 'is_open', private.opening_is_open(o),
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

-- Le cœur de la candidature refuse une offre dont la date limite est passée.
do $$
declare
  v_def text := pg_get_functiondef('private.submit_application_core(uuid, text, text, text, text, text, integer, text, text, jsonb, text[])'::regprocedure);
  v_old text := 'where id = p_opening_id and status = ''published'';';
begin
  if position('closes_at' in v_def) = 0 then
    if position(v_old in v_def) = 0 then
      raise exception 'submit_application_core : motif introuvable';
    end if;
    execute replace(v_def, v_old,
      'where id = p_opening_id and status = ''published'' and (closes_at is null or closes_at >= current_date);');
  end if;
end $$;

create or replace function public.get_sitemap()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'slug', c.slug,
           'updated_at', (select max(o.updated_at) from public.openings o where o.company_id = c.id and private.opening_is_open(o)),
           'openings', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'updated_at', o.updated_at)
                                                  order by o.updated_at desc), '[]'::jsonb)
                          from public.openings o where o.company_id = c.id and private.opening_is_open(o))
         )), '[]'::jsonb)
    from public.companies c
   where c.status = 'active'
$$;

-- Les visiteurs peuvent déposer un CV dès que l'entreprise est active (candidature spontanée possible).
create or replace function private.accepts_applications(p_company text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.companies c where c.id::text = p_company and c.status = 'active')
$$;

-- ---------------------------------------------------------------------
-- I. Candidature spontanée → vivier
-- ---------------------------------------------------------------------
create or replace function public.submit_spontaneous_application(
  p_slug text, p_first_name text, p_last_name text, p_email text, p_phone text, p_city text,
  p_experience integer, p_resume_path text, p_cover_letter_path text default null,
  p_skills text[] default '{}', p_domain text default '', p_subdomain text default '', p_message text default null,
  p_website text default null, p_elapsed_ms integer default null
)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_prefix text;
  v_applicant uuid;
  v_app uuid;
  v_skills text[];
  v_ip text := nullif(trim(split_part(coalesce(
                 current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), '');
begin
  -- Anti-spam (mêmes règles que pour une offre)
  if coalesce(p_website, '') <> '' or (p_elapsed_ms is not null and p_elapsed_ms < 3000) then
    return true;
  end if;
  if v_ip is not null and (select count(*) from private.submission_log
                            where ip = v_ip and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Trop de candidatures envoyées depuis votre connexion. Réessayez dans une heure.' using errcode = 'P0001';
  end if;
  if (select count(*) from private.submission_log where email = v_email and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Trop de candidatures envoyées avec cette adresse. Réessayez dans une heure.' using errcode = 'P0001';
  end if;

  select id into v_company from public.companies where slug = p_slug and status = 'active';
  if v_company is null then
    raise exception 'Cette entreprise ne reçoit pas de candidatures en ligne.' using errcode = 'P0001';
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
  if length(coalesce(p_message, '')) > 3000 or length(coalesce(p_domain, '')) > 120 or length(coalesce(p_subdomain, '')) > 120 then
    raise exception 'Votre message est trop long (3 000 caractères au maximum).' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(s order by n), '{}') into v_skills from (
    select distinct on (lower(trim(s))) trim(s) as s, n
    from unnest(coalesce(p_skills, '{}')) with ordinality as t(s, n)
    where trim(s) <> '' order by lower(trim(s)), n) x;
  if cardinality(v_skills) > 30 or exists (select 1 from unnest(v_skills) s where length(s) > 60) then
    raise exception '30 compétences au maximum, de 60 caractères chacune.' using errcode = 'P0001';
  end if;

  v_prefix := v_company::text || '/applications/';
  if p_resume_path is null or left(p_resume_path, length(v_prefix)) <> v_prefix
     or not exists (select 1 from storage.objects where bucket_id = 'resumes' and name = p_resume_path) then
    raise exception 'Veuillez joindre votre CV.' using errcode = 'P0001';
  end if;
  if p_cover_letter_path is not null and (left(p_cover_letter_path, length(v_prefix)) <> v_prefix
     or not exists (select 1 from storage.objects where bucket_id = 'resumes' and name = p_cover_letter_path)) then
    raise exception 'L''envoi de la lettre de motivation a échoué. Veuillez réessayer.' using errcode = 'P0001';
  end if;

  select id into v_applicant from public.applicants where company_id = v_company and lower(email) = v_email;
  if v_applicant is null then
    insert into public.applicants (company_id, first_name, last_name, email, phone, city, experience,
                                   resume_path, cover_letter_path, skills, source, domain, subdomain, notes)
    values (v_company, trim(p_first_name), trim(p_last_name), v_email, trim(p_phone), trim(p_city), p_experience,
            p_resume_path, p_cover_letter_path, v_skills, 'Candidature spontanée',
            coalesce(p_domain, ''), coalesce(p_subdomain, ''), nullif(trim(coalesce(p_message, '')), ''))
    returning id into v_applicant;
  else
    update public.applicants
       set phone = trim(p_phone), city = trim(p_city), experience = p_experience, resume_path = p_resume_path,
           cover_letter_path = coalesce(p_cover_letter_path, cover_letter_path),
           domain = case when coalesce(p_domain, '') <> '' then p_domain else domain end,
           subdomain = case when coalesce(p_domain, '') <> '' then coalesce(p_subdomain, '') else subdomain end,
           skills = (select coalesce(array_agg(s order by n), '{}') from (
                       select distinct on (lower(trim(s))) trim(s) as s, n
                       from unnest(skills || v_skills) with ordinality as t(s, n)
                       where trim(s) <> '' order by lower(trim(s)), n) x)
     where id = v_applicant;
  end if;

  -- Une seule fiche « vivier » sans offre par candidat : elle est mise à jour si elle existe.
  select id into v_app from public.opening_applicants
   where applicant_id = v_applicant and opening_id is null and stage = 'talentpool';
  if v_app is null then
    insert into public.opening_applicants (opening_id, applicant_id, stage, source, notes)
    values (null, v_applicant, 'talentpool', 'Candidature spontanée', nullif(trim(coalesce(p_message, '')), ''));
  else
    update public.opening_applicants
       set notes = coalesce(nullif(trim(coalesce(p_message, '')), ''), notes), source = 'Candidature spontanée'
     where id = v_app;
  end if;

  insert into private.submission_log (ip, email) values (v_ip, v_email);
  return true;
end $$;
revoke all on function public.submit_spontaneous_application(text, text, text, text, text, text, integer, text, text, text[], text, text, text, text, integer) from public;
grant execute on function public.submit_spontaneous_application(text, text, text, text, text, text, integer, text, text, text[], text, text, text, text, integer) to anon, authenticated;
