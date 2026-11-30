-- =====================================================================
-- Données de démonstration Profiler
--   10 offres d'emploi + 200 candidats répartis sur les offres et les étapes,
--   avec dates étalées sur ~4 mois, historique (activity_log) cohérent
--   et entretiens pour les candidats ayant atteint l'étape « Entretien ».
--
-- Marqueurs (pour le nettoyage, voir demo_cleanup.sql) :
--   - offres      : description qui commence par « [DÉMO] »
--   - candidats   : e-mail en @demo.profiler.test
--
-- Usage : remplacer le slug ci-dessous si besoin, puis exécuter en tant que
-- postgres (SQL editor Supabase ou psql). Relancer = remplacer les données démo.
-- =====================================================================
do $$
declare
  v_slug     constant text := 'fabrimetal-senegal';
  v_company  uuid;
  v_admin    uuid;
  v_location uuid;
  v_template uuid;
  v_depts    uuid[];

  -- offres : titre, type, expérience, statut, poids (part des candidats)
  o_titles text[] := array[
    'Technicien de maintenance industrielle', 'Soudeur qualifié (TIG / MIG)', 'Responsable QHSE',
    'Comptable fournisseurs', 'Chef d''équipe production', 'Magasinier cariste',
    'Commercial B2B — Matériaux métalliques', 'Ingénieur méthodes', 'Assistant(e) ressources humaines',
    'Technicien support informatique'];
  o_types  text[] := array['CDI','CDI','CDI','CDI','CDI','CDI','CDI','CDI','CDD','CDI'];
  o_exp    text[] := array['Intermédiaire','Débutant','Confirmé','Intermédiaire','Confirmé','Débutant','Intermédiaire','Confirmé','Débutant','Intermédiaire'];
  o_domain text[] := array['Maintenance','Production','QHSE','Finance et comptabilité','Production','Logistique et supply chain',
                           'Commercial et marketing','Ingénierie et méthodes','Ressources humaines','Technologies de l''information'];
  o_sub    text[] := array['Électromécanique','Soudure et chaudronnerie','Sécurité','Comptabilité','Encadrement de production','Magasin et stocks',
                           'Vente B2B','Méthodes','Administration du personnel et paie','Support informatique'];
  o_status public.opening_status[] := array['published','published','published','published','internal','published','published','published','internal','unpublished']::public.opening_status[];
  o_weight int[]  := array[28, 30, 14, 18, 10, 25, 20, 12, 13, 0];   -- somme = 170 (+15 vivier ≈ 185 tirés au sort)
  o_skills text[] := array[
    'Électromécanique,Automatisme,Hydraulique,Lecture de plans',
    'Soudure TIG,Soudure MIG,Lecture de plans,Métallerie',
    'ISO 9001,ISO 45001,Audit,Gestion des risques',
    'Sage,Rapprochement bancaire,TVA,Excel',
    'Encadrement,Lean,Planification,Sécurité',
    'CACES,Gestion de stock,Inventaire,SAP',
    'Prospection,Négociation,CRM,Appels d''offres',
    'AutoCAD,SolidWorks,Lean,Amélioration continue',
    'Paie,Droit du travail,Recrutement,Excel',
    'Microsoft 365,Réseau,Support utilisateurs,Active Directory'];

  first_m text[] := array['Mamadou','Ibrahima','Cheikh','Moussa','Abdoulaye','Ousmane','Modou','Serigne','Babacar','Pape','Aliou','Lamine','Souleymane','Amadou','Malick','El Hadji','Alioune','Omar','Mouhamed','Assane','Djibril','Khadim','Ismaïla','Boubacar'];
  first_f text[] := array['Aïssatou','Fatou','Awa','Mariama','Khady','Ndeye','Coumba','Astou','Bineta','Adama','Rokhaya','Sokhna','Dieynaba','Seynabou','Yacine','Ramatoulaye','Maïmouna','Fatoumata','Marième','Nafissatou','Oumou','Penda'];
  lasts   text[] := array['Diop','Ndiaye','Fall','Sow','Diallo','Gueye','Ba','Sy','Faye','Mbaye','Cissé','Seck','Kane','Sarr','Thiam','Niang','Camara','Diouf','Touré','Sall','Wade','Ndao','Lo','Mbengue','Diatta','Badji','Sène','Dieng','Konaté','Coly'];
  cities  text[] := array['Dakar','Dakar','Dakar','Pikine','Guédiawaye','Rufisque','Thiès','Thiès','Mbour','Saint-Louis','Kaolack','Ziguinchor','Touba','Diamniadio'];
  sources text[] := array['Career page','Career page','Career page','Career page','LinkedIn','LinkedIn','Referral','Referral','Email','Dashboard','Walk-in'];
  stages  public.applicant_stage[] := array['new','shortlisted','interviewed','offered','hired']::public.applicant_stage[];

  v_opening_ids uuid[] := '{}';
  v_opening_dates timestamptz[] := '{}';
  v_id uuid; v_app uuid; v_cand uuid;
  v_created timestamptz; v_t timestamptz; v_step interval;
  i int; k int; v_idx int; v_total int; v_r float; v_cum int;
  v_first text; v_last text; v_email text; v_city text; v_src text;
  v_final public.applicant_stage; v_reached int; v_rejected boolean; v_pool boolean;
  v_rating int; v_skills text[]; v_title text; v_name text; v_prev public.applicant_stage;
begin
  perform setseed(0.2026);
  perform set_config('profiler.skip_log', 'on', true);   -- on écrit l'historique nous-mêmes, avec les bonnes dates

  select id into v_company from public.companies where slug = v_slug;
  if v_company is null then raise exception 'Entreprise % introuvable', v_slug; end if;
  select id into v_admin from public.profiles where company_id = v_company and role = 'admin' and status = 'active' order by created_at limit 1;
  select id into v_location from public.locations where company_id = v_company order by created_at limit 1;
  select id into v_template from public.screening_templates where company_id = v_company order by created_at limit 1;
  select coalesce(array_agg(id order by created_at), '{}') into v_depts from public.departments where company_id = v_company;

  -- ---------- nettoyage d'une exécution précédente ----------
  delete from public.activity_log where company_id = v_company and (
       applicant_id in (select id from public.applicants where company_id = v_company and email like '%@demo.profiler.test')
    or opening_id  in (select id from public.openings  where company_id = v_company and description like '[DÉMO]%'));
  delete from public.applicants where company_id = v_company and email like '%@demo.profiler.test';
  delete from public.openings  where company_id = v_company and description like '[DÉMO]%';

  -- ---------- 10 offres ----------
  for i in 1..10 loop
    v_created := now() - make_interval(days => 40 + (random() * 80)::int, hours => (random() * 10)::int);
    insert into public.openings (company_id, title, description, location_id, department_id, template_id,
                                 remote, experience, type, domain, subdomain, status, created_by, created_at, updated_at)
    values (v_company, o_titles[i],
            format(E'[DÉMO] Offre fictive générée pour la démonstration.\n\nNous recherchons un(e) %s pour renforcer nos équipes à Dakar. Compétences attendues : %s.',
                   lower(o_titles[i]), replace(o_skills[i], ',', ', ')),
            v_location,
            case when cardinality(v_depts) > 0 then v_depts[1 + (i % cardinality(v_depts))] end,
            case when i in (1, 2, 6) then v_template end,
            i = 10, o_exp[i], o_types[i], o_domain[i], o_sub[i], o_status[i], v_admin, v_created, v_created)
    returning id into v_id;
    v_opening_ids := v_opening_ids || v_id;
    v_opening_dates := v_opening_dates || v_created;
    insert into public.activity_log (company_id, actor_id, entity_type, entity_id, action, summary, details, opening_id, created_at)
    select v_company, v_admin, 'opening', v_id, 'created', format('Offre créée : %s (%s)', o.title, o.code),
           jsonb_build_object('status', o.status), v_id, v_created
    from public.openings o where o.id = v_id;
  end loop;

  select sum(w) into v_total from unnest(o_weight) w;

  -- ---------- 200 candidats ----------
  for k in 1..200 loop
    if random() < 0.5 then v_first := first_m[1 + floor(random() * cardinality(first_m))::int];
    else v_first := first_f[1 + floor(random() * cardinality(first_f))::int]; end if;
    v_last  := lasts[1 + floor(random() * cardinality(lasts))::int];
    v_city  := cities[1 + floor(random() * cardinality(cities))::int];
    v_src   := sources[1 + floor(random() * cardinality(sources))::int];
    v_email := lower(translate(replace(v_first, ' ', '') || '.' || v_last,
                     'àâäéèêëïîôöùûüçÀÂÄÉÈÊËÏÎÔÖÙÛÜÇ', 'aaaeeeeiioouuucAAAEEEEIIOOUUUC')) || '.' || k || '@demo.profiler.test';
    v_name  := v_first || ' ' || v_last;

    -- 15 candidats dans le vivier, les autres tirés au sort selon le poids des offres
    v_pool := k > 185;
    if v_pool then
      v_idx := null;
      v_created := now() - make_interval(days => (random() * 110)::int, hours => (random() * 23)::int);
    else
      v_r := random() * v_total; v_cum := 0; v_idx := 1;
      for i in 1..10 loop
        v_cum := v_cum + o_weight[i];
        if v_r < v_cum then v_idx := i; exit; end if;
      end loop;
      -- date de candidature entre la création de l'offre et aujourd'hui
      v_created := v_opening_dates[v_idx] + (now() - v_opening_dates[v_idx]) * (0.03 + random() * 0.95);
    end if;

    v_cum := coalesce(v_idx, 1 + floor(random() * 10)::int);   -- offre de référence (domaine, compétences)
    v_skills := (select array_agg(s) from (select s from unnest(string_to_array(o_skills[v_cum], ',')) s
                                            order by random() limit 2 + floor(random() * 3)::int) x);

    insert into public.applicants (company_id, first_name, last_name, email, phone, city, experience, skills,
                                   source, talent_pool, domain, subdomain, created_at, updated_at)
    values (v_company, v_first, v_last, v_email,
            format('+221 7%s %s %s %s', (array['0','6','7','8'])[1 + floor(random() * 4)::int],
                   lpad((floor(random() * 1000))::text, 3, '0'), lpad((floor(random() * 100))::text, 2, '0'), lpad((floor(random() * 100))::text, 2, '0')),
            v_city, floor(random() * 15)::int, v_skills, v_src, v_pool, o_domain[v_cum], o_sub[v_cum], v_created, v_created)
    returning id into v_cand;

    if v_pool then
      insert into public.opening_applicants (opening_id, applicant_id, stage, rating, source, created_at, updated_at)
      values (null, v_cand, 'talentpool', 2 + floor(random() * 4)::int, v_src, v_created, v_created)
      returning id into v_app;
      insert into public.activity_log (company_id, actor_id, entity_type, entity_id, action, summary, details, applicant_id, created_at)
      values (v_company, v_admin, 'application', v_app, 'applied', format('%s ajouté(e) au vivier', v_name),
              jsonb_build_object('source', v_src, 'stage', 'talentpool'), v_cand, v_created);
      continue;
    end if;

    -- étape atteinte : plus le dossier est ancien, plus il a pu avancer
    v_r := random() * least(1.0, extract(epoch from now() - v_created) / (86400 * 30.0));
    v_reached := case when v_r < 0.30 then 1 when v_r < 0.55 then 2 when v_r < 0.80 then 3 when v_r < 0.92 then 4 else 5 end;
    v_rejected := v_reached < 5 and random() < case v_reached when 1 then 0.30 when 2 then 0.40 when 3 then 0.45 else 0.35 end;
    v_final := case when v_rejected then 'rejected' else stages[v_reached] end;
    v_rating := case when v_reached = 1 and not v_rejected then 0
                     else least(5, greatest(1, v_reached + floor(random() * 3)::int - (case when v_rejected then 2 else 0 end))) end;
    select title into v_title from public.openings where id = v_opening_ids[v_idx];

    insert into public.opening_applicants (opening_id, applicant_id, stage, rating, source, created_at, updated_at)
    values (v_opening_ids[v_idx], v_cand, v_final, v_rating, v_src, v_created, v_created)
    returning id into v_app;

    insert into public.activity_log (company_id, actor_id, entity_type, entity_id, action, summary, details, applicant_id, opening_id, created_at)
    values (v_company, case when v_src = 'Career page' then null else v_admin end, 'application', v_app, 'applied',
            format('%s a postulé à %s', v_name, v_title), jsonb_build_object('source', v_src, 'stage', 'new'),
            v_cand, v_opening_ids[v_idx], v_created);

    -- historique des étapes, à dates croissantes (jamais dans le futur)
    v_t := v_created; v_prev := 'new';
    for i in 2..(v_reached + case when v_rejected then 1 else 0 end) loop
      v_step := make_interval(days => 2 + floor(random() * 8)::int, hours => floor(random() * 8)::int);
      v_t := least(v_t + v_step, now() - interval '1 hour');
      declare v_to public.applicant_stage := case when i > v_reached then 'rejected' else stages[i] end;
      begin
        insert into public.activity_log (company_id, actor_id, entity_type, entity_id, action, summary, details, applicant_id, opening_id, created_at)
        values (v_company, v_admin, 'application', v_app, 'stage_changed',
                format('%s : %s → %s (%s)', v_name, private.stage_label(v_prev), private.stage_label(v_to), v_title),
                jsonb_build_object('from', v_prev, 'to', v_to), v_cand, v_opening_ids[v_idx], v_t);

        -- un entretien au passage à l'étape « Entretien »
        if v_to = 'interviewed' then
          insert into public.interviews (company_id, application_id, scheduled_at, duration_minutes, type, location_id,
                                         meeting_details, interviewer_id, status, decision, rating, feedback, feedback_at,
                                         created_by, created_at, updated_at)
          values (v_company, v_app, date_trunc('hour', v_t) - interval '2 days' + interval '10 hours',
                  (array[30, 45, 60])[1 + floor(random() * 3)::int],
                  (array['in_person','video','phone']::public.interview_type[])[1 + floor(random() * 3)::int],
                  v_location, 'Entretien de démonstration', v_admin, 'completed',
                  case when v_reached >= 4 then 'hire' when v_rejected then 'no_hire' else 'maybe' end::public.interview_decision,
                  greatest(1, v_rating), 'Compte rendu fictif (démo).', v_t,
                  v_admin, v_t - interval '3 days', v_t);
        end if;
        v_prev := v_to;
      end;
    end loop;

    -- candidats présélectionnés récents : un entretien à venir
    if v_final = 'shortlisted' and random() < 0.5 then
      insert into public.interviews (company_id, application_id, scheduled_at, duration_minutes, type, location_id,
                                     meeting_details, interviewer_id, status, created_by, created_at, updated_at)
      values (v_company, v_app,
              date_trunc('day', now()) + make_interval(days => 1 + floor(random() * 14)::int, hours => 9 + floor(random() * 8)::int),
              60, (array['in_person','video']::public.interview_type[])[1 + floor(random() * 2)::int],
              v_location, 'Entretien de démonstration', v_admin, 'scheduled', v_admin, now(), now());
    end if;

  end loop;

  perform set_config('profiler.skip_log', 'off', true);
end $$;

-- Critères de notation des offres démo (migration 20261129000015) : les 2 premières
-- compétences sont requises, les 2 suivantes souhaitées ; expérience selon le niveau.
update public.openings o set
  required_skills  = x.s[1:2],
  preferred_skills = x.s[3:4],
  min_experience   = case o.experience when 'Débutant' then 1 when 'Intermédiaire' then 3 else 6 end,
  preferred_cities = array['Dakar', 'Pikine', 'Guédiawaye', 'Rufisque', 'Diamniadio']
from (select id, string_to_array(split_part(split_part(description, 'Compétences attendues : ', 2), '.', 1), ', ') as s
      from public.openings where description like '[DÉMO]%') x
where x.id = o.id;

-- Récapitulatif
select o.code, o.title, o.status,
       count(oa.id) as candidats,
       count(*) filter (where oa.stage = 'new')         as nouveaux,
       count(*) filter (where oa.stage = 'shortlisted') as preselectionnes,
       count(*) filter (where oa.stage = 'interviewed') as entretien,
       count(*) filter (where oa.stage = 'offered')     as offre,
       count(*) filter (where oa.stage = 'hired')       as embauches,
       count(*) filter (where oa.stage = 'rejected')    as refuses,
       round(avg(oa.score))                             as note_moyenne
from public.openings o
left join public.opening_applicants oa on oa.opening_id = o.id
where o.description like '[DÉMO]%'
group by o.id order by o.code;
