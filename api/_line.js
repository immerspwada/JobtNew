/** Shared LINE + application-status helpers for /api/admin and /api/employer. */
const SITE_URL = (process.env.SITE_URL || "https://jobt-new.vercel.app").replace(/\/$/, "");
const APPLICATION_STATUSES = ["submitted", "reviewed", "interview", "accepted", "rejected"];


const STATUS_LABEL = {
  submitted: "กำลังพิจารณา",
  reviewed: "ผ่านการคัดเลือก",
  interview: "นัดสัมภาษณ์",
  accepted: "ได้รับการตอบรับ",
  rejected: "ไม่ผ่านการคัดเลือก",
};

const STATUS_NOTE = {
  reviewed: "ยินดีด้วย คุณผ่านการคัดเลือกเบื้องต้น",
  interview: "นายจ้างต้องการนัดสัมภาษณ์ จะติดต่อกลับทางเบอร์โทรที่คุณให้ไว้",
  accepted: "ยินดีด้วย คุณได้รับการตอบรับเข้าทำงาน",
  rejected: "ขอบคุณที่สนใจสมัครงานกับเรา ครั้งนี้ยังไม่ผ่านการคัดเลือก",
};

async function lineToken(supabase) {
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "line_messaging_token")
    .maybeSingle();
  return data?.value || process.env.LINE_MESSAGING_TOKEN || "";
}

const LINE_TIMEOUT_MS = 5000;
async function lineFetch(url, init = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), LINE_TIMEOUT_MS);
  try { return await fetch(url, { ...init, signal: ctl.signal }); } finally { clearTimeout(timer); }
}

/** Why a push failed, in words the admin/employer can act on. */
const PUSH_REASON = { 400: "not_friend", 401: "bad_token", 403: "forbidden", 429: "quota" };

/**
 * Push a message through the LINE Messaging API: a string (sent as text) or an array of LINE message
 * objects (e.g. Flex). Never throws. A refused message body gives reason "bad_message".
 * One retry on a network error or LINE 5xx, with the same X-Line-Retry-Key so LINE never delivers it twice.
 */
async function pushLine(supabase, to, message) {
  const token = await lineToken(supabase);
  if (!token) return { sent: false, reason: "no_token" };
  const retryKey = require("node:crypto").randomUUID();
  const messages = Array.isArray(message) ? message : [{ type: "text", text: String(message).slice(0, 4900) }];
  const body = JSON.stringify({ to, messages });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await lineFetch("https://api.line.me/v2/bot/message/push", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Line-Retry-Key": retryKey },
        body,
      });
      if (res.ok || res.status === 409) return { sent: true }; // 409 = this retry key was already accepted
      if (res.status >= 500 && attempt === 0) continue;
      const err = await res.json().catch(() => ({}));
      console.error("[line] push failed", res.status, err.message, JSON.stringify(err.details || []).slice(0, 300));
      // 400 is also how LINE refuses a malformed message — tell that apart from "not a friend".
      if (res.status === 400 && /messages\[/.test(`${err.message} ${JSON.stringify(err.details || [])}`)) return { sent: false, reason: "bad_message" };
      return { sent: false, reason: PUSH_REASON[res.status] || "rejected" };
    } catch (err) {
      if (attempt === 0 && err.name !== "AbortError") continue; // a quick blip is retried; a 5 s hang is not (Vercel time limit)
      console.error("[line] push error", err.message);
      return { sent: false, reason: "network" };
    }
  }
  return { sent: false, reason: "network" };
}

/**
 * Send the same messages to many LINE users (multicast, max 500 per call). Never throws.
 * Returns { sent: number of recipients accepted, failed, reason? }. Each recipient uses 1 message of quota.
 */
async function multicastLine(supabase, ids, messages) {
  const token = await lineToken(supabase);
  if (!token) return { sent: 0, failed: ids.length, reason: "no_token" };
  let sent = 0, failed = 0, reason;
  for (let i = 0; i < ids.length; i += 500) {
    const to = ids.slice(i, i + 500);
    const retryKey = require("node:crypto").randomUUID();
    let ok = false;
    for (let attempt = 0; attempt < 2 && !ok; attempt++) {
      try {
        const res = await lineFetch("https://api.line.me/v2/bot/message/multicast", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-Line-Retry-Key": retryKey },
          body: JSON.stringify({ to, messages }),
        });
        if (res.ok || res.status === 409) { ok = true; break; }
        if (res.status >= 500 && attempt === 0) continue;
        const err = await res.json().catch(() => ({}));
        console.error("[line] multicast failed", res.status, err.message);
        reason = PUSH_REASON[res.status] || "rejected";
        break;
      } catch (err) {
        if (attempt === 0 && err.name !== "AbortError") continue;
        reason = "network";
        break;
      }
    }
    if (ok) sent += to.length; else { failed += ids.length - i; break; } // stop: the rest would fail the same way
  }
  quotaCache.at = 0; // the quota just changed
  return { sent, failed, reason };
}

// The quota rarely changes and the admin overview refreshes every minute: ask LINE at most every 5 minutes.
let quotaCache = { at: 0, value: null };
async function lineQuota(supabase, { fresh = false } = {}) {
  if (!fresh && Date.now() - quotaCache.at < 300000) return quotaCache.value;
  const token = await lineToken(supabase);
  if (!token) return null;
  try {
    const headers = { Authorization: `Bearer ${token}` };
    const [q, c] = await Promise.all([
      lineFetch("https://api.line.me/v2/bot/message/quota", { headers }),
      lineFetch("https://api.line.me/v2/bot/message/quota/consumption", { headers }),
    ]);
    if (!q.ok || !c.ok) return { limit: null, used: null, error: q.status === 401 ? "bad_token" : "unavailable" };
    const [qj, cj] = await Promise.all([q.json(), c.json()]);
    quotaCache = { at: Date.now(), value: { limit: qj.type === "limited" ? qj.value : null, used: cj.totalUsage ?? null } };
    return quotaCache.value;
  } catch {
    return null;
  }
}

let liffIdCache = null;
/** The LIFF app id (DB first, like /runtime-config), cached per function instance. "" when not set. */
async function liffIdOf(supabase) {
  if (liffIdCache !== null) return liffIdCache;
  try {
    const { data } = await supabase.from("app_config").select("value").eq("key", "liff_id").maybeSingle();
    liffIdCache = String(data?.value || process.env.LIFF_ID || "").trim();
  } catch {
    liffIdCache = String(process.env.LIFF_ID || "").trim();
  }
  return liffIdCache;
}

/**
 * A link to one of our pages, as the LIFF app: tapped in LINE it opens inside LINE, already logged in,
 * instead of LINE's plain in-app browser (where the visitor would have to log in again).
 * The LIFF endpoint is the site root with the "concat" link pattern, so /employer → liff.line.me/<id>/employer.
 * Other sites' links, and everything when no LIFF id is set, are left as they are.
 */
function inLine(url, liffId) {
  if (!liffId || typeof url !== "string" || !url.startsWith(SITE_URL)) return url;
  const rest = url.slice(SITE_URL.length);
  if (rest && !/^[/?#]/.test(rest)) return url; // e.g. https://jobt-new.vercel.app.evil.com
  return `https://liff.line.me/${liffId}${rest === "/" ? "" : rest}`;
}

const LINE_OA_ADD_URL = process.env.LINE_OA_ADD_URL || "https://line.me/R/ti/p/@065dwirp";

/**
 * Can the OA push to this LINE user? Only people who added the OA as a friend receive messages.
 * true / false, or null when it can't be told (no token, LINE down). Never throws.
 */
async function isLineFriend(supabase, lineId) {
  if (!lineId) return null;
  const token = await lineToken(supabase);
  if (!token) return null;
  try {
    const res = await lineFetch(`https://api.line.me/v2/bot/profile/${encodeURIComponent(lineId)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 200) return true;
    if (res.status === 404) return false;
    return null;
  } catch {
    return null;
  }
}

/** Change an application's status and notify the applicant on LINE (only on a real change). */
async function changeApplicationStatus(supabase, app, status) {
  const previous = STATUS_LABEL[app.status] ? app.status : "submitted";
  const { error } = await supabase.from("applications").update({ status }).eq("id", app.id);
  if (error) throw error;

  let notify = { sent: false, reason: "unchanged" };
  if (status !== previous && STATUS_NOTE[status]) {
    const [{ data: profile }, { data: job }] = await Promise.all([
      supabase.from("profiles").select("line_id").eq("id", app.user_id).maybeSingle(),
      supabase.from("jobs").select("title, company").eq("id", app.job_id).maybeSingle(),
    ]);
    notify = await require("./_notify").sendEvent(supabase, "app_status", profile?.line_id, {
      job: job?.title || "-", company: job?.company || "-", status: STATUS_LABEL[status], statusKey: status, note: STATUS_NOTE[status],
    });
  }
  return notify;
}


/** Push a text message to a user (by profile id) if they have LINE linked. Never throws. */
async function notifyUser(supabase, userId, text) {
  const { data } = await supabase.from("profiles").select("line_id").eq("id", userId).maybeSingle();
  if (!data?.line_id) return { sent: false, reason: "no_line" };
  return pushLine(supabase, data.line_id, text);
}

module.exports = { liffIdOf, inLine, multicastLine, LINE_OA_ADD_URL, isLineFriend, SITE_URL, notifyUser, APPLICATION_STATUSES, STATUS_LABEL, STATUS_NOTE, lineToken, pushLine, lineQuota, changeApplicationStatus };
