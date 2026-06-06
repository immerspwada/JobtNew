create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  phone text,
  resume_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.jobs (
  id text primary key,
  title text not null,
  company text not null,
  logo text not null,
  salary text not null,
  salary_min integer not null check (salary_min >= 0),
  salary_max integer not null check (salary_max >= salary_min),
  location text not null,
  mode text not null,
  category text not null,
  tags text[] not null default '{}',
  description text not null,
  requirements text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.saved_jobs (
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id text not null references public.jobs(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, job_id)
);

create table if not exists public.applications (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id text not null references public.jobs(id) on delete cascade,
  expected_salary text not null,
  start_date_option text not null,
  cover_letter text not null default '',
  status text not null default 'กำลังพิจารณา',
  created_at timestamptz not null default now(),
  unique (user_id, job_id)
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.jobs enable row level security;
alter table public.saved_jobs enable row level security;
alter table public.applications enable row level security;

create policy "Jobs are publicly readable"
on public.jobs for select
to anon, authenticated
using (true);

create policy "Users can read their own profile"
on public.profiles for select
to authenticated
using ((select auth.uid()) = id);

create policy "Users can update their own profile"
on public.profiles for update
to authenticated
using ((select auth.uid()) = id)
with check ((select auth.uid()) = id);

create policy "Users can read their saved jobs"
on public.saved_jobs for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can save jobs"
on public.saved_jobs for insert
to authenticated
with check ((select auth.uid()) = user_id);

create policy "Users can remove their saved jobs"
on public.saved_jobs for delete
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can read their applications"
on public.applications for select
to authenticated
using ((select auth.uid()) = user_id);

create policy "Users can create applications"
on public.applications for insert
to authenticated
with check ((select auth.uid()) = user_id);

grant select on table public.jobs to anon, authenticated;
grant select, update on table public.profiles to authenticated;
grant select, insert, delete on table public.saved_jobs to authenticated;
grant select, insert on table public.applications to authenticated;
grant usage, select on sequence public.applications_id_seq to authenticated;

