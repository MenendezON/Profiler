-- =====================================================================
-- 17. Verrouillage des connexions, anti-spam des candidatures, sitemap
-- =====================================================================

-- ---------------------------------------------------------------------
-- A. Verrouillage après 3 échecs pendant 15 minutes
-- ---------------------------------------------------------------------
-- Les tentatives sont comptées par e-mail (en minuscules), que le compte
-- existe ou non : la réponse est la même dans les deux cas, ce qui
-- n'apprend rien à un attaquant sur l'existence d'un compte.
create table if not exists private.login_attempts (
  email          text primary key,
  failed_count   int not null default 0,
  locked_until   timestamptz,
  last_failed_at timestamptz
);
alter table private.login_attempts enable row level security; -- aucun accès direct

-- Constantes de la politique
create or replace function private.lockout_max_attempts() returns int language sql immutable set search_path = '' as $$ select 3 $$;
create or replace function private.lockout_duration() returns interval language sql immutable set search_path = '' as $$ select interval '15 minutes' $$;

-- Enregistre un échec ; renvoie la date de fin de verrouillage si le compte vient d'être verrouillé.
create or replace function private.register_login_failure(p_email text)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_row private.login_attempts%rowtype;
begin
  insert into private.login_attempts as la (email, failed_count, last_failed_at)
  values (p_email, 1, now())
  on conflict (email) do update
     set failed_count = case
           -- un verrou expiré ou un dernier échec ancien remet le compteur à zéro
           when la.locked_until is not null and la.locked_until <= now() then 1
           when la.last_failed_at < now() - private.lockout_duration() then 1
           else la.failed_count + 1 end,
         locked_until = case when la.locked_until is not null and la.locked_until <= now() then null else la.locked_until end,
         last_failed_at = now()
  returning * into v_row;

  if v_row.failed_count >= private.lockout_max_attempts() and v_row.locked_until is null then
    update private.login_attempts
       set locked_until = now() + private.lockout_duration()
     where email = p_email
    returning locked_until into v_row.locked_until;
  end if;
  return v_row.locked_until;
end $$;

-- Point d'entrée de la page de connexion. Vérifie le mot de passe côté base
-- (bcrypt de auth.users) en appliquant la règle des 3 essais.
-- Réponse : { ok: bool, locked: bool, retry_after: secondes }
create or replace function public.login_attempt(p_email text, p_password text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_locked_until timestamptz;
  v_hash text;
  v_ok boolean;
begin
  if v_email = '' or coalesce(p_password, '') = '' then
    return jsonb_build_object('ok', false, 'locked', false, 'retry_after', 0);
  end if;

  select locked_until into v_locked_until from private.login_attempts where email = v_email;
  if v_locked_until > now() then
    return jsonb_build_object('ok', false, 'locked', true,
                              'retry_after', ceil(extract(epoch from v_locked_until - now()))::int);
  end if;

  select encrypted_password into v_hash from auth.users
   where lower(email) = v_email and deleted_at is null limit 1;
  -- Même coût de calcul que le compte existe ou non (pas d'oracle temporel)
  v_ok := extensions.crypt(p_password, coalesce(v_hash, extensions.gen_salt('bf', 10)))
          = coalesce(v_hash, '-');

  if v_ok then
    delete from private.login_attempts where email = v_email;
    return jsonb_build_object('ok', true, 'locked', false, 'retry_after', 0);
  end if;

  v_locked_until := private.register_login_failure(v_email);
  if v_locked_until > now() then
    return jsonb_build_object('ok', false, 'locked', true,
                              'retry_after', ceil(extract(epoch from v_locked_until - now()))::int);
  end if;
  return jsonb_build_object('ok', false, 'locked', false, 'retry_after', 0);
end $$;

revoke all on function public.login_attempt(text, text) from public;
grant execute on function public.login_attempt(text, text) to anon, authenticated;
revoke all on function private.register_login_failure(text) from public;

-- Hook « Password Verification Attempt » de Supabase Auth (offres Team / Enterprise).
-- Une fois activé dans Authentication > Hooks, il applique la même règle à TOUTES
-- les connexions, y compris les appels directs à l'API Auth.
create or replace function public.hook_password_verification_attempt(event jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
  v_locked_until timestamptz;
begin
  select lower(email) into v_email from auth.users where id = (event ->> 'user_id')::uuid;
  if v_email is null then
    return jsonb_build_object('decision', 'continue');
  end if;

  select locked_until into v_locked_until from private.login_attempts where email = v_email;
  if v_locked_until > now() then
    return jsonb_build_object('decision', 'reject',
      'message', 'Compte verrouillé après 3 tentatives. Réessayez dans 15 minutes.',
      'should_logout_user', false);
  end if;

  if (event ->> 'valid')::boolean then
    delete from private.login_attempts where email = v_email;
    return jsonb_build_object('decision', 'continue');
  end if;

  v_locked_until := private.register_login_failure(v_email);
  if v_locked_until > now() then
    return jsonb_build_object('decision', 'reject',
      'message', 'Compte verrouillé après 3 tentatives. Réessayez dans 15 minutes.',
      'should_logout_user', false);
  end if;
  return jsonb_build_object('decision', 'continue');
end $$;

revoke all on function public.hook_password_verification_attempt(jsonb) from public, anon, authenticated;
grant execute on function public.hook_password_verification_attempt(jsonb) to supabase_auth_admin;
grant usage on schema private to supabase_auth_admin;
grant select, insert, update, delete on private.login_attempts to supabase_auth_admin;

-- ---------------------------------------------------------------------
-- B. Anti-spam des candidatures : pot de miel, délai minimum, quotas
-- ---------------------------------------------------------------------
create table if not exists private.submission_log (
  id         bigint generated always as identity primary key,
  ip         text,
  email      text not null,
  created_at timestamptz not null default now()
);
create index if not exists submission_log_ip_idx on private.submission_log (ip, created_at);
create index if not exists submission_log_email_idx on private.submission_log (email, created_at);
alter table private.submission_log enable row level security;

-- L'ancienne fonction devient le cœur privé ; la fonction publique ajoute les contrôles.
alter function public.submit_application(uuid, text, text, text, text, text, integer, text, text, jsonb, text[])
  rename to submit_application_core;
alter function public.submit_application_core(uuid, text, text, text, text, text, integer, text, text, jsonb, text[])
  set schema private;
revoke all on function private.submit_application_core(uuid, text, text, text, text, text, integer, text, text, jsonb, text[])
  from public, anon, authenticated;

create or replace function public.submit_application(
  p_opening_id uuid, p_first_name text, p_last_name text, p_email text, p_phone text, p_city text,
  p_experience integer, p_resume_path text, p_cover_letter_path text default null,
  p_answers jsonb default '{}'::jsonb, p_skills text[] default '{}'::text[],
  p_website text default null,   -- pot de miel : champ invisible, toujours vide pour un humain
  p_elapsed_ms integer default null -- temps passé sur le formulaire
)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_ip text := nullif(trim(split_part(coalesce(
                 current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), '');
begin
  -- Robot : on fait comme si tout s'était bien passé, sans rien enregistrer.
  if coalesce(p_website, '') <> '' or (p_elapsed_ms is not null and p_elapsed_ms < 3000) then
    return true;
  end if;

  if v_ip is not null and (select count(*) from private.submission_log
                            where ip = v_ip and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'Trop de candidatures envoyées depuis votre connexion. Réessayez dans une heure.' using errcode = 'P0001';
  end if;
  if (select count(*) from private.submission_log
       where email = v_email and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Trop de candidatures envoyées avec cette adresse. Réessayez dans une heure.' using errcode = 'P0001';
  end if;

  perform private.submit_application_core(p_opening_id, p_first_name, p_last_name, p_email, p_phone, p_city,
                                          p_experience, p_resume_path, p_cover_letter_path, p_answers, p_skills);

  insert into private.submission_log (ip, email) values (v_ip, v_email);
  delete from private.submission_log where created_at < now() - interval '1 day';
  return true;
end $$;

revoke all on function public.submit_application(uuid, text, text, text, text, text, integer, text, text, jsonb, text[], text, integer) from public;
grant execute on function public.submit_application(uuid, text, text, text, text, text, integer, text, text, jsonb, text[], text, integer) to anon, authenticated;

-- ---------------------------------------------------------------------
-- C. Sitemap : pages carrières publiques et offres publiées
-- ---------------------------------------------------------------------
create or replace function public.get_sitemap()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'slug', c.slug,
           'updated_at', (select max(o.updated_at) from public.openings o where o.company_id = c.id and o.status = 'published'),
           'openings', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'updated_at', o.updated_at)
                                                  order by o.updated_at desc), '[]'::jsonb)
                          from public.openings o where o.company_id = c.id and o.status = 'published')
         )), '[]'::jsonb)
    from public.companies c
   where c.status = 'active'
     and exists (select 1 from public.openings o where o.company_id = c.id and o.status = 'published')
$$;
revoke all on function public.get_sitemap() from public;
grant execute on function public.get_sitemap() to anon, authenticated;
