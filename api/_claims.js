/**
 * Jobs the admin posts for a shop: the shop's contact, and the one-time link it uses to take the job over.
 * Data lives in job_claims (server only). The hand-over itself is the SQL function claim_job, so it is atomic.
 */
const crypto = require("node:crypto");
const { SITE_URL, liffIdOf, inLine } = require("./_line");

const PROVINCES = ["นราธิวาส", "ยะลา", "ปัตตานี"];
const LINK_DAYS = 14;
const hashOf = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");
const validToken = (t) => typeof t === "string" && /^[A-Za-z0-9_-]{32}$/.test(t);

const MESSAGES = {
  not_found: "ลิงก์นี้ใช้ไม่ได้แล้ว ขอลิงก์ใหม่จากแอดมิน",
  claimed: "ประกาศนี้มีร้านรับไปดูแลแล้ว ถ้าไม่ใช่คุณ กรุณาแจ้งแอดมิน",
  expired: "ลิงก์นี้หมดอายุแล้ว ขอลิงก์ใหม่จากแอดมิน",
  locked: "ใส่เบอร์ผิดเกินกำหนด ลิงก์นี้ถูกล็อก ขอลิงก์ใหม่จากแอดมิน",
  wrong_phone: "เลขท้ายเบอร์ไม่ตรงกับเบอร์ร้านที่ให้แอดมินไว้",
  shop_pending: "ร้านเดิมของคุณยังรอแอดมินอนุมัติ เปิดลิงก์นี้อีกครั้งหลังได้รับอนุมัติ",
  shop_suspended: "ร้านของคุณถูกระงับ กรุณาติดต่อแอดมิน",
};

/** The shop contact typed in the admin's job form. {} when left empty, { error } when wrong. */
function parseContact(input, location) {
  const phone = String(input?.contact_phone || "").replace(/\D/g, "");
  const contact_name = typeof input?.contact_name === "string" ? input.contact_name.trim().slice(0, 120) : "";
  if (!phone) return contact_name ? { error: "กรอกเบอร์ร้านด้วย" } : {};
  if (!/^[0-9]{9,10}$/.test(phone)) return { error: "เบอร์ร้านไม่ถูกต้อง (9-10 หลัก)" };
  const province = PROVINCES.find((p) => String(location || "").includes(p));
  if (!province) return { error: "สถานที่ต้องมีชื่อจังหวัด: ปัตตานี ยะลา หรือนราธิวาส" };
  return { contact: { phone, contact_name, province } };
}

async function saveContact(supabase, adminId, jobId, contact) {
  const { data: old, error: readErr } = await supabase.from("job_claims").select("phone, claimed_at").eq("job_id", jobId).maybeSingle();
  if (readErr) throw readErr;
  if (old?.claimed_at) return; // the shop owns it now
  // A corrected number makes the old link useless: it went to the wrong person.
  const reset = old && old.phone !== contact.phone ? { token_hash: null, link_expires_at: null, fails: 0 } : {};
  const { error } = await supabase.from("job_claims").upsert({ job_id: jobId, created_by: adminId, ...contact, ...reset }, { onConflict: "job_id" });
  if (error) throw error;
}

/** Add { claim, applicants } to the admin's job rows (no token or hash). */
async function withClaims(supabase, jobs) {
  const { data, error } = await supabase.from("job_claims").select("job_id, contact_name, phone, link_expires_at, fails, claimed_at");
  if (error) throw error;
  const byJob = Object.fromEntries((data || []).map(({ job_id, ...c }) => [job_id, c]));
  const waiting = jobs.filter((j) => byJob[j.id] && !byJob[j.id].claimed_at).map((j) => j.id);
  const counts = {};
  if (waiting.length) {
    const { data: apps, error: appErr } = await supabase.from("applications").select("job_id").in("job_id", waiting);
    if (appErr) throw appErr;
    for (const a of apps || []) counts[a.job_id] = (counts[a.job_id] || 0) + 1;
  }
  return jobs.map((j) => (byJob[j.id] ? { ...j, claim: byJob[j.id], applicants: counts[j.id] || 0 } : j));
}

/** A fresh link; any earlier link for this job stops working. */
async function createLink(supabase, jobId) {
  const token = crypto.randomBytes(24).toString("base64url");
  const expires = new Date(Date.now() + LINK_DAYS * 864e5).toISOString();
  const { data, error } = await supabase.from("job_claims")
    .update({ token_hash: hashOf(token), link_expires_at: expires, fails: 0 })
    .eq("job_id", jobId).is("claimed_at", null).select("job_id").maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { url: inLine(`${SITE_URL}/employer?claim=${token}`, await liffIdOf(supabase)), expires_at: expires, days: LINK_DAYS };
}

/** What the link is for, before taking it: never the phone number. */
async function info(supabase, uid, token) {
  const fail = (error) => ({ status: 400, body: { error, message: MESSAGES[error] } });
  if (!validToken(token)) return fail("not_found");
  const { data: c, error } = await supabase.from("job_claims")
    .select("job_id, phone, link_expires_at, fails, claimed_at, claimed_by, jobs(title, company, location, salary)").eq("token_hash", hashOf(token)).maybeSingle();
  if (error) throw error;
  if (!c) return fail("not_found");
  if (c.claimed_at) return c.claimed_by === uid ? { status: 200, body: { mine: true } } : fail("claimed");
  if (new Date(c.link_expires_at) < new Date()) return fail("expired");
  if (c.fails >= 5) return fail("locked");
  // The same link takes every other job posted for this shop's phone (see claim_job).
  const { count } = await supabase.from("job_claims").select("job_id", { count: "exact", head: true })
    .eq("phone", c.phone).is("claimed_at", null).neq("job_id", c.job_id);
  return { status: 200, body: { job: c.jobs, more: count || 0 } };
}

async function claim(supabase, uid, token, last4) {
  if (!validToken(token)) return { status: 400, body: { error: "not_found", message: MESSAGES.not_found } };
  if (!/^[0-9]{4}$/.test(String(last4 || ""))) return { status: 400, body: { error: "invalid_input", message: "กรอกเลขท้ายเบอร์ 4 หลัก" } };
  const { data, error } = await supabase.rpc("claim_job", { p_token_hash: hashOf(token), p_uid: uid, p_last4: String(last4) });
  if (error) throw error;
  if (data?.ok) return { status: 200, body: data };
  const left = data.error === "wrong_phone" ? ` (เหลืออีก ${data.left} ครั้ง)` : "";
  return { status: 400, body: { error: data.error, message: (MESSAGES[data.error] || "รับประกาศไม่สำเร็จ") + left } };
}

module.exports = { parseContact, saveContact, withClaims, createLink, info, claim, hashOf };
