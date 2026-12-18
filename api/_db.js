/**
 * Shared Supabase client for Vercel API routes.
 * Falls back to local seed data if Supabase env vars are missing.
 *
 * NOTE: API routes (/api/*) use LOCAL_USER for identity because there is
 * no JWT propagation from the browser. Real user data goes through the
 * frontend Supabase client directly (backend.js) — not these API routes.
 * These API routes are fallback only when Supabase is not configured.
 */
const { createClient } = require("@supabase/supabase-js");
const { jobsSeed } = require("../src/data/jobs.cjs");

const LOCAL_USER = {
  id: "local-user",
  email: "demo@jobthaigo.local",
  fullName: "ผู้ใช้ JobThai Go",
  phone: "",
  resumeName: "",
};

/**
 * fetch with a hard time limit. Without it a stalled Supabase/Storage call holds the function until Vercel
 * kills it (10 s on Hobby) and the user gets an opaque 504; with it we fail fast with a normal JSON error.
 */
const REQUEST_TIMEOUT_MS = 9000;
function timeoutFetch(input, init = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new Error("upstream_timeout")), REQUEST_TIMEOUT_MS);
  if (init.signal) init.signal.addEventListener("abort", () => ctl.abort(init.signal.reason), { once: true });
  return fetch(input, { ...init, signal: ctl.signal }).finally(() => clearTimeout(timer));
}

// Singleton client — created once per cold start, not per request
let _supabaseClient = null;

function getSupabase() {
  const url = (process.env.SUPABASE_URL || "").trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (!url || !key) return null;
  if (!_supabaseClient) {
    _supabaseClient = createClient(url, key, { global: { fetch: timeoutFetch } });
  }
  return _supabaseClient;
}

function sendJson(res, status, payload) {
  res.status(status).json(payload);
}

/** Format Thai date from ISO string */
function thaiDate(isoString) {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(
    new Date(isoString)
  );
}

/**
 * Query app_config table for a single key with a 3-second timeout.
 * Returns the value string or null on failure/missing.
 */
async function getConfigValue(key) {
  const supabase = getSupabase();
  if (!supabase) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);

  try {
    const { data, error } = await supabase
      .from("app_config")
      .select("value")
      .eq("key", key)
      .maybeSingle() // a key that was never saved is normal (theme_color): no 406 in the logs
      .abortSignal(controller.signal);

    if (error || !data) return null;
    return data.value || null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { LOCAL_USER, timeoutFetch, getSupabase, getConfigValue, jobsSeed, sendJson, thaiDate };
