import { getSupabase, jobsSeed, sendJson } from "./_db.js";

export default async function handler(req, res) {
  // GET /api/jobs/[id]
  const id = req.query.id;

  const supabase = getSupabase();

  if (supabase) {
    if (id) {
      const { data, error } = await supabase
        .from("jobs")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) return sendJson(res, 500, { error: error.message });
      if (!data) return sendJson(res, 404, { error: "ไม่พบงาน" });
      return sendJson(res, 200, parseJob(data));
    }
    const { data, error } = await supabase
      .from("jobs")
      .select("*")
      .order("created_at");
    if (error) return sendJson(res, 500, { error: error.message });
    return sendJson(res, 200, data.map(parseJob));
  }

  // Local fallback
  if (id) {
    const job = jobsSeed.find((j) => j.id === id);
    return job ? sendJson(res, 200, job) : sendJson(res, 404, { error: "ไม่พบงาน" });
  }
  return sendJson(res, 200, jobsSeed);
}

function parseJob(row) {
  return {
    ...row,
    tags: Array.isArray(row.tags) ? row.tags : JSON.parse(row.tags || "[]"),
    requirements: Array.isArray(row.requirements)
      ? row.requirements
      : JSON.parse(row.requirements || "[]"),
  };
}
