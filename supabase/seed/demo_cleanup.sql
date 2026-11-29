-- Supprime les données de démonstration créées par demo_data.sql
-- (offres « [DÉMO] », candidats @demo.profiler.test, leurs candidatures,
-- entretiens et historique). Les données réelles ne sont pas touchées.
do $$
declare v_company uuid := (select id from public.companies where slug = 'fabrimetal-senegal');
begin
  perform set_config('profiler.skip_log', 'on', true);
  delete from public.activity_log where company_id = v_company and (
       applicant_id in (select id from public.applicants where company_id = v_company and email like '%@demo.profiler.test')
    or opening_id  in (select id from public.openings  where company_id = v_company and description like '[DÉMO]%'));
  delete from public.applicants where company_id = v_company and email like '%@demo.profiler.test';
  delete from public.openings  where company_id = v_company and description like '[DÉMO]%';
end $$;
