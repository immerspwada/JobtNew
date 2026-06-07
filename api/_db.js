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

// Singleton client — created once per cold start, not per request
let _supabaseClient = null;

function getSupabase() {
  const url = (process.env.SUPABASE_URL || "").trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "").trim();
  if (!url || !key) return null;
  if (!_supabaseClient) {
    _supabaseClient = createClient(url, key);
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

module.exports = { LOCAL_USER, getSupabase, jobsSeed, sendJson, thaiDate };
