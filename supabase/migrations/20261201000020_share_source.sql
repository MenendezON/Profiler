-- Partage des offres sur les réseaux sociaux : attribution de la source des candidatures.
-- Les liens partagés portent ?utm_source=<réseau> ; la page de candidature le transmet en p_source
-- et la candidature est rattachée au bon canal (LinkedIn, Facebook, WhatsApp…) au lieu de « Career page ».

create or replace function private.share_source_label(p text)
returns text language sql immutable set search_path = '' as $$
  select case lower(trim(coalesce(p, '')))
    when 'linkedin' then 'LinkedIn'
    when 'facebook' then 'Facebook'
    when 'whatsapp' then 'WhatsApp'
    when 'x' then 'X (Twitter)'
    when 'twitter' then 'X (Twitter)'
    when 'telegram' then 'Telegram'
    when 'email' then 'E-mail'
    else null
  end
$$;

drop function if exists public.submit_application(uuid, text, text, text, text, text, integer, text, text, jsonb, text[], text, integer);

create function public.submit_application(
  p_opening_id uuid, p_first_name text, p_last_name text, p_email text, p_phone text, p_city text,
  p_experience integer, p_resume_path text, p_cover_letter_path text default null,
  p_answers jsonb default '{}'::jsonb, p_skills text[] default '{}'::text[],
  p_website text default null,    -- pot de miel : champ invisible, toujours vide pour un humain
  p_elapsed_ms integer default null, -- temps passé sur le formulaire
  p_source text default null      -- utm_source du lien partagé (linkedin, facebook, whatsapp, x, telegram, email)
)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_ip text := nullif(trim(split_part(coalesce(
                 current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1)), '');
  v_source text := private.share_source_label(p_source);
begin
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

  -- Canal d'origine : uniquement la candidature qui vient d'être créée par ce formulaire.
  if v_source is not null then
    update public.opening_applicants oa
       set source = v_source
      from public.applicants a
     where a.id = oa.applicant_id
       and lower(a.email) = v_email
       and oa.opening_id = p_opening_id
       and oa.source = 'Career page'
       and oa.created_at > now() - interval '5 minutes';
  end if;

  insert into private.submission_log (ip, email) values (v_ip, v_email);
  delete from private.submission_log where created_at < now() - interval '1 day';
  return true;
end $$;

revoke all on function public.submit_application(uuid, text, text, text, text, text, integer, text, text, jsonb, text[], text, integer, text) from public;
grant execute on function public.submit_application(uuid, text, text, text, text, text, integer, text, text, jsonb, text[], text, integer, text) to anon, authenticated;
