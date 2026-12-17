const { getSupabase, jobsSeed, sendJson } = require("./_db.js");

// This route uses the service-role client (bypasses RLS), so it must apply the public-visibility
// rule itself: only published, unexpired jobs, and never internal columns.
const PUBLIC_COLUMNS =
  "id, title, company, logo, salary, salary_min, salary_max, location, mode, category, tags, description, requirements, employer_id, created_at";
const openJobs = (q) =>
  q.eq("status", "published").or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);

module.exports = async function handler(req, res) {
  const id = req.query.id;
  const supabase = getSupabase();

  // Edge cache: serve stale while revalidating in background
  // First visitor: ~1.5s (cold), subsequent: ~50ms (CDN edge)
  res.setHeader(
    "Cache-Control",
    "public, s-maxage=300, stale-while-revalidate=86400"
  );
  res.setHeader("CDN-Cache-Control", "public, s-maxage=300, stale-while-revalidate=86400");
  res.setHeader("Vercel-CDN-Cache-Control", "public, s-maxage=300, stale-while-revalidate=86400");

  if (supabase) {
    if (id) {
      const { data, error } = await openJobs(supabase.from("jobs").select(PUBLIC_COLUMNS).eq("id", id)).maybeSingle();
      if (error) return sendJson(res, 500, { error: error.message });
      if (!data) return sendJson(res, 404, { error: "ไม่พบงาน" });
      return sendJson(res, 200, parseJob(data));
    }
    const { data, error } = await openJobs(supabase.from("jobs").select(PUBLIC_COLUMNS)).order("created_at");
    if (error) return sendJson(res, 500, { error: error.message });
    return sendJson(res, 200, data.map(parseJob));
  }

  // Local fallback
  if (id) {
    const job = jobsSeed.find((j) => j.id === id);
    return job ? sendJson(res, 200, job) : sendJson(res, 404, { error: "ไม่พบงาน" });
  }
  return sendJson(res, 200, jobsSeed);
};

function parseJob(row) {
  try {
    return {
      ...row,
      tags: Array.isArray(row.tags) ? row.tags : JSON.parse(row.tags || "[]"),
      requirements: Array.isArray(row.requirements)
        ? row.requirements
        : JSON.parse(row.requirements || "[]"),
    };
  } catch {
    return { ...row, tags: [], requirements: [] };
  }
}
