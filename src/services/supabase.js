import { config, isSupabaseEnabled } from "../config.js";

let client = null;

// Singleton promise: prevents race-condition where multiple callers
// all fire signInAnonymously before the first one resolves.
let _signingIn = null;

/**
 * Returns the initialised Supabase client, or null when Supabase is not configured.
 * Safe to call before auth is complete — the client itself doesn't require a session.
 */
export function getSupabaseClient() {
  if (!isSupabaseEnabled()) return null;
  if (!window.supabase?.createClient) {
    throw new Error("Supabase JS library ไม่พร้อมใช้งาน");
  }
  if (!client) {
    client = window.supabase.createClient(
      config.supabaseUrl,
      config.supabasePublishableKey,
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false, // we don't use magic links
          storageKey: "jobthai-auth",
        },
      }
    );
  }
  return client;
}

/**
 * Returns the current authenticated user, signing in anonymously if needed.
 * Multiple concurrent calls are safely deduplicated.
 * @returns {Promise<import("@supabase/supabase-js").User>}
 */
export async function requireSupabaseUser() {
  const supabase = getSupabaseClient();

  // 1. Already have a valid session?
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (session?.user) return session.user;

  // 2. Deduplicate concurrent anonymous sign-ins
  if (_signingIn) return _signingIn;

  _signingIn = supabase.auth
    .signInAnonymously({ options: { data: { source: "jobthai-go" } } })
    .then(({ data, error }) => {
      if (error) throw error;
      if (!data?.user) throw new Error("Anonymous sign-in ไม่ได้รับ user");
      return data.user;
    })
    .finally(() => {
      _signingIn = null;
    });

  return _signingIn;
}
