-- Usage events for KPIs (visit → job_view → apply_start → apply_submit).
-- No personal data: a random per-browser id, the event name, an optional job id, small props.
create table if not exists public.events (
  id bigint generated always as identity primary key,
  name text not null check (name ~ '^[a-z_]{2,40}$'),
  visitor text check (visitor is null or char_length(visitor) <= 40),
  job_id text check (job_id is null or char_length(job_id) <= 80),
  props jsonb not null default '{}'::jsonb check (pg_column_size(props) <= 1000),
  dev boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists events_name_created_idx on public.events (name, created_at desc);
create index if not exists events_job_idx on public.events (job_id) where job_id is not null;

alter table public.events enable row level security;
revoke all on public.events from anon, authenticated;
grant insert (name, visitor, job_id, props, dev) on public.events to anon, authenticated;
create policy "Anyone can record a usage event" on public.events
  for insert to anon, authenticated with check (true);
