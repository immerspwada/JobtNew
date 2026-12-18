/**
 * Admin broadcast: send one Flex card to a group of LINE users.
 *
 * Groups (segments):
 *   all        everyone who signed in with LINE
 *   new        signed up in the last N days
 *   waiting    has an application still waiting for a result (submitted / reviewed / interview)
 *   no_apply   signed in with LINE but never applied
 *   employers  owners of approved shops
 *   custom     people the admin picked
 * Only people who added the OA as a friend can receive it; each one uses 1 message of the monthly quota.
 * The send is refused when the quota left can't cover everyone (no half-sent broadcasts).
 * History (last 30) is kept in app_config "line_broadcasts".
 */
const { SITE_URL, isLineFriend, multicastLine, lineQuota, liffIdOf, inLine } = require("./_line");
const notify = require("./_notify");

const SEGMENTS = {
  all: "ทุกคนที่ใช้ LINE",
  new: "สมัครใหม่",
  waiting: "รอผลสมัครงาน",
  no_apply: "ยังไม่เคยสมัครงาน",
  employers: "นายจ้าง (ร้านที่อนุมัติแล้ว)",
  custom: "เลือกเอง",
};
const WAITING = ["submitted", "reviewed", "interview"];
const MAX_PEOPLE = 500;
const HISTORY_KEY = "line_broadcasts";

const segmentLabel = (seg, days) => (seg === "new" ? `สมัครใหม่ ${days} วันล่าสุด` : SEGMENTS[seg]);

/** Profile rows (with LINE) in a segment. */
async function profilesOf(supabase, { segment, days = 7, userIds = [] }) {
  const base = () => supabase.from("profiles").select("id, line_id, line_display_name, line_picture_url, full_name, created_at").not("line_id", "is", null);
  let q;
  if (segment === "all") q = base();
  else if (segment === "new") q = base().gte("created_at", new Date(Date.now() - Math.min(Math.max(Number(days) || 7, 1), 90) * 864e5).toISOString());
  else if (segment === "custom") {
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; // anything else would make the query fail
    const ids = [...new Set((Array.isArray(userIds) ? userIds : []).map(String))].filter((id) => UUID.test(id)).slice(0, MAX_PEOPLE);
    if (!ids.length) return [];
    q = base().in("id", ids);
  } else if (segment === "waiting" || segment === "no_apply") {
    const { data: apps, error } = await supabase.from("applications").select("user_id, status").limit(10000);
    if (error) throw error;
    const waiting = new Set((apps || []).filter((a) => WAITING.includes(a.status || "submitted")).map((a) => a.user_id));
    const applied = new Set((apps || []).map((a) => a.user_id));
    if (segment === "waiting") {
      if (!waiting.size) return [];
      q = base().in("id", [...waiting].slice(0, MAX_PEOPLE));
    } else {
      const { data, error: e2 } = await base().order("created_at", { ascending: false }).limit(MAX_PEOPLE * 2);
      if (e2) throw e2;
      return (data || []).filter((p) => !applied.has(p.id)).slice(0, MAX_PEOPLE);
    }
  } else if (segment === "employers") {
    const { data: emps, error } = await supabase.from("employers").select("owner_id").eq("status", "approved");
    if (error) throw error;
    const owners = [...new Set((emps || []).map((e) => e.owner_id).filter(Boolean))];
    if (!owners.length) return [];
    q = base().in("id", owners.slice(0, MAX_PEOPLE));
  } else {
    return null; // unknown segment
  }
  const { data, error } = await q.order("created_at", { ascending: false }).limit(MAX_PEOPLE);
  if (error) throw error;
  return data || [];
}

/** Check friendship 10 at a time (free API). */
async function onlyFriends(supabase, people) {
  const out = [];
  for (let i = 0; i < people.length; i += 10) {
    const chunk = people.slice(i, i + 10);
    const flags = await Promise.all(chunk.map((p) => isLineFriend(supabase, p.line_id)));
    chunk.forEach((p, j) => { if (flags[j]) out.push(p); });
  }
  return out;
}

const publicPerson = (p) => ({ id: p.id, name: p.line_display_name || p.full_name || "ผู้ใช้ LINE", picture: p.line_picture_url || "" });

/** Who would receive it: { total (with LINE), reachable (friends), people[], quota }. */
async function audience(supabase, input) {
  if (!SEGMENTS[input.segment]) return { error: "ไม่รู้จักกลุ่มนี้" };
  const people = await profilesOf(supabase, input);
  const friends = await onlyFriends(supabase, people);
  const quota = await lineQuota(supabase, { fresh: true });
  return {
    label: segmentLabel(input.segment, input.days || 7),
    total: people.length,
    reachable: friends.length,
    people: friends.map(publicPerson),
    quota: quota ? { limit: quota.limit, used: quota.used, left: quota.limit == null ? null : Math.max(0, quota.limit - (quota.used || 0)) } : null,
  };
}

/** Clean the admin's message. { value } or { error }. */
function cleanMessage(m = {}) {
  const title = String(m.title || "").trim(), body = String(m.body || "").replace(/\r/g, "").trim();
  const button = String(m.button || "").trim() || "เปิดดู";
  let link = String(m.link || "").trim() || `${SITE_URL}/`;
  if (!title) return { error: "กรุณากรอกหัวข้อ" };
  if (title.length > 80) return { error: "หัวข้อยาวเกิน 80 ตัวอักษร" };
  if (body.length > 1000) return { error: "ข้อความยาวเกิน 1000 ตัวอักษร" };
  if (button.length > 20) return { error: "ข้อความบนปุ่มยาวเกิน 20 ตัวอักษร" };
  if (link.startsWith("/")) link = SITE_URL + link;
  try {
    const u = new URL(link);
    if (u.protocol !== "https:") return { error: "ลิงก์ต้องขึ้นต้นด้วย https://" };
  } catch { return { error: "ลิงก์ไม่ถูกต้อง" }; }
  if (link.length > 1000) return { error: "ลิงก์ยาวเกินไป" };
  return { value: { title, body, button, link } };
}

async function flexOf(supabase, msg) {
  const { data } = await supabase.from("app_config").select("value").eq("key", "theme_color").maybeSingle();
  const brand = /^#[0-9a-fA-F]{6}$/.test(data?.value || "") ? data.value : "#00BFFF";
  const parts = { title: msg.title, body: msg.body, button: msg.button, uri: inLine(msg.link, await liffIdOf(supabase)), rows: [], brand };
  return { flex: notify.buildFlex(parts), text: notify.buildText(parts) };
}

async function history(supabase) {
  const { data } = await supabase.from("app_config").select("value").eq("key", HISTORY_KEY).maybeSingle();
  try { return JSON.parse(data?.value || "[]"); } catch { return []; }
}

/** Send to the whole group. Returns { status, body } for the API. */
async function send(supabase, adminId, input) {
  const { value: msg, error } = cleanMessage(input.message);
  if (error) return { status: 400, body: { error: "invalid_input", message: error } };
  if (!SEGMENTS[input.segment]) return { status: 400, body: { error: "invalid_input", message: "ไม่รู้จักกลุ่มนี้" } };
  const people = await onlyFriends(supabase, await profilesOf(supabase, input));
  if (!people.length) return { status: 400, body: { error: "no_audience", message: "ไม่มีใครในกลุ่มนี้ที่รับข้อความ LINE ได้ (ต้องเพิ่มเพื่อน OA ก่อน)" } };
  const expected = Number(input.expected);
  if (Number.isFinite(expected) && expected !== people.length)
    return { status: 409, body: { error: "audience_changed", message: `จำนวนผู้รับเปลี่ยนเป็น ${people.length} คน กรุณาตรวจอีกครั้งก่อนส่ง`, reachable: people.length } };
  const quota = await lineQuota(supabase, { fresh: true });
  if (quota?.limit != null && quota.used != null && quota.limit - quota.used < people.length)
    return { status: 400, body: { error: "quota", message: `โควตาเหลือ ${quota.limit - quota.used} ข้อความ ไม่พอส่งถึง ${people.length} คน` } };

  const { flex } = await flexOf(supabase, msg);
  const check = await notify.validateWithLine(supabase, [flex]);
  if (!check.ok) return { status: 400, body: { error: "invalid_message", message: `LINE ไม่รับข้อความนี้: ${check.error}` } };

  const r = await multicastLine(supabase, people.map((p) => p.line_id), [flex]);
  const entry = {
    at: new Date().toISOString(), by: adminId, segment: input.segment,
    label: segmentLabel(input.segment, input.days || 7), count: people.length, sent: r.sent, title: msg.title, reason: r.reason || null,
  };
  const all = [entry, ...(await history(supabase))].slice(0, 30);
  await supabase.from("app_config").upsert({ key: HISTORY_KEY, value: JSON.stringify(all) }, { onConflict: "key" });
  return { status: 200, body: { sent: r.sent, failed: r.failed, reason: r.reason || null } };
}

/** Test: the same card to one chosen person. */
async function test(supabase, input) {
  const { value: msg, error } = cleanMessage(input.message);
  if (error) return { status: 400, body: { error: "invalid_input", message: error } };
  const { data: p } = await supabase.from("profiles").select("line_id").eq("id", String(input.userId || "")).maybeSingle();
  if (!p?.line_id) return { status: 400, body: { error: "no_line", message: "เลือกผู้รับข้อความทดสอบก่อน" } };
  const { flex, text } = await flexOf(supabase, msg);
  const { pushLine } = require("./_line");
  let r = await pushLine(supabase, p.line_id, [flex]);
  if (!r.sent && r.reason === "bad_message") r = await pushLine(supabase, p.line_id, text);
  return { status: 200, body: { notify: r } };
}

module.exports = { SEGMENTS, cleanMessage, audience, send, test, history };
