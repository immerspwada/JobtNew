-- The "applicants can read jobs they applied to" policy queried applications, whose insert policy
-- queries jobs -> infinite recursion. Break the cycle with a SECURITY DEFINER helper that reads
-- applications without re-entering RLS. It only answers about the calling user (auth.uid()).
create or replace function public.has_applied_to_job(p_job_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.applications a
    where a.job_id = p_job_id and a.user_id = (select auth.uid())
  );
$$;
revoke execute on function public.has_applied_to_job(text) from public, anon;
grant execute on function public.has_applied_to_job(text) to authenticated;

drop policy if exists "Applicants can read jobs they applied to" on public.jobs;
create policy "Applicants can read jobs they applied to"
  on public.jobs for select to authenticated
  using (public.has_applied_to_job(id));
