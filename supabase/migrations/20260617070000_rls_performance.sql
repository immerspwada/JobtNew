-- RLS performance (Supabase linter 0003 / 0006). Behaviour is unchanged:
--  * app_config policies evaluate auth.uid() once per query instead of once per row.
--  * jobs: three permissive SELECT policies for "authenticated" become one (same OR logic),
--    and the public policy is limited to "anon", so each query evaluates a single policy per role.

drop policy if exists "Admin can read config" on public.app_config;
drop policy if exists "Admin can insert config" on public.app_config;
drop policy if exists "Admin can update config" on public.app_config;

create policy "Admin can read config" on public.app_config for select to authenticated
  using (exists (select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.is_admin = true));
create policy "Admin can insert config" on public.app_config for insert to authenticated
  with check (exists (select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.is_admin = true));
create policy "Admin can update config" on public.app_config for update to authenticated
  using (exists (select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.is_admin = true))
  with check (exists (select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.is_admin = true));

drop policy if exists "Published jobs are publicly readable" on public.jobs;
drop policy if exists "Owners can read their jobs" on public.jobs;
drop policy if exists "Applicants can read jobs they applied to" on public.jobs;

create policy "Published jobs are publicly readable" on public.jobs for select to anon
  using (status = 'published' and (expires_at is null or expires_at > now()));
create policy "Signed-in users can read visible jobs" on public.jobs for select to authenticated
  using (
    (status = 'published' and (expires_at is null or expires_at > now()))
    or owner_id = (select auth.uid())
    or public.has_applied_to_job(id)
  );
