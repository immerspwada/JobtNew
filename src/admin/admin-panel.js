/**
 * Admin Panel — Protected settings UI for operators
 *
 * Access control:
 *   1. User must be authenticated (valid Supabase session)
 *   2. User's profiles.is_admin must be true
 *
 * If either check fails, redirects to home view without rendering admin content.
 *
 * Route: /admin (pathname-based, consistent with app routing in main.js)
 */

import { getSupabaseClient } from "../services/supabase.js";
import { getSession } from "../services/session-manager.js";

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

/** @type {'loading' | 'authorized' | 'denied'} */
let accessState = "loading";

/** @type {string|null} */
let accessError = null;

// ---------------------------------------------------------------------------
// Access Control
// ---------------------------------------------------------------------------

/**
 * Verify that the current user is authenticated AND is_admin = true.
 * Returns true if authorized, false otherwise.
 *
 * @returns {Promise<boolean>}
 */
async function verifyAdminAccess() {
  // 1. Check authentication
  const session = getSession();
  if (!session || !session.authenticated || !session.user) {
    return false;
  }

  // 2. Query profiles table for is_admin flag
  const supabase = getSupabaseClient();
  if (!supabase) {
    return false;
  }

  try {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("is_admin")
      .eq("id", session.user.id)
      .single();

    if (error || !profile) {
      return false;
    }

    return profile.is_admin === true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

/**
 * Render the loading state while verifying access.
 * @param {HTMLElement} container
 */
function renderLoading(container) {
  container.innerHTML = `
    <div class="admin-panel admin-panel--loading" role="status" aria-live="polite">
      <div class="admin-loading-spinner"></div>
      <p>กำลังตรวจสอบสิทธิ์...</p>
    </div>
  `;
}

/**
 * Render the main admin panel content.
 * @param {HTMLElement} container
 */
function renderAdminPanel(container) {
  container.innerHTML = `
    <div class="admin-panel">
      <header class="admin-header">
        <h1>⚙️ ตั้งค่าระบบ</h1>
        <p class="admin-subtitle">จัดการการตั้งค่า LINE LIFF และ Channel</p>
      </header>

      <section class="admin-section" id="admin-liff-section">
        <h2>🔗 LIFF ID</h2>
        <p class="admin-description">กำหนด LIFF ID สำหรับ LINE Login</p>
        <div class="admin-placeholder">
          <p>กำลังโหลดข้อมูล...</p>
        </div>
      </section>

      <section class="admin-section" id="admin-channel-section">
        <h2>📡 LINE Channel</h2>
        <p class="admin-description">กำหนด Channel ID และ Channel Secret</p>
        <div class="admin-placeholder">
          <p>กำลังโหลดข้อมูล...</p>
        </div>
      </section>

      <section class="admin-section" id="admin-import-section">
        <h2>📥 นำเข้าจาก Environment</h2>
        <p class="admin-description">นำเข้าค่า config จาก environment variables ที่ตั้งไว้</p>
        <div class="admin-placeholder">
          <p>กำลังโหลดข้อมูล...</p>
        </div>
      </section>

      <footer class="admin-footer">
        <button class="admin-back-btn" id="admin-back-btn">← กลับหน้าหลัก</button>
      </footer>
    </div>
  `;

  // Wire up back button
  const backBtn = container.querySelector("#admin-back-btn");
  if (backBtn) {
    backBtn.addEventListener("click", () => {
      navigateToHome();
    });
  }
}

/**
 * Render an error/denied state (should not normally be seen since we redirect).
 * @param {HTMLElement} container
 * @param {string} message
 */
function renderError(container, message) {
  container.innerHTML = `
    <div class="admin-panel admin-panel--error" role="alert">
      <p>⚠️ ${message}</p>
    </div>
  `;
}

// ---------------------------------------------------------------------------
// Navigation helpers
// ---------------------------------------------------------------------------

/**
 * Redirect to home view.
 * Uses history.pushState to stay consistent with the app's routing pattern.
 */
function navigateToHome() {
  if (window.location.pathname !== "/") {
    history.pushState({ view: "home" }, "", "/");
  }
  // Dispatch popstate so main.js picks up the navigation change
  window.dispatchEvent(new PopStateEvent("popstate", { state: { view: "home" } }));
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Initialize the admin panel.
 *
 * Performs access control checks and either:
 * - Renders the admin panel (if authorized)
 * - Redirects to home (if not authorized or not authenticated)
 *
 * @param {HTMLElement} container - The DOM element to render into
 * @returns {Promise<void>}
 */
export async function initAdminPanel(container) {
  if (!container) {
    console.error("[AdminPanel] No container element provided");
    return;
  }

  // Show loading state
  accessState = "loading";
  accessError = null;
  renderLoading(container);

  // Verify access
  const isAuthorized = await verifyAdminAccess();

  if (!isAuthorized) {
    // Redirect without rendering admin content (Req 6.2, 6.3)
    accessState = "denied";
    navigateToHome();
    return;
  }

  // User is authorized — render admin panel
  accessState = "authorized";
  renderAdminPanel(container);
}

/**
 * Check if the current user has admin access without rendering.
 * Useful for conditionally showing admin links.
 *
 * @returns {Promise<boolean>}
 */
export async function checkAdminAccess() {
  return verifyAdminAccess();
}
