const { getSupabase, jobsSeed, sendJson } = require("./_db.js");

// This route uses the service-role client (bypasses RLS), so it must apply the public-visibility
// rule itself: only published, unexpired jobs, and never internal columns.
const PUBLIC_COLUMNS =
  "id, title, company, logo, salary, salary_min, salary_max, location, mode, category, tags, description, requirements, employer_id, created_at, expires_at";
// expires_at is public on purpose: the page (and its saved copy of the list) hides a job the moment it expires,
// instead of showing it until the next refresh and then refusing the application.
const openJobs = (q) =>
  q.eq("status", "published").or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);

// Local development shares this database with the live site. Jobs posted by the local test accounts
// (…@dev.jobthaigo.app, created only by the local dev server) are therefore hidden from the live site,
// while the local site still shows them so they can be tested.
const DEV_EMAIL = "%@dev.jobthaigo.app";
let devOwners = { at: 0, ids: [] };
async function loadDevOwners(supabase) {
  if (!process.env.VERCEL) return [];
  if (Date.now() - devOwners.at > 600000) {
    const { data, error } = await supabase.from("profiles").select("id").ilike("email", DEV_EMAIL);
    if (!error) devOwners = { at: Date.now(), ids: (data || []).map((p) => p.id) };
  }
  return devOwners.ids;
}
// (Not async: a Supabase query is "thenable", so returning it from an async function would run it.)
const hideDevJobs = (q, ids) => (ids.length ? q.or(`owner_id.is.null,owner_id.not.in.(${ids.join(",")})`) : q);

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
      const { data, error } = await hideDevJobs(openJobs(supabase.from("jobs").select(PUBLIC_COLUMNS).eq("id", id)), await loadDevOwners(supabase)).maybeSingle();
      if (error) throw error;
      if (!data) return sendJson(res, 404, { error: "ไม่พบงาน" });
      return sendJson(res, 200, (await withImages(supabase, [parseJob(data)]))[0]);
    }
    const { data, error } = await hideDevJobs(openJobs(supabase.from("jobs").select(PUBLIC_COLUMNS)), await loadDevOwners(supabase)).order("created_at");
    if (error) throw error;
    return sendJson(res, 200, await withImages(supabase, data.map(parseJob)));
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
