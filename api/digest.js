/**
 * /api/digest — daily LINE summary of new applicants for employers (Vercel Cron, once a day).
 *
 * One message per employer per run, only when they have applicants they haven't been told about.
 * Applicants no employer can be told about (job posted by admin and not claimed, or the owner has no
 * LINE / can't be reached) go to the admins who have LINE, so no application sits unseen.
 * Saves LINE quota (free plan: 300 messages/month): applicant status notifications keep priority,
 * so the digest is skipped when fewer than QUOTA_RESERVE messages remain.
 *
 * Auth: if CRON_SECRET is set, Vercel Cron sends it as a Bearer token and it is required.
 * Without it the endpoint still only sends each applicant once and runs at most every 20 hours.
 */
const { getSupabase, sendJson } = require("./_db");
const { lineQuota } = require("./_line");
const { sendEvent } = require("./_notify");

const QUOTA_RESERVE = 60;
const MIN_INTERVAL_MS = 20 * 3600 * 1000;

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) return sendJson(res, 401, { error: "unauthorized" });

  const supabase = getSupabase();
  if (!supabase) return sendJson(res, 503, { error: "service_unavailable" });

  // Usage events (visits, job views…) are kept 13 months, as the privacy policy says. Best effort.
  try {
    await supabase.from("events").delete().lt("created_at", new Date(Date.now() - 396 * 864e5).toISOString());
  } catch (err) {
    console.error("[digest] events cleanup", err.message);
  }

  try {
    const { data: last } = await supabase.from("app_config").select("value").eq("key", "last_digest_at").maybeSingle();
    if (last?.value && Date.now() - new Date(last.value).getTime() < MIN_INTERVAL_MS)
      return sendJson(res, 200, { skipped: "ran_recently" });

    const quota = await lineQuota(supabase);
    const remaining = quota?.limit != null && quota.used != null ? quota.limit - quota.used : null;
    if (remaining != null && remaining < QUOTA_RESERVE) return sendJson(res, 200, { skipped: "low_quota", remaining });

    const { data: apps, error } = await supabase
      .from("applications")
      .select("id, job_id")
      .is("employer_notified_at", null)
      .order("created_at")
      .limit(1000);
    if (error) throw error;
    if (!apps.length) {
      await supabase.from("app_config").upsert({ key: "last_digest_at", value: new Date().toISOString() }, { onConflict: "key" });
      return sendJson(res, 200, { employers: 0, applicants: 0 });
    }

    const jobIds = [...new Set(apps.map((a) => a.job_id))];
    const { data: jobs } = await supabase.from("jobs").select("id, title, owner_id").in("id", jobIds);
    const jobMap = Object.fromEntries((jobs || []).map((j) => [j.id, j]));

    // Group per employer owner; what no owner can be told about is collected for the admins.
    const byOwner = {};
    const orphans = []; // { id, title }
    for (const a of apps) {
      const job = jobMap[a.job_id];
      if (!job?.owner_id) { orphans.push({ id: a.id, title: job?.title || "งานที่ถูกลบ" }); continue; }
      ((byOwner[job.owner_id] ||= { ids: [], perJob: {} }).ids.push(a.id));
      const o = byOwner[job.owner_id];
      o.perJob[job.title] = (o.perJob[job.title] || 0) + 1;
    }

    const owners = Object.keys(byOwner);
    const { data: profiles } = owners.length
      ? await supabase.from("profiles").select("id, line_id").in("id", owners)
      : { data: [] };
    const lineOf = Object.fromEntries((profiles || []).map((p) => [p.id, p.line_id]));

    let sent = 0, applicants = 0, budget = remaining == null ? Infinity : remaining - QUOTA_RESERVE;
    const doneIds = [];
    const toAdmin = ({ ids, perJob }) => {
      let i = 0;
      for (const [title, n] of Object.entries(perJob)) for (let k = 0; k < n; k++) orphans.push({ id: ids[i++], title });
    };
    const listOf = (perJob) => Object.entries(perJob).map(([t, n]) => `• ${t} — ${n} คน`).join("\n");
    for (const owner of owners) {
      const { ids, perJob } = byOwner[owner];
      if (!lineOf[owner]) { toAdmin(byOwner[owner]); continue; }
      if (budget <= 0) break; // try again tomorrow
      const r = await sendEvent(supabase, "new_applicants", lineOf[owner], { count: ids.length, list: listOf(perJob) });
      if (r.sent) { sent++; applicants += ids.length; budget--; doneIds.push(...ids); }
      else if (["quota", "bad_token", "no_token"].includes(r.reason)) break; // nothing will get through today
      else if (["not_friend", "rejected", "forbidden"].includes(r.reason)) toAdmin(byOwner[owner]); // e.g. never added the OA
      else if (r.reason === "disabled") doneIds.push(...ids); // the admin switched this message off
    }

    // Left unmarked when no admin could be reached, so they go out once one can.
    let admins = 0;
    if (orphans.length) {
      const { data: people } = await supabase.from("profiles").select("line_id").eq("is_admin", true).not("line_id", "is", null);
      const perJob = {};
      for (const o of orphans) perJob[o.title] = (perJob[o.title] || 0) + 1;
      for (const p of people || []) {
        if (budget <= 0) break;
        const r = await sendEvent(supabase, "admin_applicants", p.line_id, { count: orphans.length, list: listOf(perJob) });
        if (r.sent) { admins++; budget--; }
      }
      if (admins) doneIds.push(...orphans.map((o) => o.id));
    }

    if (doneIds.length) {
      const { error: upErr } = await supabase
        .from("applications")
        .update({ employer_notified_at: new Date().toISOString() })
        .in("id", doneIds);
      if (upErr) throw upErr;
    }
    await supabase.from("app_config").upsert({ key: "last_digest_at", value: new Date().toISOString() }, { onConflict: "key" });
    return sendJson(res, 200, { employers: sent, applicants, admins, forAdmin: orphans.length });
  } catch (err) {
    console.error("[digest]", err.message);
    return sendJson(res, 500, { error: "server_error" });
  }
};
