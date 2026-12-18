/**
 * /api/profile — the signed-in user's own profile + identity verification (POST { action, ... })
 *
 * Actions: me, verification.submit, verification.delete, tickets.create / list / get / reply / close (support tickets)
 *
 * Auth: Bearer <Supabase access token> of a real (non-anonymous) user. Images are stored in a private
 * bucket; the user never gets a URL for the ID card, and only a short-lived one for their own selfie.
 */
const { getSupabase, sendJson } = require("./_db");
const { decodeJpeg, pathsFor, upload, remove, signedUrl } = require("./_identity");
const tickets = require("./_tickets");
const { isLineFriend, LINE_OA_ADD_URL } = require("./_line");

const MIN_SECONDS_BETWEEN_SUBMITS = 20;
const digits = (v) => String(v || "").replace(/\D/g, "");
const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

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
    const { data: p } = await supabase
      .from("profiles")
      .select("full_name, phone, email, role, line_id, verification_status, verification_note, verification_submitted_at, selfie_path")
      .eq("id", uid)
      .maybeSingle();
    if (!p) return sendJson(res, 404, { error: "no_profile" });

    switch (body.action) {
      case "me":
        return sendJson(res, 200, {
          role: p.role,
          // false = LINE linked but the OA isn't a friend yet, so status updates can't reach them.
          lineFriend: await isLineFriend(supabase, p.line_id),
          lineAddUrl: LINE_OA_ADD_URL,
          verification: {
            status: p.verification_status,
            note: p.verification_note,
            submittedAt: p.verification_submitted_at,
            selfieUrl: await signedUrl(supabase, p.selfie_path, 600),
          },
        });

      case "tickets.create": { const r = await tickets.userCreate(supabase, uid, body); return sendJson(res, r.status, r.body); }
      case "tickets.list": { const r = await tickets.userList(supabase, uid); return sendJson(res, r.status, r.body); }
      case "tickets.get": { const r = await tickets.userGet(supabase, uid, body.id); return sendJson(res, r.status, r.body); }
      case "tickets.reply": { const r = await tickets.userReply(supabase, uid, body); return sendJson(res, r.status, r.body); }
      case "tickets.close": { const r = await tickets.userClose(supabase, uid, body); return sendJson(res, r.status, r.body); }

      case "verification.submit": {
        if (body.consent !== true) return sendJson(res, 400, { error: "consent_required", message: "กรุณายอมรับการเก็บและใช้ข้อมูลก่อนส่ง" });
        if (p.verification_status === "approved")
          return sendJson(res, 409, { error: "already_verified", message: "คุณผ่านการยืนยันตัวตนแล้ว" });
        if (p.verification_submitted_at && Date.now() - new Date(p.verification_submitted_at).getTime() < MIN_SECONDS_BETWEEN_SUBMITS * 1000)
          return sendJson(res, 429, { error: "too_fast", message: "กรุณารอสักครู่แล้วลองใหม่" });

        const name = str(body.fullName, 120);
        const phone = digits(body.phone);
        if (name.length < 2) return sendJson(res, 400, { error: "invalid_input", message: "กรอกชื่อ-นามสกุลตามบัตรประชาชน" });
        if (!/^[0-9]{9,10}$/.test(phone)) return sendJson(res, 400, { error: "invalid_input", message: "เบอร์โทรไม่ถูกต้อง" });

        const selfie = decodeJpeg(body.selfie);
        if (selfie.error) return sendJson(res, 400, { error: "invalid_input", message: `รูปถ่ายตัวเอง: ${selfie.error}` });
        const idCard = decodeJpeg(body.idCard);
        if (idCard.error) return sendJson(res, 400, { error: "invalid_input", message: `รูปบัตรประชาชน: ${idCard.error}` });

        const paths = pathsFor(uid);
        await upload(supabase, paths.selfie, selfie.buffer);
        await upload(supabase, paths.idCard, idCard.buffer);

        const { error } = await supabase
          .from("profiles")
          .update({
            full_name: name,
            phone,
            verification_status: "pending",
            verification_note: "",
            verification_submitted_at: new Date().toISOString(),
            verified_at: null,
            verified_by: null,
            selfie_path: paths.selfie,
            id_card_path: paths.idCard,
          })
          .eq("id", uid);
        if (error) throw error;
        return sendJson(res, 200, { ok: true, status: "pending" });
      }

      case "verification.delete": {
        // PDPA: the user can withdraw and erase their verification images at any time.
        const paths = pathsFor(uid);
        await remove(supabase, [paths.selfie, paths.idCard]);
        const { error } = await supabase
          .from("profiles")
          .update({
            verification_status: "none",
            verification_note: "",
            verification_submitted_at: null,
            verified_at: null,
            verified_by: null,
            selfie_path: null,
            id_card_path: null,
          })
          .eq("id", uid);
        if (error) throw error;
        return sendJson(res, 200, { ok: true });
      }

      default:
        return sendJson(res, 400, { error: "unknown_action" });
    }
  } catch (err) {
    console.error("[profile]", body.action, err.message);
    return sendJson(res, 500, { error: "server_error" });
  }
};
