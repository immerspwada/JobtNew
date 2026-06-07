const { getSupabase, LOCAL_USER, sendJson, thaiDate } = require("./_db.js");

// In-memory fallback for local/preview
let _localApps = [];

module.exports = async function handler(req, res) {
  const supabase = getSupabase();

  // ── GET /api/applications ───────────────────────────────────────────────────
  if (req.method === "GET") {
    if (supabase) {
      const { data, error } = await supabase
        .from("applications")
        .select("*")
        .eq("user_id", LOCAL_USER.id)
        .order("created_at", { ascending: false });
      if (error) return sendJson(res, 500, { error: error.message });
      return sendJson(res, 200, data.map(mapApp));
    }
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

    if (supabase) {
      const { error } = await supabase.from("applications").insert({
        user_id: LOCAL_USER.id,
        job_id: jobId,
        expected_salary: expectedSalary,
        start_date_option: startDateOption,
        cover_letter: coverLetter,
      });
      if (error?.code === "23505") return sendJson(res, 200, { alreadyApplied: true });
      if (error) return sendJson(res, 500, { error: error.message });
      return sendJson(res, 201, { alreadyApplied: false });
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

function mapApp(row) {
  return {
    id: row.id,
    jobId: row.job_id,
    expectedSalary: row.expected_salary,
    startDateOption: row.start_date_option,
    coverLetter: row.cover_letter,
    status: row.status || "กำลังพิจารณา",
    date: thaiDate(row.created_at),
  };
}
