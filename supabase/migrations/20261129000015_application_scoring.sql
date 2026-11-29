-- =====================================================================
-- Application scoring: every application gets a 0-100 match score against
-- its opening's criteria, with an explainable breakdown.
--
--   Criterion                Weight   Applies when
--   required skills            35     opening.required_skills not empty
--   preferred skills           15     opening.preferred_skills not empty
--   experience                 20     opening.min_experience is set
--   screening answers          20     a question of the template has an ideal answer
--   location                    5     opening.preferred_cities not empty
--   complete file (CV)          5     always (once another criterion applies)
--
-- Score = earned / sum of applicable weights. No criterion set => score null.
-- A "knockout" question answered the wrong way flags the application (an unanswered one does not)
-- (knockout = true); the score itself is kept so the recruiter sees both.
--
-- The score is always computed by the database (BEFORE trigger), so it cannot
-- be written by the client, and it is refreshed when the candidate, the
-- opening's criteria or the screening questions change.
-- =====================================================================

-- ---------- criteria ----------
alter table public.openings
  add column required_skills  text[] not null default '{}',
  add column preferred_skills text[] not null default '{}',
  add column min_experience   int check (min_experience between 0 and 60),
  add column preferred_cities text[] not null default '{}';

alter table public.openings
  add constraint openings_criteria_size check (
    cardinality(required_skills) <= 30 and cardinality(preferred_skills) <= 30 and cardinality(preferred_cities) <= 30);

-- ideal_answer, by question type:
--   yes_no          true | false
--   dropdown        ["accepted option", ...]
--   multiple_choice ["wanted option", ...]   (share of wanted options ticked)
--   number          minimum value, e.g. 3
alter table public.questions
  add column ideal_answer jsonb,
  add column knockout boolean not null default false;

alter table public.questions
  add constraint questions_ideal_answer_shape check (
    ideal_answer is null
    or (type = 'yes_no' and jsonb_typeof(ideal_answer) = 'boolean')
    or (type in ('dropdown', 'multiple_choice') and jsonb_typeof(ideal_answer) = 'array' and jsonb_array_length(ideal_answer) > 0)
    or (type = 'number' and jsonb_typeof(ideal_answer) = 'number')),
  add constraint questions_knockout_needs_ideal check (not knockout or ideal_answer is not null);

-- ---------- result ----------
alter table public.opening_applicants
  add column score int check (score between 0 and 100),
  add column score_details jsonb not null default '{}'::jsonb,
  add column knockout boolean not null default false,
  add column scored_at timestamptz;

create index opening_applicants_opening_score_idx on public.opening_applicants (opening_id, knockout, score desc nulls last);

-- ---------- helpers ----------
-- lower case, no accents, single spaces: "  Soudure  TIG " -> "soudure tig"
create or replace function private.norm(p text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(lower(translate(trim(coalesce(p, '')),
    'àáâäãåèéêëìíîïòóôöõùúûüçñÀÁÂÄÃÅÈÉÊËÌÍÎÏÒÓÔÖÕÙÚÛÜÇÑ',
    'aaaaaaeeeeiiiiooooouuuucnAAAAAAEEEEIIIIOOOOOUUUUCN')), '\s+', ' ', 'g')
$$;

-- does the candidate list contain this skill? exact match, or one contains the other (>= 3 chars)
create or replace function private.skill_match(p_wanted text, p_have text[])
returns boolean language sql immutable set search_path = '' as $$
  select exists (
    select 1 from unnest(coalesce(p_have, '{}')) h
    where private.norm(h) <> ''
      and (private.norm(h) = private.norm(p_wanted)
           or (length(private.norm(p_wanted)) >= 3 and length(private.norm(h)) >= 3
               and (position(private.norm(p_wanted) in private.norm(h)) > 0
                    or position(private.norm(h) in private.norm(p_wanted)) > 0))))
$$;

-- ---------- the scorer ----------
create or replace function private.compute_score(p_opening uuid, p_applicant uuid, p_answers jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  o public.openings%rowtype;
  a public.applicants%rowtype;
  comps jsonb := '[]'::jsonb;
  knock jsonb := '[]'::jsonb;
  w_total numeric := 0;
  w_earned numeric := 0;
  matched text[]; missing text[];
  frac numeric;
  q record;
  v jsonb;
  q_frac numeric;
  q_items jsonb := '[]'::jsonb;
  q_n int := 0;
  q_sum numeric := 0;
begin
  if p_opening is null then
    return jsonb_build_object('score', null, 'reason', 'no_opening');
  end if;
  select * into o from public.openings where id = p_opening;
  select * into a from public.applicants where id = p_applicant;
  if o.id is null or a.id is null then
    return jsonb_build_object('score', null, 'reason', 'missing');
  end if;

  -- required skills (35)
  if cardinality(o.required_skills) > 0 then
    select coalesce(array_agg(s) filter (where private.skill_match(s, a.skills)), '{}'),
           coalesce(array_agg(s) filter (where not private.skill_match(s, a.skills)), '{}')
      into matched, missing from unnest(o.required_skills) s;
    frac := cardinality(matched)::numeric / cardinality(o.required_skills);
    w_total := w_total + 35; w_earned := w_earned + 35 * frac;
    comps := comps || jsonb_build_object('key', 'required_skills', 'weight', 35, 'earned', round(35 * frac, 1),
                                         'matched', to_jsonb(matched), 'missing', to_jsonb(missing));
  end if;

  -- preferred skills (15)
  if cardinality(o.preferred_skills) > 0 then
    select coalesce(array_agg(s) filter (where private.skill_match(s, a.skills)), '{}'),
           coalesce(array_agg(s) filter (where not private.skill_match(s, a.skills)), '{}')
      into matched, missing from unnest(o.preferred_skills) s;
    frac := cardinality(matched)::numeric / cardinality(o.preferred_skills);
    w_total := w_total + 15; w_earned := w_earned + 15 * frac;
    comps := comps || jsonb_build_object('key', 'preferred_skills', 'weight', 15, 'earned', round(15 * frac, 1),
                                         'matched', to_jsonb(matched), 'missing', to_jsonb(missing));
  end if;

  -- experience (20): full marks at the minimum, proportional below it
  if o.min_experience is not null then
    frac := case when o.min_experience = 0 or a.experience >= o.min_experience then 1
                 else greatest(a.experience, 0)::numeric / o.min_experience end;
    w_total := w_total + 20; w_earned := w_earned + 20 * frac;
    comps := comps || jsonb_build_object('key', 'experience', 'weight', 20, 'earned', round(20 * frac, 1),
                                         'years', a.experience, 'required', o.min_experience);
  end if;

  -- screening answers (20): each question with an ideal answer counts equally
  for q in
    select qq.id, qq.title, qq.type, qq.ideal_answer, qq.knockout
    from public.questions qq
    where qq.template_id = o.template_id and qq.ideal_answer is not null
    order by qq.position
  loop
    v := coalesce(p_answers, '{}'::jsonb) -> q.id::text;
    q_frac := case
      when v is null or v = 'null'::jsonb then 0
      when q.type = 'yes_no' then case when v = q.ideal_answer then 1 else 0 end
      when q.type = 'dropdown' then case when jsonb_typeof(v) = 'string' and q.ideal_answer ? (v #>> '{}') then 1 else 0 end
      when q.type = 'multiple_choice' then case when jsonb_typeof(v) = 'array' then
             (select count(*) from jsonb_array_elements_text(q.ideal_answer) w where v ? w)::numeric
             / jsonb_array_length(q.ideal_answer) else 0 end
      when q.type = 'number' then case
             when jsonb_typeof(v) <> 'number' then 0
             when (v #>> '{}')::numeric >= (q.ideal_answer #>> '{}')::numeric then 1
             when (q.ideal_answer #>> '{}')::numeric <= 0 then 0
             else greatest((v #>> '{}')::numeric, 0) / (q.ideal_answer #>> '{}')::numeric end
      else 0 end;
    q_n := q_n + 1; q_sum := q_sum + q_frac;
    q_items := q_items || jsonb_build_object('id', q.id, 'title', q.title, 'ok', round(q_frac, 2), 'knockout', q.knockout,
                                             'answered', not (v is null or v = 'null'::jsonb));
    -- only a wrong answer eliminates: a question the candidate never saw (added later) does not
    if q.knockout and not (v is null or v = 'null'::jsonb)
       and (q_frac = 0 or (q.type <> 'multiple_choice' and q_frac < 1)) then
      knock := knock || to_jsonb(q.title);
    end if;
  end loop;
  if q_n > 0 then
    frac := q_sum / q_n;
    w_total := w_total + 20; w_earned := w_earned + 20 * frac;
    comps := comps || jsonb_build_object('key', 'answers', 'weight', 20, 'earned', round(20 * frac, 1), 'questions', q_items);
  end if;

  -- location (5)
  if cardinality(o.preferred_cities) > 0 then
    frac := case when exists (select 1 from unnest(o.preferred_cities) c
                              where private.norm(c) <> '' and private.norm(c) = private.norm(a.city)) then 1 else 0 end;
    w_total := w_total + 5; w_earned := w_earned + 5 * frac;
    comps := comps || jsonb_build_object('key', 'location', 'weight', 5, 'earned', 5 * frac,
                                         'city', a.city, 'wanted', to_jsonb(o.preferred_cities));
  end if;

  if w_total = 0 then
    return jsonb_build_object('score', null, 'reason', 'no_criteria');
  end if;

  -- complete file (5): CV attached
  frac := case when a.resume_path is not null then 1 else 0 end;
  w_total := w_total + 5; w_earned := w_earned + 5 * frac;
  comps := comps || jsonb_build_object('key', 'resume', 'weight', 5, 'earned', 5 * frac, 'has_resume', a.resume_path is not null);

  return jsonb_build_object(
    'score', round(100 * w_earned / w_total)::int,
    'components', comps,
    'knockout', knock,
    'version', 1);
end $$;

-- ---------- keep scores fresh ----------
-- BEFORE trigger on applications: always recompute (the client cannot set a score).
-- Named zz_ so it runs after set_updated_at; a rescore-only update keeps updated_at.
create or replace function private.trg_score_application()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  r := private.compute_score(new.opening_id, new.applicant_id, new.answers);
  new.score := (r ->> 'score')::int;
  new.score_details := r;
  new.knockout := jsonb_array_length(coalesce(r -> 'knockout', '[]'::jsonb)) > 0;
  new.scored_at := now();
  if tg_op = 'UPDATE' and coalesce(current_setting('profiler.rescoring', true), '') = 'on' then
    new.updated_at := old.updated_at;
  end if;
  return new;
end $$;

create trigger zz_score_application
  before insert or update on public.opening_applicants
  for each row execute function private.trg_score_application();

-- Rescore helper: touching the rows fires the trigger above without logging or bumping updated_at.
create or replace function private.rescore(p_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_prev text := coalesce(current_setting('profiler.rescoring', true), '');
begin
  if coalesce(cardinality(p_ids), 0) = 0 then return; end if;
  perform set_config('profiler.rescoring', 'on', true);
  update public.opening_applicants set scored_at = now() where id = any (p_ids);
  perform set_config('profiler.rescoring', v_prev, true);
end $$;

-- candidate profile changed
create or replace function private.trg_rescore_applicant()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.skills, new.experience, new.city, new.resume_path) is distinct from
     (old.skills, old.experience, old.city, old.resume_path) then
    perform private.rescore(array(select id from public.opening_applicants where applicant_id = new.id and opening_id is not null));
  end if;
  return null;
end $$;

create trigger zz_rescore_applicant
  after update on public.applicants
  for each row execute function private.trg_rescore_applicant();

-- opening criteria (or its questionnaire) changed
create or replace function private.trg_rescore_opening()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.required_skills, new.preferred_skills, new.min_experience, new.preferred_cities, new.template_id) is distinct from
     (old.required_skills, old.preferred_skills, old.min_experience, old.preferred_cities, old.template_id) then
    perform private.rescore(array(select id from public.opening_applicants where opening_id = new.id));
  end if;
  return null;
end $$;

create trigger zz_rescore_opening
  after update on public.openings
  for each row execute function private.trg_rescore_opening();

-- screening question added, changed or removed
create or replace function private.trg_rescore_questions()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_templates uuid[];
begin
  if tg_op = 'UPDATE' and (new.ideal_answer, new.knockout, new.type, new.title, new.template_id)
                          is not distinct from (old.ideal_answer, old.knockout, old.type, old.title, old.template_id) then
    return null;
  end if;
  if tg_op = 'INSERT' and new.ideal_answer is null then return null; end if;
  if tg_op = 'DELETE' and old.ideal_answer is null then return null; end if;
  v_templates := array_remove(array[case when tg_op <> 'DELETE' then new.template_id end,
                                    case when tg_op <> 'INSERT' then old.template_id end], null);
  perform private.rescore(array(
    select oa.id from public.opening_applicants oa
    join public.openings o on o.id = oa.opening_id
    where o.template_id = any (v_templates)));
  return null;
end $$;

create trigger zz_rescore_questions
  after insert or update or delete on public.questions
  for each row execute function private.trg_rescore_questions();

revoke execute on function private.norm(text) from public, anon;
revoke execute on function private.skill_match(text, text[]) from public, anon;
revoke execute on function private.compute_score(uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function private.trg_score_application() from public, anon, authenticated;
revoke execute on function private.rescore(uuid[]) from public, anon, authenticated;
revoke execute on function private.trg_rescore_applicant() from public, anon, authenticated;
revoke execute on function private.trg_rescore_opening() from public, anon, authenticated;
revoke execute on function private.trg_rescore_questions() from public, anon, authenticated;

-- ---------- applications view: expose the score ----------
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
    oa.score, oa.knockout, oa.score_details
  from public.opening_applicants oa
  join public.applicants a on a.id = oa.applicant_id
  left join public.openings o on o.id = oa.opening_id;

-- ---------- careers page: candidates declare their skills ----------
create or replace function public.get_public_opening(p_slug text, p_opening_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'company', jsonb_build_object('id', c.id, 'name', c.name, 'slug', c.slug, 'website', c.website),
    'opening', jsonb_build_object(
      'id', o.id, 'title', o.title, 'code', o.code, 'description', o.description, 'type', o.type,
      'remote', o.remote, 'experience', o.experience, 'industry', o.industry, 'created_at', o.created_at,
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

drop function public.submit_application(uuid, text, text, text, text, text, int, text, text, jsonb);

create function public.submit_application(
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
    raise exception 'This position is no longer accepting applications.' using errcode = 'P0001';
  end if;

  if length(trim(coalesce(p_first_name, ''))) not between 1 and 100
     or length(trim(coalesce(p_last_name, ''))) not between 1 and 100 then
    raise exception 'Please enter your first and last name.' using errcode = 'P0001';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then
    raise exception 'Please enter a valid email address.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_phone, ''))) not between 6 and 30 then
    raise exception 'Please enter a valid phone number.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_city, ''))) not between 1 and 100 then
    raise exception 'Please enter your city.' using errcode = 'P0001';
  end if;
  if p_experience is null or p_experience not between 0 and 60 then
    raise exception 'Please enter your years of experience.' using errcode = 'P0001';
  end if;

  -- skills: trimmed, non-empty, unique (case-insensitive), at most 30 of 60 characters
  select coalesce(array_agg(s order by n), '{}') into v_skills from (
    select distinct on (lower(trim(s))) trim(s) as s, n
    from unnest(coalesce(p_skills, '{}')) with ordinality as t(s, n)
    where trim(s) <> ''
    order by lower(trim(s)), n) x;
  if cardinality(v_skills) > 30 or exists (select 1 from unnest(v_skills) s where length(s) > 60) then
    raise exception 'Please list at most 30 skills of up to 60 characters.' using errcode = 'P0001';
  end if;

  v_prefix := v_opening.company_id::text || '/applications/';
  if p_resume_path is null or left(p_resume_path, length(v_prefix)) <> v_prefix
     or not exists (select 1 from storage.objects where bucket_id = 'resumes' and name = p_resume_path) then
    raise exception 'Please attach your CV.' using errcode = 'P0001';
  end if;
  if p_cover_letter_path is not null and (left(p_cover_letter_path, length(v_prefix)) <> v_prefix
     or not exists (select 1 from storage.objects where bucket_id = 'resumes' and name = p_cover_letter_path)) then
    raise exception 'The cover letter upload failed. Please try again.' using errcode = 'P0001';
  end if;

  for q in
    select qq.id, qq.title, qq.type, qq.required, qq.options
    from public.questions qq
    where qq.template_id = v_opening.template_id and qq.type <> 'file'
  loop
    v := coalesce(p_answers, '{}'::jsonb) -> q.id::text;
    if v is null or v = 'null'::jsonb or v = '""'::jsonb or v = '[]'::jsonb then
      if q.required then
        raise exception 'Please answer: %', q.title using errcode = 'P0001';
      end if;
      continue;
    end if;
    if q.type = 'dropdown' and not (jsonb_typeof(v) = 'string' and (v #>> '{}') = any (q.options)) then
      raise exception 'Invalid answer for: %', q.title using errcode = 'P0001';
    elsif q.type = 'multiple_choice' and not (jsonb_typeof(v) = 'array'
          and not exists (select 1 from jsonb_array_elements_text(v) x where x <> all (q.options))) then
      raise exception 'Invalid answer for: %', q.title using errcode = 'P0001';
    elsif q.type = 'yes_no' and jsonb_typeof(v) <> 'boolean' then
      raise exception 'Invalid answer for: %', q.title using errcode = 'P0001';
    elsif q.type = 'number' and jsonb_typeof(v) <> 'number' then
      raise exception 'Invalid answer for: %', q.title using errcode = 'P0001';
    elsif q.type in ('short_text', 'long_text', 'date') and (jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 5000) then
      raise exception 'Invalid answer for: %', q.title using errcode = 'P0001';
    end if;
    v_answers := v_answers || jsonb_build_object(q.id::text, v);
  end loop;

  select id into v_applicant from public.applicants
   where company_id = v_opening.company_id and lower(email) = v_email;

  if v_applicant is null then
    insert into public.applicants (company_id, first_name, last_name, email, phone, city, experience,
                                   resume_path, cover_letter_path, skills, source)
    values (v_opening.company_id, trim(p_first_name), trim(p_last_name), v_email, trim(p_phone), trim(p_city),
            p_experience, p_resume_path, p_cover_letter_path, v_skills, 'Career page')
    returning id into v_applicant;
  else
    if exists (select 1 from public.opening_applicants where opening_id = v_opening.id and applicant_id = v_applicant) then
      raise exception 'You have already applied for this position.' using errcode = 'P0001';
    end if;
    -- keep skills already on file and add the new ones
    update public.applicants
       set phone = trim(p_phone), city = trim(p_city), experience = p_experience,
           resume_path = p_resume_path,
           cover_letter_path = coalesce(p_cover_letter_path, cover_letter_path),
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

revoke execute on function public.submit_application(uuid, text, text, text, text, text, int, text, text, jsonb, text[]) from public;
grant execute on function public.submit_application(uuid, text, text, text, text, text, int, text, text, jsonb, text[]) to anon, authenticated;

-- ---------- score every existing application ----------
select private.rescore(array(select id from public.opening_applicants where opening_id is not null));
