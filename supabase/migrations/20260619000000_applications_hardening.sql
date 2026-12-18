-- Applications: applicants may only send the fields of their application.
-- Before this, a signed-in user could insert their own status (e.g. "accepted"), a fake created_at,
-- or employer_notified_at (so the employer never got the new-applicant LINE alert); any length was accepted.

revoke insert, update, delete on public.applications from anon, authenticated;
grant insert (user_id, job_id, expected_salary, start_date_option, cover_letter, applicant_name, applicant_phone, applicant_email)
  on public.applications to authenticated;

alter table public.applications
  add constraint applications_cover_len check (char_length(cover_letter) <= 1000),
  add constraint applications_name_len check (applicant_name is null or char_length(applicant_name) <= 120),
  add constraint applications_phone_len check (applicant_phone is null or char_length(applicant_phone) <= 30),
  add constraint applications_email_len check (applicant_email is null or char_length(applicant_email) <= 200),
  add constraint applications_salary_len check (char_length(expected_salary) <= 100),
  add constraint applications_start_len check (char_length(start_date_option) <= 60);

-- No applying to your own job posting.
drop policy if exists "Users can create applications" on public.applications;
create policy "Users can create applications" on public.applications
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) = false
    and length(btrim(coalesce(applicant_name, ''))) > 0
    and regexp_replace(coalesce(applicant_phone, ''), '[^0-9]', '', 'g') ~ '^[0-9]{9,10}$'
    and exists (
      select 1 from public.jobs j
      where j.id = applications.job_id
        and j.status = 'published'
        and (j.expires_at is null or j.expires_at > now())
        and j.owner_id is distinct from (select auth.uid())
    )
  );
