/**
 * Shared Supabase client for Vercel API routes.
 * Falls back to local seed data if Supabase env vars are missing.
 */
const { createClient } = require("@supabase/supabase-js");
const { jobsSeed } = require("../src/data/jobs.cjs");

const LOCAL_USER = {
  id: "local-user",
  email: "pimchanok.s@email.com",
  fullName: "พิมพ์ชนก ศรีสุข",
  phone: "089-245-6890",
  resumeName: "Resume_Pimchanok_2026.pdf",
};

function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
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
