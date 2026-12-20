/**
 * /api/admin — Admin dashboard API (POST { action, ...params })
 *
 * Auth: Authorization: Bearer <Supabase access token>; the user must have
 * profiles.is_admin = true. All data access uses the service-role client.
 *
 * Actions: stats, jobs.list, jobs.save, jobs.delete, jobs.claimLink,
 *          applications.list, applications.setStatus,
 *          users.list, users.setAdmin,
 *          employers.list, employers.review, jobs.review,
 *          theme.save, verifications.list, verifications.get, verifications.review,
 *          tickets.list, tickets.get, tickets.reply, tickets.setStatus
 */

const { getSupabase, sendJson } = require("./_db");

const { signedUrl, remove: removeImages } = require("./_identity");
const tickets = require("./_tickets");
const { APPLICATION_STATUSES, STATUS_LABEL, SITE_URL, lineToken, pushLine, lineQuota, changeApplicationStatus, isLineFriend } = require("./_line");
const notify = require("./_notify");
const broadcast = require("./_broadcast");
const claims = require("./_claims");
const { withVisibility } = require("./_visibility");

const ADMIN_GRANT_PHRASE = "ตั้งแอดมิน";
const ADMIN_REVOKE_PHRASE = "ถอนสิทธิ์";
const ADMIN_LOG_KEY = "admin_role_log";
async function readJsonConfig(supabase, key) {
  const { data } = await supabase.from("app_config").select("value").eq("key", key).maybeSingle();
  try { const v = JSON.parse(data?.value || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
}
const { sendEventToUser } = notify;

async function requireAdmin(req, supabase) {
  const match = (req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  if (!match) return { error: 401, code: "missing_token" };

  const { data, error } = await supabase.auth.getUser(match[1]).catch(() => ({ error: { status: 503 } }));
  if (error?.status === 503) return { error: 503, code: "service_unavailable" };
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
  if (job.salary_max > 1000000) return { error: "เงินเดือนสูงเกินจริง (ไม่เกิน 1,000,000 บาท/เดือน)" };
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
      case "tickets.list": { const r = await tickets.adminList(supabase, body); return sendJson(res, r.status, r.body); }
      case "tickets.get": { const r = await tickets.adminGet(supabase, body); return sendJson(res, r.status, r.body); }
      case "tickets.reply": { const r = await tickets.adminReply(supabase, auth.user.id, body); return sendJson(res, r.status, r.body); }
      case "tickets.setStatus": { const r = await tickets.adminSetStatus(supabase, body); return sendJson(res, r.status, r.body); }

      case "usage.stats": {
        // Visitors → job views → apply → applications, sources, top jobs (computed in the DB).
        const days = [7, 30].includes(Number(body.days)) ? Number(body.days) : 7;
        const { data, error } = await supabase.rpc("admin_usage_stats", { p_days: days });
        if (error) throw error;
        return sendJson(res, 200, data);
      }
      case "stats": {
        const count = async (table, filter) => {
          let q = supabase.from(table).select("*", { count: "exact", head: true });
          if (filter) q = filter(q);
          const { count: n, error } = await q;
          if (error) throw error;
          return n || 0;
        };
        const [jobs, applications, users, lineUsers, pending, employersPending, employersApproved, jobsPending, verificationsPending, ticketsOpen, adminsWithLine] = await Promise.all([
          count("jobs", (q) => q.eq("status", "published")),
          count("applications"),
          count("profiles"),
          count("profiles", (q) => q.not("line_id", "is", null)),
          count("applications", (q) => q.in("status", ["submitted", "กำลังพิจารณา"])),
          count("employers", (q) => q.eq("status", "pending")),
          count("employers", (q) => q.eq("status", "approved")),
          count("jobs", (q) => q.eq("status", "pending")),
          count("profiles", (q) => q.eq("verification_status", "pending")),
          count("tickets", (q) => q.eq("status", "open")),
          count("profiles", (q) => q.eq("is_admin", true).not("line_id", "is", null)),
        ]);
        // How long the oldest item in each queue has been waiting (ISO time, null when the queue is empty).
        const oldest = async (table, col, filter) => {
          const { data } = await filter(supabase.from(table).select(col)).order(col, { ascending: true }).limit(1);
          return data?.[0]?.[col] || null;
        };
        // New users / applications / tickets per day for the last 7 days (Thailand time).
        const DAY = 86400000, TZ = 7 * 3600000;
        const dayKey = (t) => new Date(new Date(t).getTime() + TZ).toISOString().slice(0, 10);
        const days = Array.from({ length: 7 }, (_, i) => dayKey(Date.now() - (6 - i) * DAY));
        const since = new Date(Date.now() - 7 * DAY).toISOString();
        const series = async (table, filter) => {
          let q = supabase.from(table).select("created_at").gte("created_at", since).limit(5000);
          if (filter) q = filter(q);
          const { data } = await q;
          const by = {}; for (const r of data || []) { const k = dayKey(r.created_at); by[k] = (by[k] || 0) + 1; }
          return days.map((d) => by[d] || 0);
        };
        // Things that go wrong quietly: jobs about to expire, applications no employer has answered.
        const nowIso = new Date().toISOString();
        const [expiringSoon, appsStale] = await Promise.all([
          count("jobs", (q) => q.eq("status", "published").gt("expires_at", nowIso).lt("expires_at", new Date(Date.now() + 3 * DAY).toISOString())),
          count("applications", (q) => q.in("status", ["submitted", "กำลังพิจารณา"]).lt("created_at", new Date(Date.now() - 3 * DAY).toISOString())),
        ]);
        const [wEmp, wJob, wVer, wTix, tUsers, tApps, tTix] = await Promise.all([
          oldest("employers", "created_at", (q) => q.eq("status", "pending")),
          oldest("jobs", "created_at", (q) => q.eq("status", "pending")),
          oldest("profiles", "verification_submitted_at", (q) => q.eq("verification_status", "pending")),
          oldest("tickets", "last_message_at", (q) => q.eq("status", "open")),
          series("profiles", (q) => q.not("line_id", "is", null)), series("applications"), series("tickets"),
        ]);
        return sendJson(res, 200, {
          waiting: { employers: wEmp, jobs: wJob, verifications: wVer, tickets: wTix },
          trend: { days, users: tUsers, applications: tApps, tickets: tTix },
          me: auth.profile.line_display_name || auth.profile.full_name || "Admin",
          jobs,
          applications,
          users,
          lineUsers,
          pending,
          employersPending,
          employersApproved,
          jobsPending,
          verificationsPending,
          ticketsOpen,
          adminsWithLine,
          expiringSoon,
          appsStale,
          lineQuota: await lineQuota(supabase),
        });
      }

      case "jobs.list": {
        const { data, error } = await supabase
          .from("jobs")
          .select("*")
          .order("created_at", { ascending: false });
        if (error) throw error;
        // Same visibility rule as the public list: the admin sees whether each job is really on the site, and why not.
        return sendJson(res, 200, { jobs: await claims.withClaims(supabase, await withVisibility(supabase, data)) });
      }

      case "jobs.save": {
        const { job, error: invalid } = parseJob(body.job || {});
        if (invalid) return sendJson(res, 400, { error: "invalid_input", message: invalid });
        const { contact, error: badContact } = claims.parseContact(body.job, job.location);
        if (badContact) return sendJson(res, 400, { error: "invalid_input", message: badContact });

        const id = str(body.job?.id, 60);
        const query = id
          ? supabase.from("jobs").update(job).eq("id", id)
          : supabase.from("jobs").insert({
              ...job,
              id: `job-${Date.now().toString(36)}${require("node:crypto").randomBytes(3).toString("hex")}`,
              status: "published", // platform-created jobs go live immediately
              published_at: new Date().toISOString(),
            });
        const { data, error } = await query.select().single();
        if (error) throw error;
        if (contact && !data.owner_id) await claims.saveContact(supabase, auth.user.id, data.id, contact);
        return sendJson(res, 200, { job: data });
      }

      // A one-time link for the shop to take over a job the admin posted for it.
      case "jobs.claimLink": {
        const link = await claims.createLink(supabase, str(body.id, 60));
        if (!link) return sendJson(res, 400, { error: "no_contact", message: "ใส่เบอร์ร้านในงานนี้ก่อน หรือร้านรับไปแล้ว" });
        return sendJson(res, 200, link);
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
          .eq("id", Number.isSafeInteger(Number(body.id)) ? Number(body.id) : -1)
          .maybeSingle();
        if (findErr) throw findErr;
        if (!app) return sendJson(res, 404, { error: "not_found" });

        const notify = await changeApplicationStatus(supabase, app, body.status);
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

      // ── LINE message templates (Flex): list · save · reset · test ──
      case "line.templates": {
        return sendJson(res, 200, { events: await notify.listTemplates(supabase) });
      }

      case "line.templates.save": {
        const key = String(body.key || "");
        const { value, error: invalid } = notify.cleanTemplate(key, body.template || {});
        if (invalid) return sendJson(res, 400, { error: "invalid_input", message: invalid });
        const { flex } = await notify.messagesFor(supabase, key, notify.EVENTS[key].sample, { template: value });
        const check = await notify.validateWithLine(supabase, [flex]);
        if (!check.ok) return sendJson(res, 400, { error: "invalid_message", message: `LINE ไม่รับข้อความนี้: ${check.error}` });
        return sendJson(res, 200, { template: await notify.saveTemplate(supabase, key, value) });
      }

      case "line.testRecipients": {
        // LINE users who can receive a test (added the OA as a friend). Profile lookups are free, no quota.
        const { data } = await supabase.from("profiles").select("id, line_id, line_display_name, line_picture_url, full_name").not("line_id", "is", null).order("updated_at", { ascending: false }).limit(40);
        const checked = await Promise.all((data || []).map(async (p) => ({ p, friend: await isLineFriend(supabase, p.line_id) })));
        return sendJson(res, 200, {
          users: checked.filter((x) => x.friend).map(({ p }) => ({ id: p.id, name: p.line_display_name || p.full_name || "ผู้ใช้ LINE", picture: p.line_picture_url || "" })),
        });
      }

      // ── Broadcast: one card to a group (segment) of LINE users ──
      case "line.audience": {
        const r = await broadcast.audience(supabase, body);
        if (r.error) return sendJson(res, 400, { error: "invalid_input", message: r.error });
        return sendJson(res, 200, r);
      }
      case "line.broadcast": { const r = await broadcast.send(supabase, auth.user.id, body); return sendJson(res, r.status, r.body); }
      case "line.broadcast.test": { const r = await broadcast.test(supabase, body); return sendJson(res, r.status, r.body); }
      case "line.broadcast.history": return sendJson(res, 200, { history: await broadcast.history(supabase) });

      case "line.templates.reset": {
        const key = String(body.key || "");
        if (!notify.EVENTS[key]) return sendJson(res, 400, { error: "invalid_input", message: "ไม่รู้จักข้อความนี้" });
        return sendJson(res, 200, { template: await notify.saveTemplate(supabase, key, null) });
      }

      case "line.templates.test": {
        // Sends the (possibly unsaved) template, with sample data, to the admin's own LINE. Uses 1 message of quota.
        const key = String(body.key || "");
        const { value, error: invalid } = notify.cleanTemplate(key, body.template || {});
        if (invalid) return sendJson(res, 400, { error: "invalid_input", message: invalid });
        // Goes to the LINE user the admin picked (admins sign in with email, so usually have no LINE of their own).
        const to = typeof body.userId === "string" && body.userId ? body.userId : auth.user.id;
        const { data: target } = await supabase.from("profiles").select("line_id").eq("id", to).maybeSingle();
        if (!target?.line_id) return sendJson(res, 400, { error: "no_line", message: "เลือกผู้รับที่เข้าสู่ระบบด้วย LINE ก่อน" });
        const r = await notify.sendEvent(supabase, key, target.line_id, notify.EVENTS[key].sample, { template: value, force: true });
        return sendJson(res, 200, { notify: r });
      }

      case "theme.save": {
        // Site-wide brand colour. Empty value resets to the default (#00BFFF).
        const color = str(body.color, 7);
        if (!color) {
          const { error } = await supabase.from("app_config").delete().eq("key", "theme_color");
          if (error) throw error;
          return sendJson(res, 200, { ok: true, color: "#00BFFF" });
        }
        if (!/^#[0-9a-fA-F]{6}$/.test(color)) return sendJson(res, 400, { error: "invalid_input", message: "สีต้องเป็นรูปแบบ #RRGGBB" });
        const { error } = await supabase
          .from("app_config")
          .upsert({ key: "theme_color", value: color.toLowerCase(), updated_by: auth.user.id }, { onConflict: "key" });
        if (error) throw error;
        return sendJson(res, 200, { ok: true, color: color.toLowerCase() });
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

      case "employers.list": {
        const { data, error } = await supabase
          .from("employers")
          .select("*")
          .order("created_at", { ascending: false });
        if (error) throw error;
        const ids = data.map((e) => e.owner_id);
        const { data: profiles } = ids.length
          ? await supabase.from("profiles").select("id, line_display_name, line_picture_url").in("id", ids)
          : { data: [] };
        const byId = Object.fromEntries((profiles || []).map((p) => [p.id, p]));
        return sendJson(res, 200, { employers: data.map((e) => ({ ...e, line_name: byId[e.owner_id]?.line_display_name || "", line_picture: byId[e.owner_id]?.line_picture_url || "" })) });
      }

      case "employers.review": {
        const status = body.status;
        if (!["approved", "suspended", "pending"].includes(status))
          return sendJson(res, 400, { error: "invalid_input", message: "สถานะไม่ถูกต้อง" });
        const empId = str(body.id, 60);
        const { data: before } = await supabase.from("employers").select("status").eq("id", empId).maybeSingle();
        const { data, error } = await supabase
          .from("employers")
          .update({
            status,
            review_note: str(body.note, 500),
            reviewed_by: auth.user.id,
            reviewed_at: new Date().toISOString(),
          })
          .eq("id", empId)
          .select()
          .maybeSingle();
        if (error) throw error;
        if (!data) return sendJson(res, 404, { error: "not_found" });
        // Approving a new shop also publishes the job(s) it sent with its registration: one approval, the job is live.
        // Only on the move INTO approved, so re-saving an approved shop never publishes later edits unreviewed.
        let published = [];
        if (status === "approved" && before?.status !== "approved") {
          const now = new Date();
          const { data: pub, error: pe } = await supabase.from("jobs")
            .update({ status: "published", review_note: "", published_at: now.toISOString(), expires_at: new Date(now.getTime() + 30 * 864e5).toISOString() })
            .eq("employer_id", data.id).eq("status", "pending").select("id, title");
          if (pe) throw pe;
          published = pub || [];
        }
        // One short LINE message per decision (free quota is 300/month, so keep it to decisions only).
        if (status === "approved")
          await sendEventToUser(supabase, "shop_approved", data.owner_id, {
            shop: data.company_name,
            next: published.length
              ? `งาน “${published[0].title}”${published.length > 1 ? ` และอีก ${published.length - 1} งาน` : ""} ขึ้นหน้าเว็บแล้ว รอรับผู้สมัครได้เลย`
              : "ลงประกาศหางานได้เลย",
          });
        else if (status === "suspended")
          await sendEventToUser(supabase, "shop_suspended", data.owner_id, { shop: data.company_name });
        // An employer that is not approved (suspended, or sent back to review) has no live jobs on the site.
        if (status !== "approved")
          await supabase.from("jobs").update({ status: "closed" }).eq("employer_id", data.id).in("status", ["pending", "published"]);
        return sendJson(res, 200, { employer: data, published });
      }

      // Rename a shop / change its province. Job cards copy the shop name, so they are updated too.
      case "employers.update": {
        const id = str(body.id, 60);
        const company_name = str(body.company_name, 120);
        const province = str(body.province, 40);
        if (company_name.length < 2) return sendJson(res, 400, { error: "invalid_input", message: "ชื่อร้านอย่างน้อย 2 ตัวอักษร" });
        if (!["นราธิวาส", "ยะลา", "ปัตตานี"].includes(province)) return sendJson(res, 400, { error: "invalid_input", message: "เลือกจังหวัด นราธิวาส ยะลา หรือปัตตานี" });
        const { data, error } = await supabase.from("employers").update({ company_name, province }).eq("id", id).select().maybeSingle();
        if (error) throw error;
        if (!data) return sendJson(res, 404, { error: "not_found" });
        await supabase.from("jobs").update({ company: company_name, logo: company_name.slice(0, 2).toUpperCase() }).eq("employer_id", id);
        return sendJson(res, 200, { employer: data });
      }

      case "jobs.review": {
        const id = str(body.id, 60);
        const { data: job } = await supabase.from("jobs").select("id, status, owner_id, employer_id").eq("id", id).maybeSingle();
        if (!job) return sendJson(res, 404, { error: "not_found" });
        if (body.decision === "approve" && job.employer_id) {
          const { data: emp } = await supabase.from("employers").select("status").eq("id", job.employer_id).maybeSingle();
          if (emp && emp.status !== "approved")
            return sendJson(res, 400, { error: "employer_not_approved", message: "อนุมัติร้านนี้ก่อน จึงจะเผยแพร่งานของร้านได้" });
        }
        let patch;
        if (body.decision === "approve") {
          const now = new Date();
          patch = {
            status: "published",
            review_note: "",
            published_at: now.toISOString(),
            expires_at: new Date(now.getTime() + 30 * 86400000).toISOString(),
          };
        } else if (body.decision === "reject") {
          patch = { status: "draft", review_note: str(body.note, 500) || "ไม่ผ่านการตรวจสอบ" };
        } else if (body.decision === "close") {
          patch = { status: "closed" };
        } else {
          return sendJson(res, 400, { error: "invalid_input" });
        }
        const { data, error } = await supabase.from("jobs").update(patch).eq("id", id).select().single();
        if (error) throw error;
        if (data.owner_id && body.decision === "approve")
          await sendEventToUser(supabase, "job_approved", data.owner_id, { job: data.title });
        else if (data.owner_id && body.decision === "reject")
          await sendEventToUser(supabase, "job_rejected", data.owner_id, { job: data.title, reason: data.review_note });
        return sendJson(res, 200, { job: (await withVisibility(supabase, [data]))[0] });
      }

      case "verifications.list": {
        const status = ["pending", "approved", "rejected"].includes(body.status) ? body.status : "pending";
        const { data, error } = await supabase
          .from("profiles")
          .select("id, full_name, line_display_name, phone, verification_status, verification_submitted_at, verified_at, verification_note")
          .eq("verification_status", status)
          .order("verification_submitted_at", { ascending: status === "pending" })
          .limit(100);
        if (error) throw error;
        return sendJson(res, 200, { verifications: data });
      }

      case "verifications.get": {
        // Short-lived links so the admin can look at both photos. Every view is logged.
        const { data: p, error } = await supabase
          .from("profiles")
          .select("id, full_name, phone, selfie_path, id_card_path, verification_status")
          .eq("id", str(body.id, 60))
          .maybeSingle();
        if (error) throw error;
        if (!p) return sendJson(res, 404, { error: "not_found" });
        console.log(`[audit] admin ${auth.user.id} viewed verification of ${p.id}`);
        return sendJson(res, 200, {
          name: p.full_name,
          phone: p.phone,
          status: p.verification_status,
          selfieUrl: await signedUrl(supabase, p.selfie_path, 300),
          idCardUrl: await signedUrl(supabase, p.id_card_path, 300),
        });
      }

      case "verifications.review": {
        const id = str(body.id, 60);
        const { data: p, error: findErr } = await supabase
          .from("profiles")
          .select("id, verification_status, selfie_path, id_card_path")
          .eq("id", id)
          .maybeSingle();
        if (findErr) throw findErr;
        if (!p) return sendJson(res, 404, { error: "not_found" });
        if (p.verification_status !== "pending") return sendJson(res, 409, { error: "not_pending", message: "รายการนี้ถูกตรวจไปแล้ว" });

        const approve = body.decision === "approve";
        if (!approve && body.decision !== "reject") return sendJson(res, 400, { error: "invalid_input" });
        const note = approve ? "" : str(body.note, 500) || "ข้อมูลไม่ชัดเจน กรุณาส่งใหม่";

        // Data minimisation: the ID card image is erased as soon as it has been checked.
        // A rejected applicant also loses the selfie so they re-submit a fresh set.
        await removeImages(supabase, approve ? [p.id_card_path] : [p.id_card_path, p.selfie_path]);
        const { error } = await supabase
          .from("profiles")
          .update({
            verification_status: approve ? "approved" : "rejected",
            verification_note: note,
            verified_at: approve ? new Date().toISOString() : null,
            verified_by: auth.user.id,
            id_card_path: null,
            selfie_path: approve ? p.selfie_path : null,
          })
          .eq("id", id);
        if (error) throw error;

        const notify = await sendEventToUser(supabase, approve ? "verify_approved" : "verify_rejected", id, { reason: note });
        return sendJson(res, 200, { ok: true, notify });
      }

      case "users.list": {
        const PAGE_SIZE = 10;
        const page = Math.max(0, Number.parseInt(body.page, 10) || 0);
        let q = supabase
          .from("profiles")
          .select("id, full_name, line_display_name, line_picture_url, phone, email, is_admin, line_id, created_at, role, verification_status", { count: "exact" })
          .order("created_at", { ascending: false })
          .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);
        if (body.lineOnly) q = q.not("line_id", "is", null); // hide anonymous visitors
        const term = String(body.q || "").trim().slice(0, 60).replace(/[%,()*\\]/g, " ").trim();
        if (term) {
          const like = `%${term}%`;
          q = q.or(`full_name.ilike.${like},line_display_name.ilike.${like},phone.ilike.${like},email.ilike.${like}`);
        }
        const { data, error, count } = await q;
        if (error) throw error;
        return sendJson(res, 200, { users: data, total: count || 0, page, pageSize: PAGE_SIZE });
      }

      // Admin rights open everything (all users' phones and ID cards, jobs, LINE to everyone, other admins),
      // so a change needs the typed phrase from the confirm dialog, a real signed-in person as target,
      // never the caller and never the last admin; every change is logged.
      case "users.setAdmin": {
        const make = body.isAdmin === true;
        const phrase = make ? ADMIN_GRANT_PHRASE : ADMIN_REVOKE_PHRASE;
        if (String(body.confirm || "").trim() !== phrase)
          return sendJson(res, 400, { error: "confirm_required", message: `พิมพ์คำว่า “${phrase}” เพื่อยืนยัน` });
        const targetId = str(body.id, 60);
        if (targetId === auth.user.id)
          return sendJson(res, 400, { error: "invalid_input", message: "ไม่สามารถเปลี่ยนสิทธิ์ของตัวเองได้" });
        const { data: target } = await supabase.from("profiles")
          .select("id, is_admin, line_id, email, line_display_name, full_name").eq("id", targetId).maybeSingle();
        if (!target) return sendJson(res, 404, { error: "not_found", message: "ไม่พบผู้ใช้" });
        if (make && !target.line_id && !target.email)
          return sendJson(res, 400, { error: "invalid_input", message: "ตั้งเป็นแอดมินได้เฉพาะผู้ใช้ที่ล็อกอินแล้ว" });
        if (target.is_admin === make) return sendJson(res, 200, { ok: true, unchanged: true });
        if (!make) {
          const { count } = await supabase.from("profiles").select("id", { count: "exact", head: true }).eq("is_admin", true);
          if ((count || 0) <= 1) return sendJson(res, 400, { error: "last_admin", message: "ต้องมีแอดมินอย่างน้อย 1 คน" });
        }
        const { error } = await supabase.from("profiles").update({ is_admin: make }).eq("id", targetId);
        if (error) throw error;
        const name = target.line_display_name || target.full_name || target.email || "ผู้ใช้";
        const log = await readJsonConfig(supabase, ADMIN_LOG_KEY);
        log.unshift({ at: new Date().toISOString(), by: auth.user.id, byName: auth.profile?.line_display_name || auth.profile?.full_name || auth.user.email || "", target: targetId, targetName: name, make });
        await supabase.from("app_config").upsert({ key: ADMIN_LOG_KEY, value: JSON.stringify(log.slice(0, 100)), updated_by: auth.user.id }, { onConflict: "key" });
        console.warn("[admin] role change", { by: auth.user.id, target: targetId, make });
        return sendJson(res, 200, { ok: true });
      }

      case "users.adminLog":
        return sendJson(res, 200, { log: (await readJsonConfig(supabase, ADMIN_LOG_KEY)).slice(0, 30) });

      default:
        return sendJson(res, 400, { error: "unknown_action" });
    }
  } catch (err) {
    console.error("[admin]", body.action, err.message);
    return sendJson(res, 500, { error: "server_error", message: err.message });
  }
};
