/**
 * Login Service — orchestrate LIFF auth flow + session lifecycle
 *
 * Responsibilities:
 * - Check config → LIFF init → LINE auth → extract idToken → POST /api/line-auth → establish session
 * - State machine: idle → initializing → authenticating → authenticated | error
 * - Retry logic (max 3 attempts for transient errors)
 * - Error classification (network / token_expired / config_missing / unknown)
 * - Reactive state via onLoginStateChange()
 * - Logout: revoke LIFF, sign out Supabase, clear session, reset in-memory state, redirect home
 *
 * Usage:
 *   import { loginWithLine, logout, getLoginState, onLoginStateChange } from "./login.js";
 *   const result = await loginWithLine();
 *   logout();
 */

import { config, isLiffEnabled } from "../config.js";
import { clearSession, establishSession } from "./session-manager.js";
import { getSupabaseClient } from "./supabase.js";
import { logInfo, logWarn, logError } from "../utils/logger.js";
import { fetchTimeout } from "../lib/http.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const LIFF_INIT_TIMEOUT_MS = 10_000; // Req 1.1: 10 seconds
const TOKEN_EXCHANGE_TIMEOUT_MS = 15_000; // Req 1.3: 15 seconds
const MAX_RETRY_ATTEMPTS = 3; // Req 1.8: max 3 retries

// ---------------------------------------------------------------------------
// Internal state
// ---------------------------------------------------------------------------

/** @type {LoginState} */
let loginState = {
  status: "idle",
  user: null,
  error: null,
  retryCount: 0,
};

/** @type {Set<(state: LoginState) => void>} */
const stateListeners = new Set();

/** Whether retry is permanently disabled for this session */
let retryDisabled = false;

// ---------------------------------------------------------------------------
// State helpers
// ---------------------------------------------------------------------------

/**
 * Update login state and notify all listeners.
 * @param {Partial<LoginState>} patch
 */
function setState(patch) {
  loginState = { ...loginState, ...patch };
  stateListeners.forEach((cb) => {
    try {
      cb({ ...loginState });
    } catch (err) {
      logError("LoginService: listener error", err);
    }
  });
}

// ---------------------------------------------------------------------------
// Error classification (Req 9.1, Property 9)
// ---------------------------------------------------------------------------

/**
 * Classify an error into one of the defined error codes.
 * @param {Error|Response|{status?: number, message?: string}} err
 * @returns {{ code: 'network' | 'token_expired' | 'config_missing' | 'unknown'; message: string }}
 */
function classifyError(err) {
  const c = classifyErrorBase(err);
  return { ...c, raw: err?.message || "" };
}

function classifyErrorBase(err) {
  // Config missing
  if (err?.code === "config_missing" || err?.message?.includes("LIFF_ID")) {
    return {
      code: "config_missing",
      message: "ระบบยังไม่ได้ตั้งค่า LINE Login กรุณาติดต่อผู้ดูแล",
    };
  }

  // Token expired / invalid (HTTP 401)
  if (
    err?.status === 401 ||
    err?.message?.includes("token") ||
    err?.message?.includes("401") ||
    err?.code === "token_invalid"
  ) {
    return {
      code: "token_expired",
      message: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง",
    };
  }

  // Network errors (timeout, fetch failure, HTTP 503)
  if (
    err?.name === "AbortError" ||
    err?.name === "TypeError" || // fetch network error
    err?.message?.includes("timeout") ||
    err?.message?.includes("network") ||
    err?.message?.includes("fetch") ||
    err?.status === 503
  ) {
    return {
      code: "network",
      message: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้ กรุณาตรวจสอบอินเทอร์เน็ต",
    };
  }

  // Unknown
  return {
    code: "unknown",
    message: err?.message || "เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ",
  };
}

/**
 * Check whether an error code is retryable.
 * Only network errors are retryable (per design).
 */
function isRetryable(code) {
  return code === "network";
}

// ---------------------------------------------------------------------------
// LIFF initialization with timeout (Req 1.1)
// ---------------------------------------------------------------------------

/**
 * Initialize LIFF SDK with a 10-second timeout.
 * @returns {Promise<void>}
 */
async function initLiffWithTimeout() {
  if (!window.liff) {
    throw new Error("LIFF SDK ไม่พร้อมใช้งาน — ตรวจสอบ script tag ใน index.html");
  }

  const liffId = config.liffId;
  if (!liffId) {
    const err = new Error("LIFF_ID ยังไม่ได้ตั้งค่า");
    err.code = "config_missing";
    throw err;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), LIFF_INIT_TIMEOUT_MS);

  try {
    await Promise.race([
      window.liff.init({ liffId }),
      new Promise((_, reject) => {
        controller.signal.addEventListener("abort", () => {
          reject(Object.assign(new Error("LIFF init timeout (10s)"), { name: "AbortError" }));
        });
      }),
    ]);
  } finally {
    clearTimeout(timeoutId);
  }
}

// ---------------------------------------------------------------------------
// Token exchange with timeout (Req 1.3)
// ---------------------------------------------------------------------------

/**
 * POST idToken to /api/line-auth with a 15-second timeout.
 * @param {string} idToken
 * @returns {Promise<LoginResult>}
 */
async function exchangeToken({ idToken, accessToken }) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TOKEN_EXCHANGE_TIMEOUT_MS);

  try {
    // Include current user's auth token so server can link LINE to existing account
    const supabase = getSupabaseClient();
    const { data: { session: currentSession } } = await supabase.auth.getSession();
    const authHeader = currentSession?.access_token
      ? { "Authorization": `Bearer ${currentSession.access_token}` }
      : {};

    const response = await fetchTimeout("/api/line-auth", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader },
      body: JSON.stringify({ idToken, accessToken }),
      signal: controller.signal,
    });

    // A gateway error page is HTML, not JSON: treat it as a temporary server problem, not a crash.
    const data = await response.json().catch(() => ({ error: response.status >= 500 ? "service_unavailable" : "bad_response" }));

    if (!response.ok) {
      const err = new Error((data.message || data.error || "Token exchange failed") + (data.detail ? ` — ${data.detail}` : ""));
      err.status = response.status;
      err.code = data.error;
      throw err;
    }

    return data; // { access_token, refresh_token, expires_in, user }
  } finally {
    clearTimeout(timeoutId);
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Orchestrate the full LINE login flow.
 *
 * Flow: check config → LIFF init → LINE auth → extract idToken →
 *       POST /api/line-auth → establish session
 *
 * State transitions: idle → initializing → authenticating → authenticated | error
 *
 * @returns {Promise<LoginResult|null>} null if redirecting to LINE Login
 */
export async function loginWithLine() {
  // Req 1.11: If LIFF_ID missing, prevent login initiation
  if (!isLiffEnabled()) {
    const error = {
      code: "config_missing",
      message: "ระบบยังไม่ได้ตั้งค่า LINE Login กรุณาติดต่อผู้ดูแล",
    };
    setState({ status: "error", error, user: null });
    logWarn("LoginService: LIFF ID not configured, login blocked");
    return null;
  }

  // Check retry cap (Req 1.8: max 3 consecutive failures disables retry permanently)
  if (retryDisabled) {
    logWarn("LoginService: retry permanently disabled for this session");
    return null;
  }

  // --- State: initializing ---
  setState({ status: "initializing", error: null });
  logInfo("LoginService: starting LIFF initialization");

  try {
    // Req 1.1: Init LIFF with 10s timeout
    await initLiffWithTimeout();
    logInfo("LoginService: LIFF initialized successfully");
  } catch (err) {
    logError("LoginService: LIFF init failed", err.message);
    const error = classifyError(err);

    // Increment retry count for transient errors
    const newRetryCount = loginState.retryCount + 1;
    if (newRetryCount >= MAX_RETRY_ATTEMPTS) {
      retryDisabled = true;
    }

    setState({ status: "error", error, retryCount: newRetryCount });
    return null;
  }

  // Req 1.2: In external browser, redirect to LINE Login if not logged in
  if (!window.liff.isLoggedIn()) {
    logInfo("LoginService: user not logged in LINE, redirecting to LINE Login");
    window.liff.login({ redirectUri: window.location.href });
    // Page will redirect — return null
    return null;
  }

  // --- State: authenticating ---
  setState({ status: "authenticating", error: null });
  logInfo("LoginService: extracting idToken and exchanging with server");

  try {
    // Extract LINE ID Token
    // An idToken is only valid for a while after the page opened: an expired one is left out
    // and the server signs in with the access token instead.
    const exp = window.liff.getDecodedIDToken?.()?.exp;
    const idToken = exp && exp * 1000 < Date.now() + 30_000 ? null : window.liff.getIDToken();
    const accessToken = window.liff.getAccessToken();
    if (!idToken && !accessToken) {
      throw new Error("ไม่พบ LINE token — ตรวจสอบ LIFF scope (profile, openid)");
    }

    // Req 1.3: POST to /api/line-auth with 15s timeout
    const result = await exchangeToken({ idToken, accessToken });
    logInfo("LoginService: token exchange successful");

    // Req 1.7: Establish session via Session_Manager
    await establishSession(result.access_token, result.refresh_token);
    logInfo("LoginService: session established");

    // --- State: authenticated ---
    setState({
      status: "authenticated",
      user: result.user,
      error: null,
      retryCount: 0, // Reset on success (Property 4: Retry Bounds)
    });

    // Reset retry disabled flag on success
    retryDisabled = false;

    return result;
  } catch (err) {
    logError("LoginService: authentication failed", err.message);
    const error = classifyError(err);

    // LINE rejected the token (expired / revoked). LIFF would keep handing back the same stale token,
    // so the user could never get in: drop the LINE session so the next tap does a fresh LINE login.
    if (err?.status === 401 || err?.code === "token_invalid") {
      try { window.liff?.logout?.(); } catch { /* ignore */ }
      error.message = "การเข้าสู่ระบบ LINE หมดอายุ กดเข้าสู่ระบบด้วย LINE อีกครั้ง";
      retryDisabled = false;
    }

    // Increment retry count for retryable errors
    if (isRetryable(error.code)) {
      const newRetryCount = loginState.retryCount + 1;
      if (newRetryCount >= MAX_RETRY_ATTEMPTS) {
        retryDisabled = true;
      }
      setState({ status: "error", error, retryCount: newRetryCount });
    } else {
      setState({ status: "error", error });
    }

    return null;
  }
}

/**
 * Logout: revoke LIFF session, sign out Supabase, clear session,
 * reset in-memory app state, redirect to home.
 *
 * Req 3.1: Full logout flow
 * Req 3.2: Remove all auth tokens, cached profile, LINE display data, reset state
 * Req 3.3: If network fails, still clear local data + show warning
 * Req 3.4: No auth tokens or user-identifiable data remain
 *
 * @returns {Promise<void>}
 */
export async function logout() {
  logInfo("LoginService: starting logout");

  let networkError = false;

  // 1. Revoke LIFF session (LINE logout)
  try {
    if (window.liff && window.liff.isLoggedIn()) {
      window.liff.logout();
      logInfo("LoginService: LIFF session revoked");
    }
  } catch (err) {
    logWarn("LoginService: LIFF logout failed (non-critical)", err.message);
    networkError = true;
  }

  // 2. Sign out Supabase (via Session_Manager.clearSession)
  //    clearSession() already handles: supabase.auth.signOut() + localStorage cleanup
  try {
    await clearSession();
    logInfo("LoginService: Supabase session cleared");
  } catch (err) {
    logWarn("LoginService: clearSession failed (network issue), continuing local cleanup", err.message);
    networkError = true;
  }

  // 3. Additional storage cleanup for cached profile / LINE display data (Req 3.2, 3.4)
  try {
    // Remove any cached profile data
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem("jobthai-auth");
      localStorage.removeItem("jobthai-profile");
      localStorage.removeItem("jobthai-line-profile");
    }
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem("jobthai-auth");
      sessionStorage.removeItem("jobthai-profile");
      sessionStorage.removeItem("jobthai-line-profile");
    }
  } catch (err) {
    logWarn("LoginService: storage cleanup warning", err.message);
  }

  // 4. Reset in-memory app state (saved jobs, applications, LINE identity)
  setState({
    status: "idle",
    user: null,
    error: null,
    retryCount: 0,
  });

  // Reset retry flag for next session
  retryDisabled = false;

  logInfo("LoginService: in-memory state reset");

  // 5. Dispatch event for other modules to reset their in-memory state
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("jobthai:logout"));
  }

  // Req 3.3: If network failed, dispatch warning notification
  if (networkError) {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("jobthai:notification", {
          detail: {
            type: "warning",
            message: "ออกจากระบบแล้ว แต่เซิร์ฟเวอร์อาจยังไม่ได้รับแจ้ง",
          },
        })
      );
    }
  }

  // 6. Redirect to home
  if (typeof window !== "undefined") {
    window.location.href = "/";
  }
}

/**
 * Get the current login state (synchronous).
 * @returns {LoginState}
 */
export function getLoginState() {
  return { ...loginState };
}

/**
 * Subscribe to login state changes.
 * Returns an unsubscribe function.
 *
 * @param {(state: LoginState) => void} callback
 * @returns {() => void} Unsubscribe function
 */
export function onLoginStateChange(callback) {
  if (typeof callback !== "function") {
    throw new TypeError("onLoginStateChange expects a function callback");
  }
  stateListeners.add(callback);

  // Return unsubscribe function
  return () => {
    stateListeners.delete(callback);
  };
}
