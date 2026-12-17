/**
 * liff.js — LINE LIFF SDK wrapper
 *
 * ความรับผิดชอบ:
 *   - init LIFF (lazy, เรียกครั้งเดียว)
 *   - ตรวจสอบว่าเปิดอยู่ใน LINE app หรือเปิดจาก browser
 *   - ดึง profile + idToken จาก LINE
 *   - แลก LINE token กับ Supabase session ผ่าน /api/line-auth
 *
 * การใช้งาน:
 *   import { lineLogin, isLiffReady, getLineProfile } from "./liff.js";
 *   const session = await lineLogin();  // { access_token, refresh_token, user }
 */

import { config } from "../config.js";
import { fetchTimeout } from "../lib/http.js";

let _initialized = false;
let _initPromise = null;

/**
 * ตรวจสอบว่า LIFF ถูก configure ไว้ใน runtime config
 */
export function isLiffConfigured() {
  return Boolean(config.liffId);
}

/**
 * Init LIFF SDK (idempotent — เรียกซ้ำได้ปลอดภัย)
 * ต้องการให้ LIFF SDK (`liff` global) โหลดใน index.html ก่อน
 */
export async function initLiff() {
  if (_initialized) return;
  if (_initPromise) return _initPromise;

  if (!isLiffConfigured()) {
    throw new Error("LIFF_ID ยังไม่ได้ตั้งค่า — เพิ่ม LIFF_ID ใน Vercel environment variables");
  }

  if (!window.liff) {
    throw new Error("LIFF SDK ไม่พร้อมใช้งาน — ตรวจสอบ script tag ใน index.html");
  }

  _initPromise = window.liff
    .init({ liffId: config.liffId })
    .then(() => {
      _initialized = true;
    })
    .finally(() => {
      _initPromise = null;
    });

  return _initPromise;
}

/**
 * ตรวจสอบว่า user ล็อกอินใน LINE แล้วหรือยัง
 */
export function isLoggedInLine() {
  return window.liff?.isLoggedIn() ?? false;
}

/**
 * ตรวจสอบว่ากำลังเปิดใน LINE app
 */
export function isInLineClient() {
  return window.liff?.isInClient() ?? false;
}

/**
 * เริ่มกระบวนการ Login with LINE
 *
 * Flow:
 *   1. init LIFF
 *   2. ถ้ายังไม่ได้ login → redirect ไป LINE login
 *   3. หลัง redirect กลับมา → ดึง idToken
 *   4. ส่ง idToken ไปที่ /api/line-auth
 *   5. รับ Supabase tokens กลับมา
 *
 * @returns {Promise<{access_token: string, refresh_token: string, user: object}>}
 */
export async function lineLogin() {
  await initLiff();

  if (!isLoggedInLine()) {
    // Redirect ไป LINE login — หน้าจะ reload เมื่อกลับมา
    // redirectUri = current URL เพื่อให้ LIFF กลับมาหน้าเดิม
    window.liff.login({ redirectUri: window.location.href });
    // รอ redirect — ไม่ return ค่าใด
    return null;
  }

  // ดึง LINE idToken
  const idToken = window.liff.getIDToken();
  if (!idToken) {
    throw new Error("ไม่พบ LINE idToken — ตรวจสอบ LIFF scope (profile, openid)");
  }

  // แลก token กับ Supabase session
  const response = await fetchTimeout("/api/line-auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken }),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "LINE login ล้มเหลว");
  }

  return data; // { access_token, refresh_token, expires_in, user }
}

/**
 * ดึงข้อมูล LINE Profile (ชื่อ + รูป) จาก LIFF
 * ต้อง init + login ก่อน
 * @returns {Promise<{userId, displayName, pictureUrl, statusMessage}|null>}
 */
export async function getLineProfile() {
  try {
    await initLiff();
    if (!isLoggedInLine()) return null;
    return await window.liff.getProfile();
  } catch {
    return null;
  }
}

/**
 * Logout จาก LINE (เฉพาะ LIFF session — ไม่กระทบ Supabase session)
 */
export async function lineLogout() {
  try {
    await initLiff();
    if (isLoggedInLine()) {
      window.liff.logout();
    }
  } catch (err) {
    console.warn("[liff] logout error:", err.message);
  }
}
