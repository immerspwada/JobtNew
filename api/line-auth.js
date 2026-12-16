/**
 * /api/line-auth — LINE LIFF token exchange
 *
 * Flow:
 *   1. Browser ส่ง LINE idToken มาที่นี่ (POST)
 *   2. Server ตรวจสอบ idToken กับ LINE API
 *   3. หา / สร้าง Supabase user แล้วแลก custom token
 *   4. ส่ง Supabase access_token + refresh_token กลับ browser
 *
 * Env vars ที่ต้องตั้ง:
 *   LINE_CHANNEL_ID      — Basic channel ID ของ LIFF app
 *   LINE_CHANNEL_SECRET  — Channel secret (ห้ามเปิดเผย)
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY  — Service role key (admin) สำหรับ custom sign-in
 */

const { createClient } = require("@supabase/supabase-js");
const { getConfigValue } = require("./_db");

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

module.exports = async function handler(req, res) {
  // CORS preflight
  if (req.method === "OPTIONS") {
    return res.status(204).set(CORS_HEADERS).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const { idToken, accessToken } = req.body || {};

  if (!idToken) {
    return res.status(400).json({ error: "invalid_input", message: "idToken จำเป็นต้องมี" });
  }

  // ── 1. ตรวจสอบ LINE idToken กับ LINE API ──────────────────────────────────
  // Resolve LINE channel credentials: DB first, env fallback
  const channelId =
    (await getConfigValue("line_channel_id")) ||
    process.env.LINE_CHANNEL_ID ||
    "";
  const channelSecret =
    (await getConfigValue("line_channel_secret")) ||
    process.env.LINE_CHANNEL_SECRET ||
    "";

  let lineProfile;
  try {
    lineProfile = await verifyLineIdToken(idToken, channelId);
  } catch (err) {
    console.error("[line-auth] LINE token verification failed:", err.message);
    // Distinguish network errors (LINE API unreachable) from token validation errors
    if (err.name === "TypeError" || err.code === "ECONNREFUSED" || err.code === "ENOTFOUND" || err.message.includes("fetch") || err.type === "system") {
      return res.status(503).json({ error: "line_service_unavailable", message: "ไม่สามารถเชื่อมต่อ LINE ได้" });
    }
    return res.status(401).json({ error: "token_invalid", message: "LINE token ไม่ถูกต้องหรือหมดอายุ" });
  }

  const { sub: lineUserId, name, picture } = lineProfile;

  if (!lineUserId) {
    return res.status(400).json({ error: "invalid_input", message: "ไม่พบ LINE user ID ใน token" });
  }

  // ── 2. หา email ผู้ใช้ (ต้องขอ scope profile + email ใน LIFF) ────────────
  // LINE idToken อาจมี email ถ้าขอ scope "email" ไว้ใน LIFF
  const lineEmail = lineProfile.email || null;

  // ── 3. ใช้ Supabase admin client ──────────────────────────────────────────
  const supabaseUrl = process.env.SUPABASE_URL || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[line-auth] Supabase service role key ไม่ได้ตั้งค่า");
    return res.status(503).json({ error: "service_unavailable", message: "ระบบไม่สามารถให้บริการได้ชั่วคราว" });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    const syntheticEmail = lineEmail || `line_${lineUserId}@line.jobthaigo.app`;

    // ── 4. หา user: line_id เดิม → user ปัจจุบัน (anonymous) → สร้างใหม่ ──
    const { data: existingProfile, error: lookupError } = await adminClient
      .from("profiles")
      .select("id")
      .eq("line_id", lineUserId)
      .maybeSingle();
    if (lookupError) throw lookupError;

    let supabaseUserId = existingProfile?.id || null;

    if (!supabaseUserId) {
      const bearer = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      if (bearer) {
        const { data: current } = await adminClient.auth.getUser(bearer);
        if (current?.user) supabaseUserId = current.user.id;
      }
    }

    const meta = { full_name: name || "", avatar_url: picture || "", line_user_id: lineUserId, provider: "line" };

    if (supabaseUserId) {
      const { error: updErr } = await adminClient.auth.admin.updateUserById(supabaseUserId, {
        email: syntheticEmail,
        email_confirm: true,
        user_metadata: meta,
      });
      if (updErr) throw updErr;
    } else {
      const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
        email: syntheticEmail,
        email_confirm: true,
        user_metadata: meta,
      });
      if (createError) throw createError;
      supabaseUserId = newUser.user.id;
    }

    // ── 5. ผูก LINE กับ profile ──────────────────────────────────────────
    const { error: profileErr } = await adminClient
      .from("profiles")
      .update({
        line_id: lineUserId,
        line_display_name: name || null,
        line_picture_url: picture || null,
        full_name: name || undefined,
        updated_at: new Date().toISOString(),
      })
      .eq("id", supabaseUserId);
    if (profileErr) throw profileErr;

    // ── 6. ออก session: magic link → verifyOtp ───────────────────────────
    const { data: linkData, error: linkError } = await adminClient.auth.admin.generateLink({
      type: "magiclink",
      email: syntheticEmail,
    });
    if (linkError) throw linkError;

    const publicClient = createClient(
      supabaseUrl,
      process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || "",
      { auth: { autoRefreshToken: false, persistSession: false } }
    );
    const { data: verified, error: verifyError } = await publicClient.auth.verifyOtp({
      type: "magiclink",
      token_hash: linkData.properties.hashed_token,
    });
    if (verifyError) throw verifyError;

    return res.status(200).json({
      access_token: verified.session.access_token,
      refresh_token: verified.session.refresh_token,
      expires_in: verified.session.expires_in,
      user: { id: supabaseUserId, name: name || "", picture: picture || "", lineUserId },
    });
  } catch (err) {
    console.error("[line-auth] Supabase error:", err.message);
    return res.status(503).json({ error: "service_unavailable", message: "ระบบไม่สามารถให้บริการได้ชั่วคราว", detail: err.message });
  }
};

/**
 * ตรวจสอบ LINE idToken กับ LINE API
 * @param {string} idToken
 * @param {string} channelId — resolved LINE channel ID (from DB or env)
 * @returns {Promise<Object>} decoded LINE profile
 */
async function verifyLineIdToken(idToken, channelId) {
  if (!channelId) {
    throw new Error("LINE_CHANNEL_ID ไม่ได้ตั้งค่า");
  }

  const params = new URLSearchParams({
    id_token: idToken,
    client_id: channelId,
  });

  let response;
  try {
    response = await fetch("https://api.line.me/oauth2/v2.1/verify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    });
  } catch (fetchErr) {
    // Network-level error (DNS, connection refused, timeout, etc.)
    const networkError = new Error(`LINE API unreachable: ${fetchErr.message}`);
    networkError.type = "system";
    throw networkError;
  }

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error_description || data.error || "LINE verify failed");
  }

  return data;
}
