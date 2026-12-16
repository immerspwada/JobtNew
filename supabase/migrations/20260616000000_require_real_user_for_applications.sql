-- Applications must come from signed-in (non-anonymous) users so employers can identify applicants.
drop policy if exists "Users can create applications" on public.applications;

create policy "Users can create applications"
on public.applications for insert
to authenticated
with check (
  (select auth.uid()) = user_id
  and coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) = false
);
