/**
 * backend.js — Data access layer
 *
 * Priority order:
 *  1. Supabase (when SUPABASE_URL + SUPABASE_PUBLISHABLE_KEY are set in runtime-config)
 *  2. Vercel API routes (/api/*) — for local dev with server.js or Vercel preview
 *  3. In-browser localStorage fallback — fully offline
 */

import { isSupabaseEnabled, config, loadConfig } from "../config.js";
import { fetchTimeout } from "../lib/http.js";
import { jobsSeed } from "../data/jobs.js";
import { loadLocalState, persistLocalState } from "../lib/safe-storage.js";
import { getSupabaseClient, requireSupabaseUser } from "./supabase.js";

// Local state — saved/applications stored in browser only when Supabase user has no session
const localState = loadLocalState();

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getToday() {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(new Date());
}

async function api(path, options) {
  const response = await fetchTimeout(`/api${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "API request failed");
  return payload;
}

/** Try databaseRequest first; on any error fall back to localFallback */
async function withLocalFallback(databaseRequest, localFallback) {
  try {
    return await databaseRequest();
  } catch (error) {
    console.warn("[backend] DB unavailable – using browser storage.", error.message);
    return localFallback();
  }
}

function throwIfError(error) {
  if (error) throw error;
}

function hasServerApiFallback() {
  return !isSupabaseEnabled();
}

function mapSupabaseApplication(item) {
  return {
    id: item.id,
    jobId: item.job_id,
    expectedSalary: item.expected_salary,
    startDateOption: item.start_date_option,
    coverLetter: item.cover_letter,
    status: item.status,
    // The job itself (RLS lets an applicant read jobs they applied to, even after they close),
    // so the application stays visible once the posting is closed or expired.
    job: item.job || null,
    date: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(
      new Date(item.created_at)
    ),
  };
}

// ─── Auth ──────────────────────────────────────────────────────────────────────

export const authService = {
  async getSession() {
    if (isSupabaseEnabled()) {
      try {
        const user = await requireSupabaseUser();
        return { user, provider: "supabase" };
      } catch (err) {
        // Anonymous sign-in may be disabled — fall through to local mode
        console.warn("[auth] Supabase auth unavailable, using local mode:", err.message);
        return { user: { id: "local-user", email: "demo@jobthaigo.local" }, provider: "local" };
      }
    }
    return withLocalFallback(
      () => api("/session"),
      () => ({ user: { id: "local-user", email: "demo@jobthaigo.local" }, provider: "local" })
    );
  },

  async signOut() {
    if (!isSupabaseEnabled()) return true;
    const { error } = await getSupabaseClient().auth.signOut();
    throwIfError(error);
    return true;
  },
};

// ─── Jobs ──────────────────────────────────────────────────────────────────────

export const jobService = {
  async listJobs() {
    // Fast path: the CDN-cached public endpoint (no config / session needed, includes shop logos + photos).
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 8000);
      const res = await fetch("/api/jobs", { signal: ctl.signal }).finally(() => clearTimeout(timer));
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) return data;
      }
    } catch { /* fall through to the direct database query */ }
    await loadConfig();
    if (isSupabaseEnabled()) {
      console.log("[jobService] fetching from Supabase:", config.supabaseUrl?.slice(0, 40));
      const supabase = getSupabaseClient();
      if (!supabase) {
        // Config loaded but client failed — report clearly
        const msg = "Supabase client ไม่สามารถสร้างได้ ตรวจสอบ SUPABASE_URL และ SUPABASE_PUBLISHABLE_KEY";
        console.error("[jobService]", msg);
        throw new Error(msg);
      }
      const { data, error } = await supabase
        .from("jobs")
        .select("*")
        .order("created_at");
      if (error) {
        // Log full error for developer
        console.error("[jobService] Supabase query failed:", {
          message: error.message,
          code: error.code,
          details: error.details,
          hint: error.hint,
        });
        const userMsg =
          error.code === "42501" ? "ไม่มีสิทธิ์อ่านข้อมูล (RLS policy)" :
          error.code === "42P01" ? "ไม่พบตาราง jobs ในฐานข้อมูล" :
          `ฐานข้อมูล error: ${error.message}`;
        throw new Error(userMsg);
      }
      console.log("[jobService] ✅ loaded", data.length, "jobs from Supabase");
      return data ?? [];
    }

    // Supabase not configured — use local API (server.js) or seed as last resort
    console.warn("[jobService] Supabase not enabled — SUPABASE_URL or KEY missing");
    return withLocalFallback(() => api("/jobs"), () => {
      console.warn("[jobService] using offline seed data (", jobsSeed.length, "jobs )");
      return jobsSeed;
    });
  },

  async getJob(id) {
    if (isSupabaseEnabled()) {
      const { data, error } = await getSupabaseClient()
        .from("jobs")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      throwIfError(error);
      return data;
    }
    return withLocalFallback(
      () => api(`/jobs/${encodeURIComponent(id)}`),
      () => jobsSeed.find((j) => j.id === id) ?? null
    );
  },
};

// ─── Saved Jobs ────────────────────────────────────────────────────────────────

export const savedService = {
  async listSaved() {
    if (isSupabaseEnabled()) {
      let user;
      try { user = await requireSupabaseUser(); } catch { /* no auth */ }
      if (user) {
        const { data, error } = await getSupabaseClient()
          .from("saved_jobs")
          .select("job_id")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false });
        throwIfError(error);
        return (data ?? []).map((r) => r.job_id);
      }
      return [...localState.saved];
    }
    if (hasServerApiFallback()) {
      return withLocalFallback(
        () => api("/saved"),
        () => [...localState.saved]
      );
    }
    return [...localState.saved];
  },

  async toggleSaved(jobId) {
    if (isSupabaseEnabled()) {
      let user;
      try { user = await requireSupabaseUser(); } catch { /* no auth */ }
      if (user) {
        const supabase = getSupabaseClient();
        const { data: existing, error: findError } = await supabase
          .from("saved_jobs")
          .select("job_id")
          .eq("user_id", user.id)
          .eq("job_id", jobId)
          .maybeSingle();
        throwIfError(findError);

        if (existing) {
          const { error } = await supabase
            .from("saved_jobs")
            .delete()
            .eq("user_id", user.id)
            .eq("job_id", jobId);
          throwIfError(error);
        } else {
          const { error } = await supabase
            .from("saved_jobs")
            .insert({ user_id: user.id, job_id: jobId });
          throwIfError(error);
        }

        const saved = await this.listSaved();
        return { saved, changedToSaved: !existing };
      }
      const exists = localState.saved.includes(jobId);
      localState.saved = exists
        ? localState.saved.filter((id) => id !== jobId)
        : [...localState.saved, jobId];
      persistLocalState(localState.saved, localState.applications);
      return { saved: [...localState.saved], changedToSaved: !exists };
    }

    if (hasServerApiFallback()) {
      return withLocalFallback(
        () => api(`/saved/${encodeURIComponent(jobId)}`, { method: "PUT" }),
        () => {
          const exists = localState.saved.includes(jobId);
          localState.saved = exists
            ? localState.saved.filter((id) => id !== jobId)
            : [...localState.saved, jobId];
          persistLocalState(localState.saved, localState.applications);
          return { saved: [...localState.saved], changedToSaved: !exists };
        }
      );
    }

    const exists = localState.saved.includes(jobId);
    localState.saved = exists
      ? localState.saved.filter((id) => id !== jobId)
      : [...localState.saved, jobId];
    persistLocalState(localState.saved, localState.applications);
    return { saved: [...localState.saved], changedToSaved: !exists };
  },
};

// ─── Applications ─────────────────────────────────────────────────────────────

export const applicationService = {
  async listApplications() {
    if (isSupabaseEnabled()) {
      let user;
      try { user = await requireSupabaseUser(); } catch { /* no auth */ }
      if (user) {
        const { data, error } = await getSupabaseClient()
          .from("applications")
          .select("*, job:jobs(*)")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false });
        throwIfError(error);
        return (data ?? []).map(mapSupabaseApplication);
      }
      return [...localState.applications];
    }
    if (hasServerApiFallback()) {
      return withLocalFallback(
        () => api("/applications"),
        () => [...localState.applications]
      );
    }
    return [...localState.applications];
  },

  async createApplication(payload) {
    if (isSupabaseEnabled()) {
      // Supabase mode: never fall back to a local-only save — that would show a fake "success"
      // while the employer never receives the application.
      const fail = (message) => Object.assign(new Error(message), { expose: true });
      let user;
      try {
        user = await requireSupabaseUser();
      } catch {
        throw fail("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง");
      }
      const { error } = await getSupabaseClient().from("applications").insert({
        user_id: user.id,
        job_id: payload.jobId,
        expected_salary: payload.expectedSalary,
        start_date_option: payload.startDateOption,
        cover_letter: payload.coverLetter ?? "",
        applicant_name: payload.applicantName ?? "",
        applicant_phone: payload.applicantPhone ?? "",
        applicant_email: payload.applicantEmail ?? "",
      });
      if (error?.code === "23505") return { alreadyApplied: true };
      if (error?.code === "42501") {
        // Refused by the database rule: say why, instead of always blaming the session.
        const { data: job } = await getSupabaseClient().from("jobs").select("status, expires_at, owner_id").eq("id", payload.jobId).maybeSingle();
        if (!job || job.status !== "published" || (job.expires_at && new Date(job.expires_at) <= new Date()))
          throw fail("ประกาศนี้ปิดรับสมัครแล้ว");
        if (job.owner_id && job.owner_id === user.id) throw fail("สมัครงานที่คุณประกาศเองไม่ได้");
        throw fail("เซสชันหมดอายุ กรุณาเข้าสู่ระบบด้วย LINE ใหม่อีกครั้ง แล้วกดส่งใบสมัครอีกรอบ");
      }
      if (error?.code === "23514") throw fail("ข้อมูลยาวเกินไป กรุณาย่อข้อความแล้วลองอีกครั้ง");
      if (error && !error.code)
        throw fail("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง");
      throwIfError(error);
      return { alreadyApplied: false };
    }

    if (hasServerApiFallback()) {
      return withLocalFallback(
        () => api("/applications", { method: "POST", body: JSON.stringify(payload) }),
        () => {
          const already = localState.applications.some((a) => a.jobId === payload.jobId);
          if (already) return { alreadyApplied: true };
          localState.applications.unshift({
            ...payload,
            date: getToday(),
            status: "กำลังพิจารณา",
          });
          persistLocalState(localState.saved, localState.applications);
          return { alreadyApplied: false };
        }
      );
    }

    const already = localState.applications.some((a) => a.jobId === payload.jobId);
    if (already) return { alreadyApplied: true };
    localState.applications.unshift({
      ...payload,
      date: getToday(),
      status: "กำลังพิจารณา",
    });
    persistLocalState(localState.saved, localState.applications);
    return { alreadyApplied: false };
  },
};
