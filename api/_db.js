/**
 * Shared Supabase client for Vercel API routes.
 * Falls back to local seed data if Supabase env vars are missing.
 */
import { createClient } from "@supabase/supabase-js";
import { jobsSeed } from "../src/data/jobs.js";

export const LOCAL_USER = {
  id: "local-user",
  email: "pimchanok.s@email.com",
  fullName: "พิมพ์ชนก ศรีสุข",
  phone: "089-245-6890",
  resumeName: "Resume_Pimchanok_2026.pdf",
};

export function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

export { jobsSeed };

export function sendJson(res, status, payload) {
  res.status(status).json(payload);
}

/** Format Thai date from ISO string */
export function thaiDate(isoString) {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(
    new Date(isoString)
  );
}
