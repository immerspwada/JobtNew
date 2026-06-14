const { getSupabase, sendJson } = require("./_db.js");

// In-memory fallback for local/preview
let _localApps = [];

module.exports = async function handler(req, res) {
  const supabase = getSupabase();

  if (supabase) {
    return sendJson(res, 503, {
      error: "API fallback ถูกปิดเมื่อเปิดใช้ Supabase แล้ว ให้เรียกผ่าน Supabase client จาก browser",
    });
  }

  // ── GET /api/applications ───────────────────────────────────────────────────
  if (req.method === "GET") {
    return sendJson(res, 200, [..._localApps]);
  }

  // ── POST /api/applications ──────────────────────────────────────────────────
  if (req.method === "POST") {
    const body = req.body || {};
    const jobId = String(body.jobId || "").trim();
    const expectedSalary = String(body.expectedSalary || "").trim();
    const startDateOption = String(body.startDateOption || "").trim();
    const coverLetter = String(body.coverLetter || "").slice(0, 1000);

    if (!jobId || !expectedSalary || !startDateOption) {
      return sendJson(res, 400, { error: "ข้อมูลใบสมัครไม่ครบถ้วน" });
    }

    // Local fallback
    const already = _localApps.some((a) => a.jobId === jobId);
    if (already) return sendJson(res, 200, { alreadyApplied: true });
    _localApps.unshift({
      jobId,
      expectedSalary,
      startDateOption,
      coverLetter,
      status: "กำลังพิจารณา",
      date: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(new Date()),
    });
    return sendJson(res, 201, { alreadyApplied: false });
  }

  return sendJson(res, 405, { error: "Method not allowed" });
};
