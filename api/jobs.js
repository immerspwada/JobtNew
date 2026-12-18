const { getSupabase, jobsSeed, sendJson } = require("./_db.js");

// This route uses the service-role client (bypasses RLS), so it must apply the public-visibility
// rule itself: only published, unexpired jobs, and never internal columns.
const PUBLIC_COLUMNS =
  "id, title, company, logo, salary, salary_min, salary_max, location, mode, category, tags, description, requirements, employer_id, created_at, published_at, expires_at";
// expires_at is public on purpose: the page (and its saved copy of the list) hides a job the moment it expires,
// instead of showing it until the next refresh and then refusing the application.
const openJobs = (q) =>
  q.eq("status", "published").or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);

const { withVisibility } = require("./_visibility.js");

// Short CDN cache: a job the admin just published (or closed) shows up / goes away within ~30 s.
const CACHE = "public, s-maxage=30, stale-while-revalidate=60";
const setCache = (res, v) => { for (const h of ["Cache-Control", "CDN-Cache-Control", "Vercel-CDN-Cache-Control"]) res.setHeader(h, v); };

/** Rows → only what the shared visibility rule allows, without internal columns. */
async function visibleOnly(supabase, rows) {
  return (await withVisibility(supabase, rows))
    .filter((j) => j.visibility.visible)
    .map(({ owner_id, status, visibility, test_account, ...pub }) => pub); // eslint-disable-line no-unused-vars
}

module.exports = async function handler(req, res) {
  try {
    await serve(req, res);
  } catch (err) {
    console.error("[jobs]", err.message);
    // Never let a CDN keep an error: the next request must retry the database.
    for (const h of ["Cache-Control", "CDN-Cache-Control", "Vercel-CDN-Cache-Control"]) res.setHeader(h, "no-store");
    if (!res.headersSent) sendJson(res, 503, { error: "service_unavailable", message: "โหลดรายการงานไม่สำเร็จ ลองใหม่อีกครั้ง" });
  }
};

async function serve(req, res) {
  const id = req.query.id;
  const supabase = getSupabase();

  if (supabase) {
    // Same rule as the employer and admin pages (api/_visibility.js), so "published" always means "on the site".
    const q = openJobs(supabase.from("jobs").select(`${PUBLIC_COLUMNS}, owner_id, status`));
    if (id) {
      const { data, error } = await q.eq("id", String(id).slice(0, 80)).limit(1);
      if (error) throw error;
      const [job] = await visibleOnly(supabase, data || []);
      if (!job) {
        setCache(res, "no-store"); // never let a CDN remember "not found": the job may be published a minute later
        return sendJson(res, 404, { error: "ไม่พบงาน" });
      }
      setCache(res, CACHE);
      return sendJson(res, 200, (await withImages(supabase, [parseJob(job)]))[0]);
    }
    const { data, error } = await q.order("created_at");
    if (error) throw error;
    setCache(res, CACHE);
    return sendJson(res, 200, await withImages(supabase, (await visibleOnly(supabase, data || [])).map(parseJob)));
  }

  // Local fallback
  if (id) {
    const job = jobsSeed.find((j) => j.id === id);
    return job ? sendJson(res, 200, job) : sendJson(res, 404, { error: "ไม่พบงาน" });
  }
  return sendJson(res, 200, jobsSeed);
}

/** Attach the employer's logo (first image) and shop photos to each job. */
async function withImages(supabase, jobs) {
  const ids = [...new Set(jobs.map((x) => x.employer_id).filter(Boolean))];
  if (!ids.length) return jobs;
  const { data } = await supabase.from("employers").select("id, images").in("id", ids);
  const map = Object.fromEntries((data || []).map((e) => [e.id, e.images || []]));
  return jobs.map((x) => {
    const imgs = map[x.employer_id] || [];
    return imgs.length ? { ...x, logo_url: imgs[0], photos: imgs.slice(1) } : x;
  });
}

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
