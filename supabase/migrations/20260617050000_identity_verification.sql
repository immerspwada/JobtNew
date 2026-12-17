-- Applicant identity verification: selfie + ID card photo, reviewed by an admin.
-- Images live in a PRIVATE storage bucket and are only ever read/written by the server (service role),
-- which hands out short-lived signed URLs to admins (selfie + ID) and to employers (selfie only, and only
-- once the applicant is approved). The ID card image is deleted by the server right after review.

alter table public.profiles
  add column if not exists verification_status text not null default 'none'
    check (verification_status in ('none', 'pending', 'approved', 'rejected')),
  add column if not exists verification_note text not null default '' check (char_length(verification_note) <= 500),
  add column if not exists verification_submitted_at timestamptz,
  add column if not exists verified_at timestamptz,
  add column if not exists verified_by uuid references auth.users(id) on delete set null,
  add column if not exists selfie_path text,
  add column if not exists id_card_path text;

create index if not exists profiles_verification_idx on public.profiles (verification_status)
  where verification_status = 'pending';
create index if not exists profiles_verified_by_idx on public.profiles (verified_by);

-- Private bucket: no storage policies on purpose (anon/authenticated get nothing; service role bypasses RLS).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('identity', 'identity', false, 2097152, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = 2097152, allowed_mime_types = array['image/jpeg'];

-- Has the calling user submitted (pending) or passed (approved) verification?
create or replace function public.verification_submitted()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.verification_status in ('pending', 'approved')
  );
$$;
revoke execute on function public.verification_submitted() from public, anon;
grant execute on function public.verification_submitted() to authenticated;

-- Applying now also requires a submitted verification.
drop policy if exists "Users can create applications" on public.applications;
create policy "Users can create applications"
  on public.applications for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) = false
    and length(btrim(coalesce(applicant_name, ''))) > 0
    and regexp_replace(coalesce(applicant_phone, ''), '[^0-9]', '', 'g') ~ '^[0-9]{9,10}$'
    and public.verification_submitted()
    and exists (
      select 1 from public.jobs j
      where j.id = job_id
        and j.status = 'published'
        and (j.expires_at is null or j.expires_at > now())
    )
  );
