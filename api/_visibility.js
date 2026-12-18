/**
 * ONE rule for "can people see this job on the site?" — used by the public list, the employer page
 * and the admin page, so a job is never shown as "published" while being hidden from job seekers.
 *
 * A job is visible when ALL hold:
 *   status = published · not expired · its shop is approved (or it has no shop: admin-created)
 *   · on the live site only: it was not posted by a local test account (…@dev.jobthaigo.app)
 */
const DEV_EMAIL_SUFFIX = "@dev.jobthaigo.app";
const IS_LIVE = () => Boolean(process.env.VERCEL);

const REASONS = {
  draft: "ต้องแก้ไขตามที่แอดมินแจ้ง",
  pending: "รอแอดมินตรวจ",
  closed: "ปิดรับสมัครแล้ว",
  expired: "หมดอายุแล้ว",
  shop: "ร้านยังไม่ได้รับอนุมัติ หรือถูกระงับ",
  test_account: "ประกาศจากบัญชีทดสอบ: แสดงเฉพาะบนเครื่องนักพัฒนา ไม่แสดงบนเว็บจริง",
};

/**
 * @param job        { status, expires_at }
 * @param ctx        { shopStatus?: string|null, devOwner?: boolean, live?: boolean, now?: number }
 * @returns { visible, reason|null, note|null }   reason is a key of REASONS
 */
function jobVisibility(job, { shopStatus = null, devOwner = false, live = IS_LIVE(), now = Date.now() } = {}) {
  const hidden = (reason) => ({ visible: false, reason, note: REASONS[reason] });
  if (job.status !== "published") return hidden(job.status in REASONS ? job.status : "pending");
  if (job.expires_at && new Date(job.expires_at).getTime() <= now) return hidden("expired");
  if (shopStatus && shopStatus !== "approved") return hidden("shop");
  if (devOwner && live) return hidden("test_account");
  return { visible: true, reason: null, note: null };
}

/** Ids of local test accounts (cached 10 min). */
let devCache = { at: 0, ids: [] };
async function devOwnerIds(supabase) {
  if (Date.now() - devCache.at < 600000) return devCache.ids;
  const { data, error } = await supabase.from("profiles").select("id").ilike("email", `%${DEV_EMAIL_SUFFIX}`);
  if (!error) devCache = { at: Date.now(), ids: (data || []).map((p) => p.id) };
  return devCache.ids;
}

/** Add { visibility } to each job row (needs status, expires_at, owner_id, employer_id). */
async function withVisibility(supabase, jobs) {
  const empIds = [...new Set(jobs.map((j) => j.employer_id).filter(Boolean))];
  const [devIds, shops] = await Promise.all([
    devOwnerIds(supabase),
    empIds.length ? supabase.from("employers").select("id, status").in("id", empIds).then((r) => r.data || []) : [],
  ]);
  const shopStatus = Object.fromEntries(shops.map((s) => [s.id, s.status]));
  const dev = new Set(devIds);
  return jobs.map((j) => ({
    ...j,
    visibility: jobVisibility(j, { shopStatus: j.employer_id ? shopStatus[j.employer_id] || null : null, devOwner: dev.has(j.owner_id) }),
    test_account: dev.has(j.owner_id),
  }));
}

module.exports = { REASONS, DEV_EMAIL_SUFFIX, jobVisibility, devOwnerIds, withVisibility, IS_LIVE };
