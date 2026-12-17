/**
 * /api/admin — Admin dashboard API (POST { action, ...params })
 *
 * Auth: Authorization: Bearer <Supabase access token>; the user must have
 * profiles.is_admin = true. All data access uses the service-role client.
 *
 * Actions: stats, jobs.list, jobs.save, jobs.delete,
 *          applications.list, applications.setStatus,
 *          users.list, users.setAdmin
 */

const { getSupabase, sendJson } = require("./_db");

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

async function requireAdmin(req, supabase) {
  const match = (req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  if (!match) return { error: 401, code: "missing_token" };

  const { data, error } = await supabase.auth.getUser(match[1]);
  if (error || !data?.user) return { error: 401, code: "invalid_token" };

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_admin, line_display_name, full_name")
    .eq("id", data.user.id)
    .maybeSingle();
  if (!profile?.is_admin) return { error: 403, code: "not_admin" };

  return { user: data.user, profile };
}

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v) =>
  (Array.isArray(v) ? v : typeof v === "string" ? v.split("\n") : [])
    .map((x) => String(x).trim())
    .filter(Boolean)
    .slice(0, 30);

function parseJob(input) {
  const job = {
    title: str(input.title, 120),
    company: str(input.company, 120),
    logo: str(input.logo, 4) || str(input.company, 2).toUpperCase(),
    salary: str(input.salary, 80),
    salary_min: Number.parseInt(input.salary_min, 10),
    salary_max: Number.parseInt(input.salary_max, 10),
    location: str(input.location, 120),
    mode: str(input.mode, 40),
    category: str(input.category, 60),
    tags: list(input.tags),
    description: str(input.description, 4000),
    requirements: list(input.requirements),
  };

  const missing = ["title", "company", "salary", "location", "mode", "category", "description"].filter(
    (k) => !job[k]
  );
  if (missing.length) return { error: `กรอกข้อมูลไม่ครบ: ${missing.join(", ")}` };
  if (!Number.isInteger(job.salary_min) || job.salary_min < 0) return { error: "เงินเดือนต่ำสุดไม่ถูกต้อง" };
  if (!Number.isInteger(job.salary_max) || job.salary_max < job.salary_min)
    return { error: "เงินเดือนสูงสุดต้องไม่น้อยกว่าต่ำสุด" };
  return { job };
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return sendJson(res, 405, { error: "method_not_allowed" });

  const supabase = getSupabase();
  if (!supabase) return sendJson(res, 503, { error: "service_unavailable" });

  const auth = await requireAdmin(req, supabase);
  if (auth.error) return sendJson(res, auth.error, { error: auth.code });

  const body = req.body || {};

  try {
    switch (body.action) {
      case "stats": {
        const count = async (table, filter) => {
          let q = supabase.from(table).select("*", { count: "exact", head: true });
          if (filter) q = filter(q);
          const { count: n, error } = await q;
          if (error) throw error;
          return n || 0;
        };
        const [jobs, applications, users, lineUsers, pending] = await Promise.all([
          count("jobs"),
          count("applications"),
          count("profiles"),
          count("profiles", (q) => q.not("line_id", "is", null)),
          count("applications", (q) => q.in("status", ["submitted", "กำลังพิจารณา"])),
        ]);
        return sendJson(res, 200, {
          me: auth.profile.line_display_name || auth.profile.full_name || "Admin",
          jobs,
          applications,
          users,
          lineUsers,
          pending,
          lineQuota: await lineQuota(supabase),
        });
      }

      case "jobs.list": {
        const { data, error } = await supabase
          .from("jobs")
          .select("*")
          .order("created_at", { ascending: false });
        if (error) throw error;
        return sendJson(res, 200, { jobs: data });
      }

      case "jobs.save": {
        const { job, error: invalid } = parseJob(body.job || {});
        if (invalid) return sendJson(res, 400, { error: "invalid_input", message: invalid });

        const id = str(body.job?.id, 60);
        const query = id
          ? supabase.from("jobs").update(job).eq("id", id)
          : supabase.from("jobs").insert({
              ...job,
              id: `job-${Date.now().toString(36)}`,
              status: "published", // platform-created jobs go live immediately
              published_at: new Date().toISOString(),
            });
        const { data, error } = await query.select().single();
        if (error) throw error;
        return sendJson(res, 200, { job: data });
      }

      case "jobs.delete": {
        const id = str(body.id, 60);
        if (!id) return sendJson(res, 400, { error: "invalid_input" });
        const { error } = await supabase.from("jobs").delete().eq("id", id);
        if (error) throw error;
        return sendJson(res, 200, { ok: true });
      }

      case "applications.list": {
        const { data, error } = await supabase
          .from("applications")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500);
        if (error) throw error;

        const jobIds = [...new Set(data.map((a) => a.job_id))];
        const userIds = [...new Set(data.map((a) => a.user_id))];
        const [{ data: jobs }, { data: profiles }] = await Promise.all([
          supabase.from("jobs").select("id, title, company").in("id", jobIds),
          supabase
            .from("profiles")
            .select("id, full_name, line_display_name, line_picture_url, phone, email")
            .in("id", userIds),
        ]);
        const jobMap = Object.fromEntries((jobs || []).map((j) => [j.id, j]));
        const userMap = Object.fromEntries((profiles || []).map((p) => [p.id, p]));

        return sendJson(res, 200, {
          applications: data.map((a) => ({
            ...a,
            job: jobMap[a.job_id] || null,
            applicant: userMap[a.user_id] || null,
          })),
        });
      }

      case "applications.setStatus": {
        if (!APPLICATION_STATUSES.includes(body.status))
          return sendJson(res, 400, { error: "invalid_input", message: "สถานะไม่ถูกต้อง" });

        const { data: app, error: findErr } = await supabase
          .from("applications")
          .select("id, status, user_id, job_id")
          .eq("id", body.id)
          .maybeSingle();
        if (findErr) throw findErr;
        if (!app) return sendJson(res, 404, { error: "not_found" });

        const previous = STATUS_LABEL[app.status] ? app.status : "submitted";
        const { error } = await supabase
          .from("applications")
          .update({ status: body.status })
          .eq("id", body.id);
        if (error) throw error;

        // Notify the applicant on LINE only when the status really changed to a notifiable one.
        let notify = { sent: false, reason: "unchanged" };
        if (body.status !== previous && STATUS_NOTE[body.status]) {
          const [{ data: profile }, { data: job }] = await Promise.all([
            supabase.from("profiles").select("line_id").eq("id", app.user_id).maybeSingle(),
            supabase.from("jobs").select("title, company").eq("id", app.job_id).maybeSingle(),
          ]);
          if (!profile?.line_id) {
            notify = { sent: false, reason: "no_line" };
          } else {
            notify = await pushLine(
              supabase,
              profile.line_id,
              `🔔 อัปเดตใบสมัครงาน\nตำแหน่ง: ${job?.title || "-"}\nบริษัท: ${job?.company || "-"}\nสถานะ: ${STATUS_LABEL[body.status]}\n\n${STATUS_NOTE[body.status]}`
            );
          }
        }
        return sendJson(res, 200, { ok: true, notify });
      }

      case "line.status": {
        const token = await lineToken(supabase);
        if (!token) return sendJson(res, 200, { configured: false });
        try {
          const r = await fetch("https://api.line.me/v2/bot/info", { headers: { Authorization: `Bearer ${token}` } });
          if (!r.ok) return sendJson(res, 200, { configured: true, valid: false });
          const info = await r.json();
          return sendJson(res, 200, { configured: true, valid: true, name: info.displayName, basicId: info.basicId });
        } catch {
          return sendJson(res, 200, { configured: true, valid: null });
        }
      }

      case "line.saveToken": {
        const token = str(body.token, 500);
        if (!/^[A-Za-z0-9+/=]{100,400}$/.test(token))
          return sendJson(res, 400, { error: "invalid_input", message: "รูปแบบ token ไม่ถูกต้อง (ต้องเป็น Channel access token แบบ long-lived)" });

        const r = await fetch("https://api.line.me/v2/bot/info", { headers: { Authorization: `Bearer ${token}` } });
        if (!r.ok)
          return sendJson(res, 400, { error: "invalid_token", message: "LINE ไม่ยอมรับ token นี้ ตรวจสอบว่าคัดลอกครบและเป็นของช่อง Messaging API" });
        const info = await r.json();

        const { error } = await supabase
          .from("app_config")
          .upsert({ key: "line_messaging_token", value: token, updated_by: auth.user.id }, { onConflict: "key" });
        if (error) throw error;
        return sendJson(res, 200, { ok: true, name: info.displayName, basicId: info.basicId });
      }

      case "users.list": {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, full_name, line_display_name, line_picture_url, phone, email, is_admin, line_id, created_at")
          .order("created_at", { ascending: false })
          .limit(500);
        if (error) throw error;
        return sendJson(res, 200, { users: data });
      }

      case "users.setAdmin": {
        if (body.id === auth.user.id)
          return sendJson(res, 400, { error: "invalid_input", message: "ไม่สามารถเปลี่ยนสิทธิ์ของตัวเองได้" });
        const { error } = await supabase
          .from("profiles")
          .update({ is_admin: Boolean(body.isAdmin) })
          .eq("id", body.id);
        if (error) throw error;
        return sendJson(res, 200, { ok: true });
      }

      default:
        return sendJson(res, 400, { error: "unknown_action" });
    }
  } catch (err) {
    console.error("[admin]", body.action, err.message);
    return sendJson(res, 500, { error: "server_error", message: err.message });
  }
};
