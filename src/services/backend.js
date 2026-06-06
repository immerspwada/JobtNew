import { isSupabaseEnabled } from "../config.js";
import { jobsSeed } from "../data/jobs.js";
import { loadLocalState, persistLocalState } from "../lib/safe-storage.js";
import { getSupabaseClient, requireSupabaseUser } from "./supabase.js";

const localState = loadLocalState();

function getToday() {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(new Date());
}

async function api(path, options) {
  const response = await fetch(`/api${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers }
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Database request failed");
  return payload;
}

async function withLocalFallback(databaseRequest, localFallback) {
  try {
    return await databaseRequest();
  } catch (error) {
    console.warn("Database unavailable; using browser storage.", error);
    return localFallback();
  }
}

function throwIfError(error) {
  if (error) throw error;
}

function mapSupabaseApplication(item) {
  return {
    id: item.id,
    jobId: item.job_id,
    expectedSalary: item.expected_salary,
    startDateOption: item.start_date_option,
    coverLetter: item.cover_letter,
    status: item.status,
    date: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(new Date(item.created_at))
  };
}

export const authService = {
  async getSession() {
    if (isSupabaseEnabled()) {
      const user = await requireSupabaseUser();
      return { user, provider: "supabase" };
    }
    return withLocalFallback(
      () => api("/session"),
      () => ({ user: { id: "local-user", email: "demo@jobthaigo.local" }, provider: "local" })
    );
  },
  async signIn() { return this.getSession(); },
  async signOut() {
    if (!isSupabaseEnabled()) return true;
    const { error } = await getSupabaseClient().auth.signOut();
    throwIfError(error);
    return true;
  }
};

export const jobService = {
  async listJobs() {
    if (isSupabaseEnabled()) {
      const { data, error } = await getSupabaseClient().from("jobs").select("*").order("created_at");
      throwIfError(error);
      return data;
    }
    return withLocalFallback(() => api("/jobs"), () => jobsSeed);
  },
  async getJob(id) {
    if (isSupabaseEnabled()) {
      const { data, error } = await getSupabaseClient().from("jobs").select("*").eq("id", id).maybeSingle();
      throwIfError(error);
      return data;
    }
    return withLocalFallback(() => api(`/jobs/${encodeURIComponent(id)}`), () => jobsSeed.find((job) => job.id === id) || null);
  }
};

export const savedService = {
  async listSaved() {
    if (isSupabaseEnabled()) {
      const user = await requireSupabaseUser();
      const { data, error } = await getSupabaseClient()
        .from("saved_jobs")
        .select("job_id")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      throwIfError(error);
      return data.map((item) => item.job_id);
    }
    return withLocalFallback(() => api("/saved"), () => [...localState.saved]);
  },
  async toggleSaved(jobId) {
    if (isSupabaseEnabled()) {
      const supabase = getSupabaseClient();
      const user = await requireSupabaseUser();
      const { data: existing, error: findError } = await supabase
        .from("saved_jobs")
        .select("job_id")
        .eq("user_id", user.id)
        .eq("job_id", jobId)
        .maybeSingle();
      throwIfError(findError);

      if (existing) {
        const { error } = await supabase.from("saved_jobs").delete().eq("user_id", user.id).eq("job_id", jobId);
        throwIfError(error);
      } else {
        const { error } = await supabase.from("saved_jobs").insert({ user_id: user.id, job_id: jobId });
        throwIfError(error);
      }

      return { saved: await this.listSaved(), changedToSaved: !existing };
    }
    return withLocalFallback(
      () => api(`/saved/${encodeURIComponent(jobId)}`, { method: "PUT" }),
      () => {
        const exists = localState.saved.includes(jobId);
        localState.saved = exists ? localState.saved.filter((id) => id !== jobId) : [...localState.saved, jobId];
        persistLocalState(localState.saved, localState.applications);
        return { saved: [...localState.saved], changedToSaved: !exists };
      }
    );
  }
};

export const applicationService = {
  async listApplications() {
    if (isSupabaseEnabled()) {
      const user = await requireSupabaseUser();
      const { data, error } = await getSupabaseClient()
        .from("applications")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      throwIfError(error);
      return data.map(mapSupabaseApplication);
    }
    return withLocalFallback(() => api("/applications"), () => [...localState.applications]);
  },
  async createApplication(payload) {
    if (isSupabaseEnabled()) {
      const user = await requireSupabaseUser();
      const { error } = await getSupabaseClient().from("applications").insert({
        user_id: user.id,
        job_id: payload.jobId,
        expected_salary: payload.expectedSalary,
        start_date_option: payload.startDateOption,
        cover_letter: payload.coverLetter
      });
      if (error?.code === "23505") return { alreadyApplied: true };
      throwIfError(error);
      return { alreadyApplied: false };
    }
    return withLocalFallback(
      () => api("/applications", { method: "POST", body: JSON.stringify(payload) }),
      () => {
        const already = localState.applications.some((item) => item.jobId === payload.jobId);
        if (already) return { alreadyApplied: true };
        localState.applications.unshift({ ...payload, date: getToday(), status: "กำลังพิจารณา" });
        persistLocalState(localState.saved, localState.applications);
        return { alreadyApplied: false };
      }
    );
  }
};
