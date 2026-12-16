/**
 * supabase.js — Supabase client singleton
 *
 * Imports from the npm package (@supabase/supabase-js) bundled in node_modules,
 * NOT from the CDN script tag. This eliminates all CDN-timing race conditions.
 *
 * loadConfig() must be called before getSupabaseClient().
 */

import { createClient } from "@supabase/supabase-js";
import { config, isSupabaseEnabled } from "../config.js";
import { logInfo, logWarn, logError } from "../utils/logger.js";

let client = null;
let _signingIn = null;

/**
 * Returns the initialised Supabase client, or null when Supabase is not configured.
 * Safe to call after loadConfig() has resolved.
 */
export function getSupabaseClient() {
  if (!isSupabaseEnabled()) {
    console.warn("[supabase] isSupabaseEnabled=false — url:", _cfg_debug());
    return null;
  }
  const url = config.supabaseUrl;
  const key = config.supabasePublishableKey;
  if (!client || client.__url !== url) {
    console.log("[supabase] creating client for", url.slice(0, 40));
    client = createClient(url, key, {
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

function _cfg_debug() {
  return config.supabaseUrl ? config.supabaseUrl.slice(0, 30) + "..." : "(empty)";
}

/** Reset singleton — used by retry button */
export function resetSupabaseClient() {
  client = null;
  _signingIn = null;
}

/**
 * Returns the current authenticated user, signing in anonymously if needed.
 */
export async function requireSupabaseUser() {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase not configured");

  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (session?.user) return session.user;

  if (_signingIn) return _signingIn;

  _signingIn = supabase.auth
    .signInAnonymously({ options: { data: { source: "jobthai-go" } } })
    .then(({ data, error }) => {
      if (error) throw error;
      if (!data?.user) throw new Error("Anonymous sign-in returned no user");
      return data.user;
    })
    .finally(() => { _signingIn = null; });

  return _signingIn;
}

export async function setLineSession(accessToken, refreshToken) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase ไม่ได้เปิดใช้งาน");
  const { data, error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  if (error) throw error;
  if (!data?.user) throw new Error("ตั้งค่า session ไม่สำเร็จ");
  return data.user;
}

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
