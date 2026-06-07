const { getSupabase, LOCAL_USER, sendJson } = require("./_db.js");

// In-memory fallback (resets on cold start — used only when Supabase not configured)
let _localSaved = [];

module.exports = async function handler(req, res) {
  const supabase = getSupabase();
  const jobId = req.query.id; // present for PUT /api/saved/[id]

  // ── GET /api/saved ──────────────────────────────────────────────────────────
  if (req.method === "GET" && !jobId) {
    if (supabase) {
      const { data, error } = await supabase
        .from("saved_jobs")
        .select("job_id")
        .eq("user_id", LOCAL_USER.id)
        .order("created_at", { ascending: false });
      if (error) return sendJson(res, 500, { error: error.message });
      return sendJson(res, 200, data.map((r) => r.job_id));
    }
    return sendJson(res, 200, [..._localSaved]);
  }

  // ── PUT /api/saved/[id] — toggle ────────────────────────────────────────────
  if (req.method === "PUT" && jobId) {
    if (supabase) {
      const { data: existing, error: findErr } = await supabase
        .from("saved_jobs")
        .select("job_id")
        .eq("user_id", LOCAL_USER.id)
        .eq("job_id", jobId)
        .maybeSingle();
      if (findErr) return sendJson(res, 500, { error: findErr.message });

      if (existing) {
        const { error } = await supabase
          .from("saved_jobs")
          .delete()
          .eq("user_id", LOCAL_USER.id)
          .eq("job_id", jobId);
        if (error) return sendJson(res, 500, { error: error.message });
      } else {
        const { error } = await supabase
          .from("saved_jobs")
          .insert({ user_id: LOCAL_USER.id, job_id: jobId });
        if (error) return sendJson(res, 500, { error: error.message });
      }

      const { data, error: listErr } = await supabase
        .from("saved_jobs")
        .select("job_id")
        .eq("user_id", LOCAL_USER.id)
        .order("created_at", { ascending: false });
      if (listErr) return sendJson(res, 500, { error: listErr.message });

      return sendJson(res, 200, {
        saved: (data || []).map((r) => r.job_id),
        changedToSaved: !existing,
      });
    }

    // Local fallback
    const exists = _localSaved.includes(jobId);
    _localSaved = exists
      ? _localSaved.filter((id) => id !== jobId)
      : [..._localSaved, jobId];
    return sendJson(res, 200, { saved: [..._localSaved], changedToSaved: !exists });
  }

  return sendJson(res, 405, { error: "Method not allowed" });
};
