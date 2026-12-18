const fs = require("node:fs");
const path = require("node:path");
const { getSupabase, jobsSeed, sendJson } = require("./_db.js");
const { SITE_URL } = require("./_line.js");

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
// The long stale window matters after a quiet spell: a burst of visitors (a Facebook post) gets the last
// list at once while one request refreshes it, instead of every visitor waiting on the database together.
// Apply still re-checks the job is open, and the page hides expired jobs itself.
const CACHE = "public, s-maxage=30, stale-while-revalidate=86400";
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
  if (req.query.share !== undefined) return sharePage(req, res);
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

// ── /job/:id — the app page, with this job in the link preview (Facebook, LINE, Messenger…) ──
let indexHtml = null;
const escAttr = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const clip = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1) + "…" : t; };

/** The page's index.html: bundled with the function (vercel.json includeFiles), else read from the site. */
async function loadIndex(req) {
  if (indexHtml) return indexHtml;
  try {
    indexHtml = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
  } catch {
    const r = await fetch(`https://${req.headers.host}/index.html`);
    if (!r.ok) throw new Error(`index.html ${r.status}`);
    indexHtml = await r.text();
  }
  return indexHtml;
}

/** index.html with the job's title / salary / place in the preview tags. Pure, for the tests. */
function withJobMeta(html, job, url) {
  const title = clip(`${job.title}${job.salary ? ` · ${job.salary}` : ""}`, 90);
  const desc = clip(`${job.company} · ${job.location} — ดูรายละเอียดและสมัครผ่าน LINE ได้ทันที`, 200);
  const set = (h, re, value) => h.replace(re, (_, a, b) => `${a}${escAttr(value)}${b}`);
  let out = html;
  out = set(out, /(<meta property="og:title" content=")[^"]*(")/, title);
  out = set(out, /(<meta property="og:description" content=")[^"]*(")/, desc);
  out = set(out, /(<meta name="description" content=")[^"]*(")/, desc);
  out = set(out, /(<meta property="og:url" content=")[^"]*(")/, url);
  out = out.replace(/<title>[^<]*<\/title>/, `<title>${escAttr(clip(job.title, 70))} | JobThai Go</title>`);
  return out;
}

async function sharePage(req, res) {
  const id = String(req.query.share || "").slice(0, 80);
  let html = await loadIndex(req);
  // The page sits at /job/<id>: make its few relative links (icon, manifest) absolute.
  html = html.replace(/(\s(?:href|src)=")(?![a-z]+:|\/|#)/gi, "$1/");
  let job = null;
  const supabase = getSupabase();
  if (supabase && id) {
    const { data, error } = await openJobs(supabase.from("jobs").select(`${PUBLIC_COLUMNS}, owner_id, status`)).eq("id", id).limit(1);
    if (error) throw error;
    [job] = await visibleOnly(supabase, data || []);
  } else if (id) {
    job = jobsSeed.find((j) => j.id === id) || null;
  }
  if (job) html = withJobMeta(html, job, `${SITE_URL}/job/${encodeURIComponent(id)}`);
  res.statusCode = 200; // a closed job still opens the app, which says so and shows other jobs
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  setCache(res, job ? "public, s-maxage=60, stale-while-revalidate=600" : "public, s-maxage=30");
  res.end(html);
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

module.exports.withJobMeta = withJobMeta;
