-- Signed-in (incl. anonymous) users could PATCH their own profile row, including is_admin.
-- The app only writes profiles server-side (service role), so clients get no UPDATE at all.
revoke update on public.profiles from public, anon, authenticated;
drop policy if exists "Users can update their own profile" on public.profiles;
