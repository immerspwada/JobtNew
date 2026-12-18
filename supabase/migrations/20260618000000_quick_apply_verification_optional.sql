-- Quick apply: identity verification is optional (it earns a "verified" badge employers see first),
-- so it no longer gates applying. Every other rule stays: real (non-anonymous) user, name + phone,
-- and the job must be published and not expired.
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
    )
  );
