-- Phase 1 of the employer/seeker marketplace:
--   * profiles.role            seeker | employer
--   * employers                company profile, approved by an admin before posting
--   * jobs lifecycle           draft -> pending -> published -> closed (+ owner, expiry)
--   * RLS                      only published, unexpired jobs are public; applicants keep
--                              read access to jobs they applied to; applying requires an open job
-- All writes to employers/jobs go through the server API (service role); clients only read.

-- 1. Role on profiles (clients cannot UPDATE profiles; the server sets this)
alter table public.profiles
  add column if not exists role text not null default 'seeker'
  check (role in ('seeker', 'employer'));

-- 2. updated_at helper (not callable through the API)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- 3. Employers
create table if not exists public.employers (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null unique references auth.users(id) on delete cascade,
  company_name text not null check (char_length(btrim(company_name)) between 2 and 120),
  contact_name text not null default '' check (char_length(contact_name) <= 120),
  phone        text not null check (regexp_replace(phone, '[^0-9]', '', 'g') ~ '^[0-9]{9,10}$'),
  province     text not null check (province in ('นราธิวาส', 'ยะลา', 'ปัตตานี')),
  description  text not null default '' check (char_length(description) <= 1000),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'suspended')),
  review_note  text not null default '' check (char_length(review_note) <= 500),
  reviewed_by  uuid references auth.users(id) on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

alter table public.employers enable row level security;
revoke all on public.employers from anon, authenticated;
grant select on public.employers to authenticated;

create policy "Owners can read their employer profile"
  on public.employers for select to authenticated
  using ((select auth.uid()) = owner_id);

create trigger employers_set_updated_at
  before update on public.employers
  for each row execute function public.set_updated_at();

create index if not exists employers_status_idx on public.employers (status);

-- 4. Job lifecycle
alter table public.jobs
  add column if not exists owner_id     uuid references auth.users(id) on delete set null,
  add column if not exists employer_id  uuid references public.employers(id) on delete set null,
  add column if not exists status       text not null default 'published'
    check (status in ('draft', 'pending', 'published', 'closed')),
  add column if not exists review_note  text not null default '' check (char_length(review_note) <= 500),
  add column if not exists published_at timestamptz,
  add column if not exists expires_at   timestamptz,
  add column if not exists updated_at   timestamptz not null default now();

-- Existing (admin-created) jobs stay published, owned by the platform (owner_id null).
update public.jobs set published_at = coalesce(published_at, created_at) where status = 'published';

-- Default stays 'published' so admin-created jobs (and older API versions) keep working.
-- Employer-created jobs are written by the server API, which always sets the status explicitly.

create trigger jobs_set_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

create index if not exists jobs_status_created_idx on public.jobs (status, created_at);
create index if not exists jobs_owner_idx on public.jobs (owner_id);
create index if not exists applications_job_idx on public.applications (job_id);
create index if not exists saved_jobs_job_idx on public.saved_jobs (job_id);

-- Clients never write jobs.
revoke insert, update, delete on public.jobs from anon, authenticated;

-- 5. Who can read jobs
drop policy if exists "Jobs are publicly readable" on public.jobs;

create policy "Published jobs are publicly readable"
  on public.jobs for select to anon, authenticated
  using (status = 'published' and (expires_at is null or expires_at > now()));

create policy "Applicants can read jobs they applied to"
  on public.jobs for select to authenticated
  using (exists (
    select 1 from public.applications a
    where a.job_id = jobs.id and a.user_id = (select auth.uid())
  ));

create policy "Owners can read their jobs"
  on public.jobs for select to authenticated
  using (owner_id = (select auth.uid()));

-- 6. Applying requires an open job (plus the existing real-user + contact rules)
drop policy if exists "Users can create applications" on public.applications;

create policy "Users can create applications"
  on public.applications for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) = false
    and length(btrim(coalesce(applicant_name, ''))) > 0
    and regexp_replace(coalesce(applicant_phone, ''), '[^0-9]', '', 'g') ~ '^[0-9]{9,10}$'
    and exists (
      select 1 from public.jobs j
      where j.id = job_id
        and j.status = 'published'
        and (j.expires_at is null or j.expires_at > now())
    )
  );
