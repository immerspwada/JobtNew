-- Snapshot applicant contact details on each application so employers can reach them,
-- and require a name and a valid Thai phone number on insert.
alter table public.applications
  add column if not exists applicant_name text,
  add column if not exists applicant_phone text,
  add column if not exists applicant_email text;

drop policy if exists "Users can create applications" on public.applications;

create policy "Users can create applications"
on public.applications for insert
to authenticated
with check (
  (select auth.uid()) = user_id
  and coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) = false
  and length(trim(coalesce(applicant_name, ''))) > 0
  and regexp_replace(coalesce(applicant_phone, ''), '[^0-9]', '', 'g') ~ '^[0-9]{9,10}$'
);
