/**
 * /api/employer — Employer portal API (POST { action, ...params })
 *
 * Auth: Bearer <Supabase access token> of a real (non-anonymous) user.
 * All data access uses the service-role client, so every query here is scoped to the caller.
 *
 * Actions: me, claim.info, claim (take over a job the admin posted for this shop), register, employer.update, employer.image.add/remove/logo (logo + shop photos, max 3), jobs.list, jobs.save, jobs.close,
 *          applications.list, applications.setStatus
 *
 * Rules: an employer must be approved by an admin before posting; every new or edited job goes to
 * "pending" until an admin publishes it; employers close jobs, they never delete them.
 */

const { getSupabase, sendJson } = require("./_db");
const { APPLICATION_STATUSES, changeApplicationStatus, isLineFriend, LINE_OA_ADD_URL } = require("./_line");
const { withVisibility } = require("./_visibility");
const { signedUrls, decodeJpeg } = require("./_identity");
const claims = require("./_claims");
const crypto = require("node:crypto");

const MEDIA_BUCKET = "employer-media";
const MAX_IMAGES = 3;
const mediaPath = (url, uid) => {
  const i = String(url || "").indexOf(`/${MEDIA_BUCKET}/`);
  const p = i < 0 ? "" : url.slice(i + MEDIA_BUCKET.length + 2).split("?")[0];
  return p.startsWith(`${uid}/`) && !p.includes("..") ? p : "";
};

const PROVINCES = ["นราธิวาส", "ยะลา", "ปัตตานี"];
const MAX_ACTIVE_JOBS = 10;

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const list = (v) =>
  (Array.isArray(v) ? v : typeof v === "string" ? v.split("\n") : [])
    .map((x) => String(x).trim())
    .filter(Boolean)
    .slice(0, 30);
const digits = (v) => String(v || "").replace(/\D/g, "");
const newJobId = () => `job-${Date.now().toString(36)}${crypto.randomBytes(3).toString("hex")}`;
// "Active" = takes a slot: waiting for review, or published and not yet expired.
async function activeJobCount(supabase, uid, exceptId = "") {
  const { data } = await supabase.from("jobs").select("id, status, expires_at").eq("owner_id", uid).in("status", ["pending", "published"]);
  const now = Date.now();
  return (data || []).filter((j) => j.id !== exceptId && (j.status === "pending" || !j.expires_at || new Date(j.expires_at).getTime() > now)).length;
}

async function requireUser(req, supabase) {
  const match = (req.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  if (!match) return { error: 401, code: "missing_token" };
  // A slow or unreachable auth server must give a clean 503, not crash the function.
  const { data, error } = await supabase.auth.getUser(match[1]).catch(() => ({ error: { status: 503 } }));
  if (error?.status === 503) return { error: 503, code: "service_unavailable" };
  if (error || !data?.user) return { error: 401, code: "invalid_token" };
  if (data.user.is_anonymous) return { error: 403, code: "login_required" };
  return { user: data.user };
}

function parseJob(input, employer) {
  const job = {
    title: str(input.title, 120),
    company: employer.company_name,
    logo: employer.company_name.slice(0, 2).toUpperCase(),
    salary: "",
    salary_min: Number.parseInt(input.salary_min, 10),
    salary_max: Number.parseInt(input.salary_max, 10),
    location: "",
    mode: str(input.mode, 40),
    category: str(input.category, 60),
    tags: list(input.tags),
    description: str(input.description, 4000),
    requirements: list(input.requirements),
  };
  const province = str(input.province, 40);
  const district = str(input.district, 80);
  if (!PROVINCES.includes(province)) return { error: "เลือกจังหวัดที่ทำงาน (นราธิวาส ยะลา หรือปัตตานี)" };
  job.location = district ? `${district}, ${province}` : province;

  const EMPLOYMENT = ["ประจำ", "พาร์ทไทม์", "สัญญาจ้าง"];
  const employment = str(input.employment, 20);
  if (employment && !EMPLOYMENT.includes(employment)) return { error: "ประเภทการจ้างไม่ถูกต้อง" };
  job.tags = [employment, ...job.tags.filter((t) => !EMPLOYMENT.includes(t))].filter(Boolean).slice(0, 10);

  const missing = [["title", "ตำแหน่งงาน"], ["mode", "รูปแบบงาน"], ["category", "หมวดหมู่"], ["description", "รายละเอียดงาน"]]
    .filter(([k]) => !job[k])
    .map(([, label]) => label);
  if (missing.length) return { error: `กรอกข้อมูลไม่ครบ: ${missing.join(", ")}` };
  if (!Number.isInteger(job.salary_min) || job.salary_min < 0) return { error: "เงินเดือนต่ำสุดไม่ถูกต้อง" };
  if (job.salary_max > 1000000) return { error: "เงินเดือนสูงเกินจริง (ไม่เกิน 1,000,000 บาท/เดือน)" };
  if (!Number.isInteger(job.salary_max) || job.salary_max < job.salary_min)
    return { error: "เงินเดือนสูงสุดต้องไม่น้อยกว่าต่ำสุด" };

  // The display text is generated so it can never disagree with the numbers used by the salary filter.
  const fmt = (n) => n.toLocaleString("en-US");
  job.salary = job.salary_max === job.salary_min ? `${fmt(job.salary_min)} บาท/เดือน` : `${fmt(job.salary_min)} - ${fmt(job.salary_max)} บาท/เดือน`;
  return { job };
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return sendJson(res, 405, { error: "method_not_allowed" });

  const supabase = getSupabase();
  if (!supabase) return sendJson(res, 503, { error: "service_unavailable" });

  const auth = await requireUser(req, supabase);
  if (auth.error) return sendJson(res, auth.error, { error: auth.code });
  const uid = auth.user.id;
  const body = req.body || {};

  try {
    const { data: employer } = await supabase.from("employers").select("*").eq("owner_id", uid).maybeSingle();

    if (body.action === "me") {
      const { data: profile } = await supabase
        .from("profiles")
        .select("line_display_name, full_name, line_picture_url, line_id")
        .eq("id", uid)
        .maybeSingle();
      const lineFriend = await isLineFriend(supabase, profile?.line_id);
      if (profile) delete profile.line_id;
      return sendJson(res, 200, { profile: profile || {}, employer: employer || null, lineFriend, lineAddUrl: LINE_OA_ADD_URL });
    }

    if (body.action === "claim.info") { const r = await claims.info(supabase, uid, body.token); return sendJson(res, r.status, r.body); }
    if (body.action === "claim") { const r = await claims.claim(supabase, uid, body.token, body.last4); return sendJson(res, r.status, r.body); }

    if (body.action === "register") {
      if (employer) return sendJson(res, 409, { error: "already_registered", message: "คุณลงทะเบียนนายจ้างแล้ว" });
      const row = {
        owner_id: uid,
        company_name: str(body.company_name, 120),
        contact_name: str(body.contact_name, 120),
        phone: digits(body.phone),
        province: str(body.province, 40),
        description: str(body.description, 1000),
      };
      if (row.company_name.length < 2) return sendJson(res, 400, { error: "invalid_input", message: "กรอกชื่อร้าน/บริษัท" });
      if (!/^[0-9]{9,10}$/.test(row.phone)) return sendJson(res, 400, { error: "invalid_input", message: "เบอร์โทรไม่ถูกต้อง" });
      if (!PROVINCES.includes(row.province)) return sendJson(res, 400, { error: "invalid_input", message: "เลือกจังหวัด" });

      // The first job comes with the registration, so one admin approval puts the shop AND its job on the site.
      // (Without it, a new employer thought registering the shop was posting a job.) It is checked before
      // anything is saved, so a bad job never leaves a half-made shop behind.
      let firstJob = null;
      if (body.job) {
        const { job, error: invalid } = parseJob({ ...body.job, province: row.province }, row);
        if (invalid) return sendJson(res, 400, { error: "invalid_input", message: invalid });
        firstJob = job;
      }

      const { data, error } = await supabase.from("employers").insert(row).select().single();
      if (error?.code === "23505") return sendJson(res, 409, { error: "already_registered", message: "คุณลงทะเบียนนายจ้างแล้ว" }); // double tap
      if (error) throw error;
      let job = null;
      if (firstJob) {
        const ins = await supabase.from("jobs")
          .insert({ ...firstJob, id: newJobId(), owner_id: uid, employer_id: data.id, status: "pending" })
          .select().single();
        if (ins.error) {
          await supabase.from("employers").delete().eq("id", data.id); // all or nothing: the user can simply send again
          throw ins.error;
        }
        job = ins.data;
      }
      await supabase.from("profiles").update({ role: "employer" }).eq("id", uid);
      return sendJson(res, 200, { employer: data, job });
    }

    if (body.action === "employer.update") {
      if (!employer) return sendJson(res, 403, { error: "not_employer" });
      // Name and province are fixed after approval (admin changes them); contact details are free to edit.
      const patch = { contact_name: str(body.contact_name, 120), phone: digits(body.phone), description: str(body.description, 1000) };
      if (!/^[0-9]{9,10}$/.test(patch.phone)) return sendJson(res, 400, { error: "invalid_input", message: "เบอร์โทรไม่ถูกต้อง" });
      const { data, error } = await supabase.from("employers").update(patch).eq("owner_id", uid).select().single();
      if (error) throw error;
      return sendJson(res, 200, { employer: data });
    }

    // Logo + shop photos (max 3, first one is the logo). Allowed for any registered employer.
    if (typeof body.action === "string" && body.action.startsWith("employer.image.")) {
      if (!employer) return sendJson(res, 403, { error: "not_employer" });
      const images = Array.isArray(employer.images) ? employer.images : [];
      let next = images;
      if (body.action === "employer.image.add") {
        if (images.length >= MAX_IMAGES) return sendJson(res, 400, { error: "limit", message: `ใส่รูปได้สูงสุด ${MAX_IMAGES} รูป` });
        const dec = decodeJpeg(body.image);
        if (dec.error) return sendJson(res, 400, { error: "invalid_input", message: dec.error });
        const path = `${uid}/${crypto.randomBytes(8).toString("hex")}.jpg`;
        const up = await supabase.storage.from(MEDIA_BUCKET).upload(path, dec.buffer, { contentType: "image/jpeg" });
        if (up.error) throw up.error;
        next = [...images, supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path).data.publicUrl];
        const { data, error } = await supabase.from("employers").update({ images: next }).eq("owner_id", uid).select().single();
        if (error) {
          await supabase.storage.from(MEDIA_BUCKET).remove([path]); // don't leave an orphan file behind
          if (error.code === "23514") return sendJson(res, 400, { error: "limit", message: `ใส่รูปได้สูงสุด ${MAX_IMAGES} รูป` });
          throw error;
        }
        return sendJson(res, 200, { employer: data });
      } else if (body.action === "employer.image.remove") {
        if (!images.includes(body.url)) return sendJson(res, 404, { error: "not_found" });
        next = images.filter((u) => u !== body.url);
        const p = mediaPath(body.url, uid);
        if (p) await supabase.storage.from(MEDIA_BUCKET).remove([p]);
      } else if (body.action === "employer.image.logo") {
        if (!images.includes(body.url)) return sendJson(res, 404, { error: "not_found" });
        next = [body.url, ...images.filter((u) => u !== body.url)];
      } else return sendJson(res, 400, { error: "unknown_action" });
      const { data, error } = await supabase.from("employers").update({ images: next }).eq("owner_id", uid).select().single();
      if (error) throw error;
      return sendJson(res, 200, { employer: data });
    }

    if (!employer) return sendJson(res, 403, { error: "not_employer" });
    // A shop waiting for approval can see and correct its first job (sent with the registration, or added
    // afterwards by a shop that registered before this existed); it is approved together with the shop.
    const waitingFirstJob = employer.status === "pending" && ["jobs.list", "jobs.save", "jobs.close"].includes(body.action);
    // Everything else below needs an approved employer.
    if (employer.status !== "approved" && !waitingFirstJob)
      return sendJson(res, 403, {
        error: employer.status === "suspended" ? "suspended" : "pending_approval",
        message: employer.status === "suspended" ? "บัญชีนายจ้างถูกระงับ" : "บัญชีรอแอดมินอนุมัติ",
      });

    switch (body.action) {
      case "jobs.list": {
        const { data, error } = await supabase
          .from("jobs")
          .select("*")
          .eq("owner_id", uid)
          .order("created_at", { ascending: false });
        if (error) throw error;
        const ids = data.map((j) => j.id);
        const counts = {};
        if (ids.length) {
          const { data: apps } = await supabase.from("applications").select("job_id").in("job_id", ids);
          for (const a of apps || []) counts[a.job_id] = (counts[a.job_id] || 0) + 1;
        }
        // visibility: the same rule the public list uses, so the employer sees exactly whether a job is on the site.
        const shown = await withVisibility(supabase, data);
        return sendJson(res, 200, { jobs: shown.map((j) => ({ ...j, applicants: counts[j.id] || 0 })) });
      }

      case "jobs.save": {
        const { job, error: invalid } = parseJob(body.job || {}, employer);
        if (invalid) return sendJson(res, 400, { error: "invalid_input", message: invalid });

        const id = str(body.job?.id, 60);
        if (id) {
          const { data: existing } = await supabase.from("jobs").select("id, status, expires_at").eq("id", id).eq("owner_id", uid).maybeSingle();
          if (!existing) return sendJson(res, 404, { error: "not_found" });
          // Re-sending a closed, sent-back or expired job takes a slot again, so it counts toward the limit.
          const holdsSlot = existing.status === "pending" || (existing.status === "published" && (!existing.expires_at || new Date(existing.expires_at) > new Date()));
          if (!holdsSlot && employer.status === "pending" && (await activeJobCount(supabase, uid, id)) >= 1)
            return sendJson(res, 403, { error: "pending_approval", message: "ระหว่างรออนุมัติร้าน ลงได้ 1 งาน (งานแรก) แก้ไขงานนั้นได้" });
          if (!holdsSlot && (await activeJobCount(supabase, uid, id)) >= MAX_ACTIVE_JOBS)
            return sendJson(res, 400, { error: "limit", message: `ประกาศงานที่เปิดอยู่ได้สูงสุด ${MAX_ACTIVE_JOBS} งาน ปิดงานเก่าก่อน` });
          // Any edit goes back to review so approved text can't be swapped afterwards.
          const { data, error } = await supabase
            .from("jobs")
            .update({ ...job, status: "pending", review_note: "", published_at: null, expires_at: null })
            .eq("id", id)
            .eq("owner_id", uid)
            .select()
            .single();
          if (error) throw error;
          return sendJson(res, 200, { job: data });
        }

        if (employer.status === "pending" && (await activeJobCount(supabase, uid)) >= 1)
          return sendJson(res, 403, { error: "pending_approval", message: "ระหว่างรออนุมัติร้าน ลงได้ 1 งาน (งานแรก) แก้ไขงานนั้นได้" });
        if ((await activeJobCount(supabase, uid)) >= MAX_ACTIVE_JOBS)
          return sendJson(res, 400, { error: "limit", message: `ประกาศงานที่เปิดอยู่ได้สูงสุด ${MAX_ACTIVE_JOBS} งาน ปิดงานเก่าก่อน` });

        const { data, error } = await supabase
          .from("jobs")
          .insert({ ...job, id: newJobId(), owner_id: uid, employer_id: employer.id, status: "pending" })
          .select()
          .single();
        if (error) throw error;
        return sendJson(res, 200, { job: data });
      }

      case "jobs.close": {
        const { data, error } = await supabase
          .from("jobs")
          .update({ status: "closed" })
          .eq("id", str(body.id, 60))
          .eq("owner_id", uid)
          .select("id")
          .maybeSingle();
        if (error) throw error;
        if (!data) return sendJson(res, 404, { error: "not_found" });
        return sendJson(res, 200, { ok: true });
      }

      case "applications.list": {
        const { data: jobs } = await supabase.from("jobs").select("id, title").eq("owner_id", uid);
        const jobMap = Object.fromEntries((jobs || []).map((j) => [j.id, j]));
        const ids = Object.keys(jobMap);
        if (!ids.length) return sendJson(res, 200, { applications: [] });
        let q = supabase.from("applications").select("*").in("job_id", ids).order("created_at", { ascending: false }).limit(300);
        if (body.jobId) q = q.eq("job_id", str(body.jobId, 60));
        const { data, error } = await q;
        if (error) throw error;

        // Identity status of each applicant. Employers only ever get the selfie, and only when the
        // platform has approved the person; the ID card is never exposed to employers.
        const applicantIds = [...new Set(data.map((a) => a.user_id))];
        const { data: profs } = applicantIds.length
          ? await supabase.from("profiles").select("id, verification_status, selfie_path").in("id", applicantIds)
          : { data: [] };
        const profMap = Object.fromEntries((profs || []).map((p) => [p.id, p]));
        const urls = await signedUrls(supabase, (profs || []).filter((p) => p.verification_status === "approved").map((p) => p.selfie_path), 3600);

        return sendJson(res, 200, {
          applications: data.map((a) => ({
            verified: profMap[a.user_id]?.verification_status === "approved",
            photo_url: profMap[a.user_id]?.verification_status === "approved" ? urls[profMap[a.user_id].selfie_path] || null : null,
            id: a.id,
            job_id: a.job_id,
            job_title: jobMap[a.job_id]?.title || "",
            status: a.status,
            created_at: a.created_at,
            applicant_name: a.applicant_name,
            applicant_phone: a.applicant_phone,
            applicant_email: a.applicant_email,
            expected_salary: a.expected_salary,
            start_date_option: a.start_date_option,
            cover_letter: a.cover_letter,
          })),
        });
      }

      case "applications.setStatus": {
        if (!APPLICATION_STATUSES.includes(body.status))
          return sendJson(res, 400, { error: "invalid_input", message: "สถานะไม่ถูกต้อง" });
        const { data: app } = await supabase
          .from("applications")
          .select("id, status, user_id, job_id")
          .eq("id", Number.isSafeInteger(Number(body.id)) ? Number(body.id) : -1)
          .maybeSingle();
        if (!app) return sendJson(res, 404, { error: "not_found" });
        const { data: job } = await supabase.from("jobs").select("owner_id").eq("id", app.job_id).maybeSingle();
        if (!job || job.owner_id !== uid) return sendJson(res, 404, { error: "not_found" }); // not your job
        const notify = await changeApplicationStatus(supabase, app, body.status);
        return sendJson(res, 200, { ok: true, notify });
      }

      default:
        return sendJson(res, 400, { error: "unknown_action" });
    }
  } catch (err) {
    console.error("[employer]", body.action, err.message);
    return sendJson(res, 500, { error: "server_error" });
  }
};
