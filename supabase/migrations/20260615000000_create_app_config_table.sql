-- Create app_config table for runtime configuration
-- Applied via Supabase MCP on 2026-06-15

-- Add is_admin flag to profiles (needed for RLS policies below)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_admin BOOLEAN NOT NULL DEFAULT FALSE;

-- Key-value config store
CREATE TABLE IF NOT EXISTS public.app_config (
  key TEXT PRIMARY KEY CHECK (char_length(key) <= 100),
  value TEXT NOT NULL DEFAULT '' CHECK (char_length(value) <= 1000),
  is_secret BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by UUID REFERENCES auth.users(id)
);

-- Auto-update timestamp and acting user on every write
CREATE OR REPLACE FUNCTION public.update_app_config_timestamp()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  NEW.updated_by = auth.uid();
  RETURN NEW;
END;
$$;

CREATE TRIGGER app_config_updated
  BEFORE INSERT OR UPDATE ON public.app_config
  FOR EACH ROW EXECUTE FUNCTION public.update_app_config_timestamp();

-- Enable RLS
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;

-- Admin-only SELECT policy
CREATE POLICY "Admin can read config"
  ON public.app_config FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_admin = TRUE
    )
  );

-- Admin-only INSERT policy
CREATE POLICY "Admin can insert config"
  ON public.app_config FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_admin = TRUE
    )
  );

-- Admin-only UPDATE policy
CREATE POLICY "Admin can update config"
  ON public.app_config FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_admin = TRUE
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid() AND is_admin = TRUE
    )
  );

-- Service role can read all config (for serverless functions using service_role key)
CREATE POLICY "Service role can read all config"
  ON public.app_config FOR SELECT
  TO service_role
  USING (TRUE);

-- Revoke direct RPC execution of the trigger function (security hardening)
REVOKE EXECUTE ON FUNCTION public.update_app_config_timestamp() FROM anon, authenticated;
