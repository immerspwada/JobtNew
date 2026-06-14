const { getSupabase, sendJson } = require("./_db.js");

// In-memory fallback (resets on cold start — used only when Supabase not configured)
let _localSaved = [];

module.exports = async function handler(req, res) {
  const supabase = getSupabase();
  const jobId = req.query.id; // present for PUT /api/saved/[id]

  if (supabase) {
    return sendJson(res, 503, {
      error: "API fallback ถูกปิดเมื่อเปิดใช้ Supabase แล้ว ให้เรียกผ่าน Supabase client จาก browser",
    });
  }

  // ── GET /api/saved ──────────────────────────────────────────────────────────
  if (req.method === "GET" && !jobId) {
    return sendJson(res, 200, [..._localSaved]);
  }

  // ── PUT /api/saved/[id] — toggle ────────────────────────────────────────────
  if (req.method === "PUT" && jobId) {
    // Local fallback
    const exists = _localSaved.includes(jobId);
    _localSaved = exists
      ? _localSaved.filter((id) => id !== jobId)
      : [..._localSaved, jobId];
    return sendJson(res, 200, { saved: [..._localSaved], changedToSaved: !exists });
  }

  return sendJson(res, 405, { error: "Method not allowed" });
};
