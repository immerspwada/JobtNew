-- Allow public read access to jobs table
-- This enables anonymous users to browse jobs without signing in

CREATE POLICY IF NOT EXISTS "Allow public read on jobs"
  ON public.jobs
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);
