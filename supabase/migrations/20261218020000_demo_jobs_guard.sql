-- Sample jobs (id 'demo-…') fill the board before real employers arrive.
-- 1) Nobody can apply to a sample job.
-- 2) They close themselves once 5 real jobs are open.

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
        and j.id not like 'demo-%'
        and j.status = 'published'
        and (j.expires_at is null or j.expires_at > now())
        and j.owner_id is distinct from (select auth.uid())
    )
  );

create or replace function public.close_demo_jobs_when_real()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.jobs
      where id not like 'demo-%' and status = 'published'
        and (expires_at is null or expires_at > now())) >= 5 then
    update public.jobs set status = 'closed'
    where id like 'demo-%' and status = 'published';
  end if;
  return null;
end;
$$;

revoke all on function public.close_demo_jobs_when_real() from public, anon, authenticated;

drop trigger if exists jobs_close_demo on public.jobs;
create trigger jobs_close_demo
  after insert or update of status on public.jobs
  for each row
  when (new.status = 'published' and new.id not like 'demo-%')
  execute function public.close_demo_jobs_when_real();
