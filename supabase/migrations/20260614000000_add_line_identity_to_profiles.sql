-- Add LINE identity fields to profiles table
-- Applied via Supabase MCP on 2026-06-14

alter table public.profiles
  add column if not exists line_id text unique,
  add column if not exists line_display_name text,
  add column if not exists line_picture_url text;

-- Fast lookup by line_id on login
create index if not exists profiles_line_id_idx
  on public.profiles (line_id)
  where line_id is not null;
