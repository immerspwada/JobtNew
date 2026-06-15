import { config, isSupabaseEnabled } from "../config.js";

let client = null;

// Singleton promise: prevents race-condition where multiple callers
// all fire signInAnonymously before the first one resolves.
let _signingIn = null;

// Expose a reset hook so bootstrap retry can force a fresh client
if (typeof window !== "undefined") {
  window.__supabaseClientReset = () => { client = null; _signingIn = null; };
}

/**
 * Returns the initialised Supabase client, or null when Supabase is not configured.
 * Safe to call before auth is complete — the client itself doesn't require a session.
 */
export function getSupabaseClient() {
  if (!isSupabaseEnabled()) return null;
  if (!window.supabase?.createClient) {
    throw new Error("Supabase JS library ไม่พร้อมใช้งาน");
  }
  // Always re-check credentials — config uses getters, so values may
  // have changed since last call (runtime-config.js loaded after module parse)
  const url = config.supabaseUrl;
  const key = config.supabasePublishableKey;
  if (!client || client.__url !== url) {
    client = window.supabase.createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: "jobthai-auth",
      },
    });
    client.__url = url;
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

/**
 * ตั้งค่า Supabase session จาก LINE token exchange
 * เรียกหลังจาก /api/line-auth ส่ง access_token + refresh_token กลับมา
 *
 * @param {string} accessToken
 * @param {string} refreshToken
 * @returns {Promise<import("@supabase/supabase-js").User>}
 */
export async function setLineSession(accessToken, refreshToken) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase ไม่ได้เปิดใช้งาน");

  const { data, error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });

  if (error) throw error;
  if (!data?.user) throw new Error("ตั้งค่า session ไม่สำเร็จ");

  return data.user;
}

/**
 * ดึง LINE profile ที่ผูกกับ user ปัจจุบันจาก Supabase profiles table
 * @returns {Promise<{line_id, line_display_name, line_picture_url, full_name}|null>}
 */
export async function getLineLinkedProfile() {
  const supabase = getSupabaseClient();
  if (!supabase) return null;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("line_id, line_display_name, line_picture_url, full_name, email")
    .eq("id", session.user.id)
    .maybeSingle();

  return data;
}
