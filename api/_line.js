/** Shared LINE + application-status helpers for /api/admin and /api/employer. */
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

/** Push a text message through the LINE Messaging API. Never throws. */
async function pushLine(supabase, to, text) {
  const token = await lineToken(supabase);
  if (!token) return { sent: false, reason: "no_token" };
  try {
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ to, messages: [{ type: "text", text }] }),
    });
    if (res.ok) return { sent: true };
    const body = await res.json().catch(() => ({}));
    console.error("[admin] LINE push failed", res.status, body.message);
    return { sent: false, reason: res.status === 429 ? "quota" : "rejected" };
  } catch (err) {
    console.error("[admin] LINE push error", err.message);
    return { sent: false, reason: "network" };
  }
}

async function lineQuota(supabase) {
  const token = await lineToken(supabase);
  if (!token) return null;
  try {
    const headers = { Authorization: `Bearer ${token}` };
    const [q, c] = await Promise.all([
      fetch("https://api.line.me/v2/bot/message/quota", { headers }).then((r) => r.json()),
      fetch("https://api.line.me/v2/bot/message/quota/consumption", { headers }).then((r) => r.json()),
    ]);
    return { limit: q.type === "limited" ? q.value : null, used: c.totalUsage ?? null };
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
    notify = profile?.line_id
      ? await pushLine(
          supabase,
          profile.line_id,
          `🔔 อัปเดตใบสมัครงาน\nตำแหน่ง: ${job?.title || "-"}\nบริษัท: ${job?.company || "-"}\nสถานะ: ${STATUS_LABEL[status]}\n\n${STATUS_NOTE[status]}`
        )
      : { sent: false, reason: "no_line" };
  }
  return notify;
}

const SITE_URL = (process.env.SITE_URL || "https://jobt-new.vercel.app").replace(/\/$/, "");

/** Push a text message to a user (by profile id) if they have LINE linked. Never throws. */
async function notifyUser(supabase, userId, text) {
  const { data } = await supabase.from("profiles").select("line_id").eq("id", userId).maybeSingle();
  if (!data?.line_id) return { sent: false, reason: "no_line" };
  return pushLine(supabase, data.line_id, text);
}

module.exports = { SITE_URL, notifyUser, APPLICATION_STATUSES, STATUS_LABEL, STATUS_NOTE, lineToken, pushLine, lineQuota, changeApplicationStatus };
