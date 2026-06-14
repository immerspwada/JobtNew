/**
 * Session Manager — จัดการ Supabase session lifecycle
 *
 * Responsibilities:
 * - Restore/validate session from storage on app load
 * - Establish new sessions from token exchange
 * - Clear sessions on logout
 * - Notify subscribers of session state changes
 * - Handle offline: retain session, retry refresh on reconnect
 *
 * Works WITH the existing supabase.js client which already configures:
 *   storageKey: "jobthai-auth"
 *   autoRefreshToken: true
 *   persistSession: true
 *
 * Storage detection: localStorage → sessionStorage → no-persistence
 * (Handled by Supabase SDK's built-in storage + our StorageManager fallback)
 */

import { getSupabaseClient } from "./supabase.js";
import { logInfo, logWarn, logError } from "../utils/logger.js";

// ---------------------------------------------------------------------------
// Internal state
// ---------------------------------------------------------------------------

/** @type {import('./session-manager.js').SessionState} */
let currentState = {
  authenticated: false,
  user: null,
  expiresAt: null,
};

/** @type {Set<(state: SessionState) => void>} */
const listeners = new Set();

/** Whether we've set up the Supabase auth state listener */
let authListenerRegistered = false;

/** Supabase auth subscription (for cleanup) */
let authSubscription = null;

/** Whether we've set up the online/offline handlers */
let offlineHandlerRegistered = false;

// ---------------------------------------------------------------------------
// Storage detection helper (Req 2.6)
// ---------------------------------------------------------------------------

/**
 * Detect available storage mechanism.
 * Priority: localStorage → sessionStorage → null (no persistence)
 */
function detectStorage() {
  try {
    if (typeof localStorage !== "undefined") {
      const testKey = "__session_storage_test__";
      localStorage.setItem(testKey, "1");
      localStorage.removeItem(testKey);
      return "localStorage";
    }
  } catch {
    // localStorage not available
  }

  try {
    if (typeof sessionStorage !== "undefined") {
      const testKey = "__session_storage_test__";
      sessionStorage.setItem(testKey, "1");
      sessionStorage.removeItem(testKey);
      return "sessionStorage";
    }
  } catch {
    // sessionStorage not available
  }

  return null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function setState(newState) {
  currentState = { ...newState };
  listeners.forEach((cb) => {
    try {
      cb(currentState);
    } catch (err) {
      logError("SessionManager: listener error", err);
    }
  });
}

/**
 * Build SessionState from a Supabase session object.
 */
function sessionToState(session) {
  if (!session) {
    return { authenticated: false, user: null, expiresAt: null };
  }
  return {
    authenticated: true,
    user: session.user,
    expiresAt: session.expires_at ?? null,
  };
}

// ---------------------------------------------------------------------------
// Offline handling (Req 2.5)
// ---------------------------------------------------------------------------

function setupOfflineHandler() {
  if (offlineHandlerRegistered) return;
  if (typeof window === "undefined") return;

  window.addEventListener("online", handleOnline);
  offlineHandlerRegistered = true;
}

/**
 * When connectivity is restored, attempt to refresh the session.
 * If refresh fails (e.g. refresh token revoked), clear and redirect.
 */
async function handleOnline() {
  logInfo("SessionManager: connectivity restored, attempting session refresh");
  const supabase = getSupabaseClient();
  if (!supabase) return;

  try {
    const { data, error } = await supabase.auth.refreshSession();
    if (error) {
      logWarn("SessionManager: refresh on reconnect failed", error.message);
      // If refresh token is invalid/revoked → clear session (Req 2.3)
      if (
        error.message?.includes("Invalid Refresh Token") ||
        error.message?.includes("Refresh Token Not Found") ||
        error.status === 401
      ) {
        await clearSession();
        redirectToLogin();
      }
      return;
    }
    if (data?.session) {
      setState(sessionToState(data.session));
      logInfo("SessionManager: session refreshed after reconnect");
    }
  } catch (err) {
    logError("SessionManager: error refreshing on reconnect", err);
  }
}

function redirectToLogin() {
  // Dispatch custom event so Login_Service can handle redirect to LINE Login
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("jobthai:session-expired"));
  }
}

// ---------------------------------------------------------------------------
// Supabase auth state listener
// ---------------------------------------------------------------------------

function registerAuthListener() {
  if (authListenerRegistered) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    logInfo("SessionManager: auth state change →", event);

    switch (event) {
      case "SIGNED_IN":
      case "TOKEN_REFRESHED":
        setState(sessionToState(session));
        break;

      case "SIGNED_OUT":
        setState({ authenticated: false, user: null, expiresAt: null });
        break;

      default:
        // INITIAL_SESSION, USER_UPDATED, etc.
        if (session) {
          setState(sessionToState(session));
        }
        break;
    }
  });

  authSubscription = data?.subscription ?? null;
  authListenerRegistered = true;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Initialize session on app load (Req 2.1).
 * Checks storage, validates expiry, restores session within 3 seconds.
 *
 * @returns {Promise<SessionState>}
 */
export async function initSession() {
  const storageType = detectStorage();
  logInfo("SessionManager: storage detected →", storageType ?? "none (no persistence)");

  const supabase = getSupabaseClient();
  if (!supabase) {
    logWarn("SessionManager: Supabase client not available");
    setState({ authenticated: false, user: null, expiresAt: null });
    return currentState;
  }

  // Register the auth state listener for future changes
  registerAuthListener();

  // Set up offline handler (Req 2.5)
  setupOfflineHandler();

  try {
    // Restore session — Supabase SDK reads from storage automatically
    // Use a 3-second timeout to meet Req 2.1
    const sessionPromise = supabase.auth.getSession();
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Session restore timeout")), 3000)
    );

    const { data, error } = await Promise.race([sessionPromise, timeoutPromise]);

    if (error) {
      logWarn("SessionManager: getSession error", error.message);
      setState({ authenticated: false, user: null, expiresAt: null });
      return currentState;
    }

    const session = data?.session;

    if (!session) {
      // No stored session
      setState({ authenticated: false, user: null, expiresAt: null });
      return currentState;
    }

    // Validate expiry (Req 2.1)
    const now = Math.floor(Date.now() / 1000);
    const expiresAt = session.expires_at;

    if (expiresAt && expiresAt <= now) {
      // Access token expired — attempt refresh (Req 2.2)
      logInfo("SessionManager: access token expired, attempting refresh");

      // Check if we're offline (Req 2.5)
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        logWarn("SessionManager: offline — retaining expired session for cached content");
        setState(sessionToState(session));
        return currentState;
      }

      const { data: refreshData, error: refreshError } =
        await supabase.auth.refreshSession();

      if (refreshError) {
        logWarn("SessionManager: refresh failed", refreshError.message);
        // Refresh token expired/revoked → clear and redirect (Req 2.3)
        await clearSession();
        redirectToLogin();
        return currentState;
      }

      if (refreshData?.session) {
        setState(sessionToState(refreshData.session));
        logInfo("SessionManager: session refreshed successfully");
        return currentState;
      }
    }

    // Session is still valid
    setState(sessionToState(session));
    return currentState;
  } catch (err) {
    if (err.message === "Session restore timeout") {
      logWarn("SessionManager: session restore exceeded 3s timeout");
    } else {
      logError("SessionManager: initSession error", err);
    }
    setState({ authenticated: false, user: null, expiresAt: null });
    return currentState;
  }
}

/**
 * Establish a new session from token exchange (Req 1.7).
 * Called after Login_Service receives tokens from Token_Exchange_API.
 *
 * @param {string} accessToken
 * @param {string} refreshToken
 * @returns {Promise<object>} The authenticated user
 */
export async function establishSession(accessToken, refreshToken) {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error("Supabase client not available");
  }

  // Register listener if not yet done
  registerAuthListener();
  setupOfflineHandler();

  const { data, error } = await supabase.auth.setSession({
    access_token: accessToken,
    refresh_token: refreshToken,
  });

  if (error) {
    throw error;
  }

  if (!data?.session?.user) {
    throw new Error("Session establishment failed — no user returned");
  }

  // setState will be called by the auth state listener (SIGNED_IN event)
  // but we also set it explicitly for immediate callers
  setState(sessionToState(data.session));

  return data.session.user;
}

/**
 * Clear all session data (Req 3.1, 3.2).
 * Removes tokens from storage and resets in-memory state.
 *
 * @returns {Promise<void>}
 */
export async function clearSession() {
  const supabase = getSupabaseClient();

  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch (err) {
      // Even if network signOut fails, we still clear local data (Req 3.3)
      logWarn("SessionManager: signOut API call failed, clearing locally", err.message);
    }
  }

  // Manually remove the namespaced storage key in case signOut didn't clear it
  removeStorageKey("jobthai-auth");

  // Reset state
  setState({ authenticated: false, user: null, expiresAt: null });
}

/**
 * Get the current session state (synchronous).
 *
 * @returns {SessionState}
 */
export function getSession() {
  return { ...currentState };
}

/**
 * Subscribe to session state changes.
 * Returns an unsubscribe function.
 *
 * @param {(state: SessionState) => void} callback
 * @returns {() => void} Unsubscribe function
 */
export function onSessionChange(callback) {
  if (typeof callback !== "function") {
    throw new TypeError("onSessionChange expects a function callback");
  }
  listeners.add(callback);

  // Return unsubscribe function
  return () => {
    listeners.delete(callback);
  };
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Remove the jobthai-auth key from available storage (Req 2.4).
 */
function removeStorageKey(key) {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}
