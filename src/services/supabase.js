import { config, isSupabaseEnabled } from "../config.js";

let client;

export function getSupabaseClient() {
  if (!isSupabaseEnabled()) return null;
  if (!window.supabase?.createClient) {
    throw new Error("Supabase client library is unavailable");
  }
  if (!client) {
    client = window.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
  }
  return client;
}

export async function requireSupabaseUser() {
  const supabase = getSupabaseClient();
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (sessionData.session?.user) return sessionData.session.user;

  const { data, error } = await supabase.auth.signInAnonymously({
    options: { data: { full_name: "ผู้ใช้ JobThai Go" } }
  });
  if (error) throw error;
  return data.user;
}

