alter table public.applications add column if not exists employer_notified_at timestamptz;
-- Applications that already exist must not trigger a digest.
update public.applications set employer_notified_at = now() where employer_notified_at is null;
create index if not exists applications_unnotified_idx on public.applications (created_at) where employer_notified_at is null;
