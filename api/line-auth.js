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
const { getConfigValue, timeoutFetch } = require("./_db");

const LINE_TIMEOUT_MS = 6000; // leave room for the Supabase calls inside Vercel's 10 s limit
const MAX_TOKEN_LEN = 4096;
const lineEmailOf = (lineUserId) => `line_${lineUserId}@line.jobthaigo.app`;
const tokenOrNull = (v) => (typeof v === "string" && v.length > 0 && v.length <= MAX_TOKEN_LEN ? v : null);

/** fetch to LINE with a hard time limit; network failures and timeouts are marked as "system" (=> 503, retryable). */
async function lineFetch(url, init = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), LINE_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    if (res.status >= 500) throw Object.assign(new Error(`LINE API ${res.status}`), { type: "system" });
    const data = await res.json().catch(() => {
      throw Object.assign(new Error("LINE API returned a non-JSON response"), { type: "system" });
    });
    return { res, data };
  } catch (err) {
    if (err.type) throw err;
    throw Object.assign(new Error(`LINE API unreachable: ${err.message}`), { type: "system" });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  // Same-origin only (no CORS). A preflight is answered politely instead of crashing.
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });

  const idToken = tokenOrNull(req.body?.idToken);
  const accessToken = tokenOrNull(req.body?.accessToken);
  if (!idToken && !accessToken) {
    return res.status(400).json({ error: "invalid_input", message: "idToken หรือ accessToken จำเป็นต้องมี" });
  }

  // ── 1. Verify the LINE token with LINE ────────────────────────────────────
  const channelId = (await getConfigValue("line_channel_id")) || process.env.LINE_CHANNEL_ID || "";
  if (!channelId) {
    console.error("[line-auth] LINE_CHANNEL_ID is not configured");
    return res.status(503).json({ error: "config_missing", message: "ระบบยังไม่ได้ตั้งค่า LINE Login" });
  }

  let lineProfile = null;
  let verifyError = null;
  const failures = [];
  for (const [kind, token] of [["idToken", idToken], ["accessToken", accessToken]]) {
    if (!token || lineProfile) continue;
    try {
      lineProfile = kind === "idToken" ? await verifyLineIdToken(token, channelId) : await verifyLineAccessToken(token, channelId);
      verifyError = null;
    } catch (err) {
      verifyError = err;
      failures.push(`${kind}: ${err.message}`);
    }
  }
  // An expired idToken followed by a good accessToken is a normal sign-in: only a real failure is an error.
  if (failures.length) {
    (lineProfile ? console.warn : console.error)(`[line-auth] ${lineProfile ? "signed in after" : "verification failed"} — ${failures.join("; ")}`);
  }

  if (!lineProfile) {
    const isNetwork = verifyError?.type === "system";
    return res.status(isNetwork ? 503 : 401).json({
      error: isNetwork ? "line_service_unavailable" : "token_invalid",
      message: isNetwork ? "เชื่อมต่อ LINE ไม่ได้ชั่วคราว ลองใหม่อีกครั้ง" : "LINE token ไม่ถูกต้องหรือหมดอายุ",
    });
  }

  const { sub: lineUserId, name, picture } = lineProfile;
  if (!lineUserId) return res.status(400).json({ error: "invalid_input", message: "ไม่พบ LINE user ID ใน token" });

  // ── 2. Supabase admin client ──────────────────────────────────────────────
  const supabaseUrl = process.env.SUPABASE_URL || "";
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("[line-auth] Supabase service role key is not configured");
    return res.status(503).json({ error: "service_unavailable", message: "ระบบไม่สามารถให้บริการได้ชั่วคราว" });
  }
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: timeoutFetch },
  });

  try {
    // The account email is a private placeholder that is unique per LINE id, so it can never clash
    // with another account (a real LINE email may already belong to someone else's account).
    const meta = { full_name: name || "", avatar_url: picture || "", line_user_id: lineUserId, provider: "line", line_email: lineProfile.email || null };
    let userId = null;
    let email = null;
    let isNew = false; // first time this LINE account signs in → welcome message

    // ── 3. Find the account: LINE id already linked → upgrade a guest session → create ──
    const { data: linked, error: lookupError } = await adminClient.from("profiles").select("id").eq("line_id", lineUserId).maybeSingle();
    if (lookupError) throw lookupError;

    if (linked) {
      // Existing account: keep its sign-in email as it is (older accounts may use their real LINE email).
      const { data: u, error } = await adminClient.auth.admin.getUserById(linked.id);
      if (error || !u?.user) throw error || new Error("linked user not found");
      userId = u.user.id;
      email = u.user.email;
      await adminClient.auth.admin.updateUserById(userId, { user_metadata: { ...u.user.user_metadata, ...meta } });
    } else {
      isNew = true;
      email = lineEmailOf(lineUserId);
      const bearer = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
      if (bearer) {
        const { data: current } = await adminClient.auth.getUser(bearer).catch(() => ({ data: null }));
        // Only upgrade a guest (anonymous) session. Never re-point an existing real account at a new LINE id.
        if (current?.user?.is_anonymous) {
          const { error } = await adminClient.auth.admin.updateUserById(current.user.id, { email, email_confirm: true, user_metadata: meta });
          if (!error) userId = current.user.id;
          else console.warn("[line-auth] guest upgrade failed, creating a new account:", error.message);
        }
      }
      if (!userId) {
        const { data: created, error: createError } = await adminClient.auth.admin.createUser({ email, email_confirm: true, user_metadata: meta });
        if (created?.user) userId = created.user.id;
        else if (!/already|exists|registered/i.test(createError?.message || "") && createError?.code !== "email_exists") throw createError;
        // else: a parallel request (double tap / two tabs) created it a moment ago — found below via the sign-in link.
      }
    }

    const publicClient = createClient(
      supabaseUrl,
      process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || "",
      { auth: { autoRefreshToken: false, persistSession: false }, global: { fetch: timeoutFetch } }
    );
    // ── 4. Issue a session: magic link → verifyOtp ────────────────────────────
    // A newer link cancels an older one, so a parallel login (double tap, two tabs) can invalidate ours
    // between the two calls: make a fresh link and try again.
    let linkData = null, verified = null;
    for (let attempt = 0; attempt < 3 && !verified; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 150 + Math.random() * 350));
      const link = await adminClient.auth.admin.generateLink({ type: "magiclink", email });
      if (link.error) throw link.error;
      linkData = link.data;
      const otp = await publicClient.auth.verifyOtp({ type: "magiclink", token_hash: linkData.properties.hashed_token });
      if (otp.data?.session) verified = otp.data;
      else if (!/invalid|expired/i.test(otp.error?.message || "")) throw otp.error || new Error("no session issued");
    }
    if (!verified) throw new Error("could not issue a session after 3 attempts");
    userId = userId || linkData.user?.id;
    if (!userId) throw new Error("could not resolve the account");

    // ── 5. Link LINE to the profile (create the row if the signup trigger did not) ──
    const patch = { line_id: lineUserId, line_display_name: name || null, line_picture_url: picture || null, updated_at: new Date().toISOString() };
    const { data: upd, error: profileErr } = await adminClient.from("profiles").update(patch).eq("id", userId).select("id, full_name");
    if (profileErr && profileErr.code !== "23505") throw profileErr;
    if (!profileErr && !upd?.length) {
      const { error: insErr } = await adminClient.from("profiles").insert({ id: userId, full_name: name || "", ...patch });
      if (insErr && insErr.code !== "23505") throw insErr;
    } else if (upd?.[0] && !upd[0].full_name && name) {
      await adminClient.from("profiles").update({ full_name: name }).eq("id", userId); // fill, never overwrite the name the user typed
    }

    if (isNew) {
      // Only reaches people who added the OA as a friend; never blocks or fails the sign-in.
      const r = await require("./_notify").sendEvent(adminClient, "welcome", lineUserId, { name: name || "" }).catch(() => null);
      if (r && !r.sent && r.reason !== "not_friend" && r.reason !== "disabled") console.warn("[line-auth] welcome not sent:", r.reason);
    }

    return res.status(200).json({
      access_token: verified.session.access_token,
      refresh_token: verified.session.refresh_token,
      expires_in: verified.session.expires_in,
      user: { id: userId, name: name || "", picture: picture || "", lineUserId },
    });
  } catch (err) {
    console.error("[line-auth] Supabase error:", err?.message || err);
    return res.status(503).json({ error: "service_unavailable", message: "ระบบไม่สามารถให้บริการได้ชั่วคราว ลองใหม่อีกครั้ง" });
  }
};

/**
 * ตรวจสอบ LINE idToken กับ LINE API
 * @param {string} idToken
 * @param {string} channelId — resolved LINE channel ID (from DB or env)
 * @returns {Promise<Object>} decoded LINE profile
 */
async function verifyLineIdToken(idToken, channelId) {
  const { res, data } = await lineFetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id_token: idToken, client_id: channelId }).toString(),
  });
  if (!res.ok) throw new Error(data.error_description || data.error || "LINE verify failed");
  return data;
}

/**
 * ตรวจสอบ LINE access token แล้วดึงโปรไฟล์ (ไม่ต้องใช้ openid scope)
 * @returns {Promise<{sub: string, name: string, picture: string}>}
 */
async function verifyLineAccessToken(accessToken, channelId) {
  const v = await lineFetch(`https://api.line.me/oauth2/v2.1/verify?access_token=${encodeURIComponent(accessToken)}`);
  if (!v.res.ok) throw new Error(v.data.error_description || "access token verify failed");
  if (String(v.data.client_id) !== String(channelId)) throw new Error(`access token ไม่ได้ออกให้ channel นี้ (${v.data.client_id})`);
  if (!(v.data.expires_in > 0)) throw new Error("access token หมดอายุ");
  const p = await lineFetch("https://api.line.me/v2/profile", { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!p.res.ok) throw new Error(p.data.message || "LINE profile fetch failed");
  return { sub: p.data.userId, name: p.data.displayName, picture: p.data.pictureUrl };
}
