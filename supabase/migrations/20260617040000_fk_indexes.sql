create index if not exists jobs_employer_idx on public.jobs (employer_id);
create index if not exists employers_reviewed_by_idx on public.employers (reviewed_by);
create index if not exists app_config_updated_by_idx on public.app_config (updated_by);
