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
    // ── 4. ตรวจสอบว่ามี profile ที่ผูก line_id นี้อยู่แล้วหรือไม่ ──────────
    const { data: existingProfile, error: lookupError } = await adminClient
      .from("profiles")
      .select("id")
      .eq("line_id", lineUserId)
      .maybeSingle();

    if (lookupError) throw lookupError;

    let supabaseUserId;

    if (existingProfile) {
      // ── 4a. ผู้ใช้เดิม — ใช้ user_id ที่มีอยู่ ──────────────────────────
      supabaseUserId = existingProfile.id;
    } else {
      // ── 4b. ผู้ใช้ใหม่ — สร้าง Supabase user หรือเชื่อมกับ anon user ──
      // กำหนด email แบบ synthetic ถ้าไม่มี email จริง
      const email = lineEmail || `line_${lineUserId}@line.jobthaigo.app`;

      // ลองหา user จาก email ก่อน (กรณี sign-up ก่อนหน้า)
      const { data: existingByEmail } = await adminClient
        .from("profiles")
        .select("id")
        .eq("email", email)
        .maybeSingle();

      if (existingByEmail) {
        supabaseUserId = existingByEmail.id;
      } else {
        // สร้าง user ใหม่
        const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
          email,
          email_confirm: true,
          user_metadata: {
            full_name: name || "",
            avatar_url: picture || "",
            line_user_id: lineUserId,
            provider: "line",
          },
        });
        if (createError) throw createError;
        supabaseUserId = newUser.user.id;
      }

      // อัพเดท profile ให้ผูก line_id
      const { error: updateError } = await adminClient
        .from("profiles")
        .update({
          line_id: lineUserId,
          line_display_name: name || null,
          line_picture_url: picture || null,
          full_name: name || undefined,
          updated_at: new Date().toISOString(),
        })
        .eq("id", supabaseUserId);

      if (updateError) {
        console.warn("[line-auth] profile update error:", updateError.message);
        // ไม่ throw — ดำเนินการต่อได้
      }
    }

    // ── 5. สร้าง Supabase session สำหรับ user นี้ ─────────────────────────
    const { data: sessionData, error: sessionError } =
      await adminClient.auth.admin.generateLink({
        type: "magiclink",
        email: lineEmail || `line_${lineUserId}@line.jobthaigo.app`,
      });

    if (sessionError) throw sessionError;

    // ดึง access_token + refresh_token จาก magic link response
    // Supabase admin generateLink ส่ง URL กลับ เราต้องแลก OTP เอง
    // วิธีที่ง่ายกว่า: ใช้ signInWithPassword หรือ createSession (Supabase v2)
    const { data: tokenData, error: tokenError } =
      await adminClient.auth.admin.createSession({ user_id: supabaseUserId });

    if (tokenError) throw tokenError;

    // ── 6. ส่ง tokens กลับ browser ─────────────────────────────────────────
    return res.status(200).json({
      access_token: tokenData.session.access_token,
      refresh_token: tokenData.session.refresh_token,
      expires_in: tokenData.session.expires_in,
      user: {
        id: supabaseUserId,
        name: name || "",
        picture: picture || "",
        lineUserId,
      },
    });
  } catch (err) {
    console.error("[line-auth] Supabase error:", err.message);
    return res.status(503).json({ error: "service_unavailable", message: "ระบบไม่สามารถให้บริการได้ชั่วคราว" });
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
