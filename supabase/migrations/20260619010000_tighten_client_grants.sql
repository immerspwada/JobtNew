-- Defense in depth: the browser roles keep only the table rights the app actually uses.
-- RLS already blocked these, but TRUNCATE ignores RLS and must never be granted to anon/authenticated.
revoke truncate, trigger, references on all tables in schema public from anon, authenticated;

-- Written only by the server (service role): tickets, ticket messages, config.
revoke all on public.tickets, public.ticket_messages from anon, authenticated;
revoke insert, update, delete on public.app_config from anon, authenticated;
-- Profiles are changed only through the API.
revoke insert, update, delete on public.profiles from anon, authenticated;
-- Saved jobs: signed-in users read / add / remove their own (RLS), guests nothing.
revoke all on public.saved_jobs from anon;
revoke update on public.saved_jobs from authenticated;

-- Future tables don't get the broad default grants either.
alter default privileges in schema public revoke truncate, trigger, references on tables from anon, authenticated;
