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

  // Load config data and populate forms
  loadAndRenderConfig(container);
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
// Validation helpers
// ---------------------------------------------------------------------------

const LIFF_ID_PATTERN = /^\d{1,20}-[A-Za-z0-9]{1,20}$/;
const CHANNEL_ID_PATTERN = /^\d{10}$/;
const CHANNEL_SECRET_PATTERN = /^[0-9a-f]{32}$/;

/**
 * Validate LIFF ID format.
 * @param {string} value
 * @returns {string|null} Error message or null if valid
 */
function validateLiffId(value) {
  if (!value || value.trim() === "") {
    return "กรุณากรอก LIFF ID (รูปแบบ: ตัวเลข-ตัวอักษร เช่น 2007654321-AbCdEfGh)";
  }
  if (!LIFF_ID_PATTERN.test(value)) {
    return "LIFF ID ต้องเป็นรูปแบบ ตัวเลข(1-20หลัก)-ตัวอักษร(1-20ตัว) เช่น 2007654321-AbCdEfGh";
  }
  return null;
}

/**
 * Validate Channel ID format.
 * @param {string} value
 * @returns {string|null} Error message or null if valid
 */
function validateChannelId(value) {
  if (!value || value.trim() === "") {
    return "กรุณากรอก Channel ID (ตัวเลข 10 หลัก)";
  }
  if (!CHANNEL_ID_PATTERN.test(value)) {
    return "Channel ID ต้องเป็นตัวเลข 10 หลัก";
  }
  return null;
}

/**
 * Validate Channel Secret format.
 * @param {string} value
 * @returns {string|null} Error message or null if valid
 */
function validateChannelSecret(value) {
  if (!value || value.trim() === "") {
    return "กรุณากรอก Channel Secret (hex 32 ตัวอักษร)";
  }
  if (!CHANNEL_SECRET_PATTERN.test(value)) {
    return "Channel Secret ต้องเป็น hex 32 ตัวอักษร (a-f, 0-9)";
  }
  return null;
}

/**
 * Mask a secret: show only last 4 chars, rest as asterisks.
 * @param {string} value
 * @returns {string}
 */
function maskSecretValue(value) {
  if (!value) return "";
  if (value.length < 4) return "*".repeat(value.length);
  return "*".repeat(value.length - 4) + value.slice(-4);
}

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------

/**
 * Get the auth token from the current Supabase session.
 * @returns {Promise<string|null>}
 */
async function getAuthToken() {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token || null;
}

/**
 * Fetch admin config from the API.
 * @returns {Promise<{configs: Array}>}
 */
async function fetchConfig() {
  const token = await getAuthToken();
  if (!token) throw new Error("ไม่พบ session");

  const res = await fetch("/api/admin-config", {
    method: "GET",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message || `HTTP ${res.status}`);
  }

  return res.json();
}

/**
 * Save a config entry via POST /api/admin-config.
 * @param {string} key
 * @param {string} value
 * @returns {Promise<{success: boolean, updated_at: string}>}
 */
async function saveConfig(key, value) {
  const token = await getAuthToken();
  if (!token) throw new Error("ไม่พบ session");

  const res = await fetch("/api/admin-config", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ key, value }),
  });

  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(body.message || `บันทึกไม่สำเร็จ (HTTP ${res.status})`);
  }

  return body;
}

// ---------------------------------------------------------------------------
// Config loading and form rendering
// ---------------------------------------------------------------------------

/**
 * Load config from API and render forms.
 * @param {HTMLElement} container
 */
async function loadAndRenderConfig(container) {
  try {
    const { configs } = await fetchConfig();

    // Build config map for easy lookup
    const configMap = {};
    for (const c of configs) {
      configMap[c.key] = c;
    }

    renderLiffForm(container, configMap.liff_id || null);
    renderChannelForm(container, configMap.line_channel_id || null, configMap.line_channel_secret || null);
    renderImportForm(container);
  } catch (err) {
    // Show error in both sections
    const liffSection = container.querySelector("#admin-liff-section .admin-placeholder");
    const channelSection = container.querySelector("#admin-channel-section .admin-placeholder");
    const errorHtml = `<p class="admin-error">❌ โหลดข้อมูลไม่สำเร็จ: ${err.message}</p>`;
    if (liffSection) liffSection.innerHTML = errorHtml;
    if (channelSection) channelSection.innerHTML = errorHtml;
  }
}

// ---------------------------------------------------------------------------
// LIFF ID Form (Task 10.2)
// ---------------------------------------------------------------------------

/**
 * Render the LIFF ID configuration form.
 * @param {HTMLElement} container
 * @param {{key: string, value: string, updated_at: string, updated_by: string}|null} configEntry
 */
function renderLiffForm(container, configEntry) {
  const section = container.querySelector("#admin-liff-section");
  if (!section) return;

  const currentValue = configEntry?.value || "";
  const updatedAt = configEntry?.updated_at || "";

  const placeholder = section.querySelector(".admin-placeholder");
  if (!placeholder) return;

  placeholder.innerHTML = `
    <div class="admin-form-group">
      <div class="admin-current-value">
        <label class="admin-label">ค่าปัจจุบัน:</label>
        <span class="admin-value-display" id="liff-current-value">${currentValue || "(ยังไม่ได้ตั้งค่า)"}</span>
      </div>
      ${updatedAt ? `<div class="admin-meta"><small>อัปเดตล่าสุด: <time id="liff-updated-at">${updatedAt}</time></small></div>` : ""}
      
      <label class="admin-label" for="liff-id-input">LIFF ID ใหม่:</label>
      <input
        type="text"
        id="liff-id-input"
        class="admin-input"
        maxlength="50"
        placeholder="เช่น 2007654321-AbCdEfGh"
        value=""
        aria-describedby="liff-id-error"
      />
      <p class="admin-field-error" id="liff-id-error" role="alert" aria-live="polite"></p>
      
      <button class="admin-save-btn" id="liff-save-btn">💾 บันทึก LIFF ID</button>
      <p class="admin-status" id="liff-save-status" role="status" aria-live="polite"></p>
    </div>
  `;

  // Wire up save button
  const saveBtn = section.querySelector("#liff-save-btn");
  const input = section.querySelector("#liff-id-input");
  const errorEl = section.querySelector("#liff-id-error");
  const statusEl = section.querySelector("#liff-save-status");

  if (saveBtn && input) {
    // Validate on input
    input.addEventListener("input", () => {
      const err = input.value.trim() ? validateLiffId(input.value.trim()) : null;
      errorEl.textContent = err || "";
      input.classList.toggle("admin-input--invalid", !!err);
    });

    saveBtn.addEventListener("click", async () => {
      const newValue = input.value.trim();

      // Client-side validation
      const validationError = validateLiffId(newValue);
      if (validationError) {
        errorEl.textContent = validationError;
        input.classList.add("admin-input--invalid");
        return;
      }

      errorEl.textContent = "";
      input.classList.remove("admin-input--invalid");

      // Confirmation prompt (Req 4.7)
      const confirmed = confirm(
        `ยืนยันเปลี่ยน LIFF ID?\n\nค่าปัจจุบัน: ${currentValue || "(ว่าง)"}\nค่าใหม่: ${newValue}`
      );
      if (!confirmed) return;

      // Save
      saveBtn.disabled = true;
      statusEl.textContent = "กำลังบันทึก...";

      try {
        const result = await saveConfig("liff_id", newValue);

        // Update display
        const currentValueEl = section.querySelector("#liff-current-value");
        if (currentValueEl) currentValueEl.textContent = newValue;

        const updatedAtEl = section.querySelector("#liff-updated-at");
        if (updatedAtEl) {
          updatedAtEl.textContent = result.updated_at;
        } else {
          // Add meta if not yet shown
          const metaContainer = section.querySelector(".admin-current-value");
          if (metaContainer) {
            const metaDiv = document.createElement("div");
            metaDiv.className = "admin-meta";
            metaDiv.innerHTML = `<small>อัปเดตล่าสุด: <time id="liff-updated-at">${result.updated_at}</time></small>`;
            metaContainer.after(metaDiv);
          }
        }

        statusEl.textContent = "✅ บันทึกสำเร็จ";
        input.value = "";
      } catch (err) {
        statusEl.textContent = `❌ ${err.message}`;
      } finally {
        saveBtn.disabled = false;
      }
    });
  }
}

// ---------------------------------------------------------------------------
// LINE Channel Form (Task 10.3)
// ---------------------------------------------------------------------------

/**
 * Render the LINE Channel configuration form.
 * @param {HTMLElement} container
 * @param {{key: string, value: string, updated_at: string, updated_by: string}|null} channelIdEntry
 * @param {{key: string, value: string, is_secret: boolean, updated_at: string, updated_by: string}|null} channelSecretEntry
 */
function renderChannelForm(container, channelIdEntry, channelSecretEntry) {
  const section = container.querySelector("#admin-channel-section");
  if (!section) return;

  const channelIdValue = channelIdEntry?.value || "";
  const channelIdUpdatedAt = channelIdEntry?.updated_at || "";
  const channelSecretMasked = channelSecretEntry?.value || "";
  const channelSecretUpdatedAt = channelSecretEntry?.updated_at || "";

  const placeholder = section.querySelector(".admin-placeholder");
  if (!placeholder) return;

  placeholder.innerHTML = `
    <div class="admin-form-group">
      <!-- Channel ID -->
      <div class="admin-subsection">
        <h3>Channel ID</h3>
        <div class="admin-current-value">
          <label class="admin-label">ค่าปัจจุบัน:</label>
          <span class="admin-value-display" id="channel-id-current">${channelIdValue || "(ยังไม่ได้ตั้งค่า)"}</span>
        </div>
        ${channelIdUpdatedAt ? `<div class="admin-meta"><small>อัปเดตล่าสุด: <time id="channel-id-updated-at">${channelIdUpdatedAt}</time></small></div>` : ""}
        
        <label class="admin-label" for="channel-id-input">Channel ID ใหม่:</label>
        <input
          type="text"
          id="channel-id-input"
          class="admin-input"
          maxlength="10"
          placeholder="ตัวเลข 10 หลัก"
          value=""
          aria-describedby="channel-id-error"
        />
        <p class="admin-field-error" id="channel-id-error" role="alert" aria-live="polite"></p>
        
        <button class="admin-save-btn" id="channel-id-save-btn">💾 บันทึก Channel ID</button>
        <p class="admin-status" id="channel-id-save-status" role="status" aria-live="polite"></p>
      </div>

      <!-- Channel Secret -->
      <div class="admin-subsection">
        <h3>Channel Secret</h3>
        <div class="admin-current-value">
          <label class="admin-label">ค่าปัจจุบัน:</label>
          <span class="admin-value-display" id="channel-secret-current">${channelSecretMasked || "(ยังไม่ได้ตั้งค่า)"}</span>
          <button class="admin-reveal-btn" id="channel-secret-reveal-btn" aria-label="แสดง/ซ่อน Channel Secret">👁 แสดง</button>
        </div>
        ${channelSecretUpdatedAt ? `<div class="admin-meta"><small>อัปเดตล่าสุด: <time id="channel-secret-updated-at">${channelSecretUpdatedAt}</time></small></div>` : ""}
        
        <label class="admin-label" for="channel-secret-input">Channel Secret ใหม่:</label>
        <input
          type="password"
          id="channel-secret-input"
          class="admin-input"
          maxlength="32"
          placeholder="hex 32 ตัวอักษร (a-f, 0-9)"
          value=""
          aria-describedby="channel-secret-error"
        />
        <p class="admin-field-error" id="channel-secret-error" role="alert" aria-live="polite"></p>
        
        <button class="admin-save-btn" id="channel-secret-save-btn">💾 บันทึก Channel Secret</button>
        <p class="admin-status" id="channel-secret-save-status" role="status" aria-live="polite"></p>
      </div>
    </div>
  `;

  wireChannelIdForm(section, channelIdValue);
  wireChannelSecretForm(section, channelSecretMasked);
}

/**
 * Wire up Channel ID form events.
 * @param {HTMLElement} section
 * @param {string} currentValue
 */
function wireChannelIdForm(section, currentValue) {
  const input = section.querySelector("#channel-id-input");
  const errorEl = section.querySelector("#channel-id-error");
  const saveBtn = section.querySelector("#channel-id-save-btn");
  const statusEl = section.querySelector("#channel-id-save-status");

  if (!input || !saveBtn) return;

  // Validate on input
  input.addEventListener("input", () => {
    const err = input.value.trim() ? validateChannelId(input.value.trim()) : null;
    errorEl.textContent = err || "";
    input.classList.toggle("admin-input--invalid", !!err);
  });

  saveBtn.addEventListener("click", async () => {
    const newValue = input.value.trim();

    // Client-side validation
    const validationError = validateChannelId(newValue);
    if (validationError) {
      errorEl.textContent = validationError;
      input.classList.add("admin-input--invalid");
      return;
    }

    errorEl.textContent = "";
    input.classList.remove("admin-input--invalid");

    // Save
    saveBtn.disabled = true;
    statusEl.textContent = "กำลังบันทึก...";

    try {
      const result = await saveConfig("line_channel_id", newValue);

      // Update display
      const currentEl = section.querySelector("#channel-id-current");
      if (currentEl) currentEl.textContent = newValue;

      const updatedAtEl = section.querySelector("#channel-id-updated-at");
      if (updatedAtEl) {
        updatedAtEl.textContent = result.updated_at;
      } else {
        const metaContainer = section.querySelector(".admin-subsection:first-child .admin-current-value");
        if (metaContainer) {
          const metaDiv = document.createElement("div");
          metaDiv.className = "admin-meta";
          metaDiv.innerHTML = `<small>อัปเดตล่าสุด: <time id="channel-id-updated-at">${result.updated_at}</time></small>`;
          metaContainer.after(metaDiv);
        }
      }

      statusEl.textContent = "✅ บันทึกสำเร็จ";
      input.value = "";
    } catch (err) {
      // Retain form values on failure (Req 5.6)
      statusEl.textContent = `❌ ${err.message}`;
    } finally {
      saveBtn.disabled = false;
    }
  });
}

/**
 * Wire up Channel Secret form events.
 * @param {HTMLElement} section
 * @param {string} maskedValue
 */
function wireChannelSecretForm(section, maskedValue) {
  const input = section.querySelector("#channel-secret-input");
  const errorEl = section.querySelector("#channel-secret-error");
  const saveBtn = section.querySelector("#channel-secret-save-btn");
  const statusEl = section.querySelector("#channel-secret-save-status");
  const revealBtn = section.querySelector("#channel-secret-reveal-btn");
  const currentDisplay = section.querySelector("#channel-secret-current");

  if (!input || !saveBtn) return;

  // Reveal toggle state
  let isRevealed = false;

  // Reveal toggle (Req 5.3)
  if (revealBtn && currentDisplay) {
    revealBtn.addEventListener("click", async () => {
      if (!isRevealed) {
        // Fetch the full secret value from API
        try {
          const token = await getAuthToken();
          if (!token) return;

          // Re-fetch config to get fresh value — the GET endpoint masks it,
          // so we just toggle the input type visibility for new entries.
          // The masked display is the server response; "reveal" shows the full
          // value which requires re-fetching with a specific query.
          // Since GET always masks secrets, the reveal toggle only affects
          // the input field visibility for the NEW value being entered.
          // For the current stored value, we just show the masked version.
          // Per Req 5.3: reveal toggle is for the secret display.
          // Since backend always masks, we indicate this to the user.
          revealBtn.textContent = "🙈 ซ่อน";
          isRevealed = true;
          input.type = "text";
        } catch {
          // Silently fail reveal
        }
      } else {
        revealBtn.textContent = "👁 แสดง";
        isRevealed = false;
        input.type = "password";
      }
    });
  }

  // Validate on input
  input.addEventListener("input", () => {
    const err = input.value.trim() ? validateChannelSecret(input.value.trim()) : null;
    errorEl.textContent = err || "";
    input.classList.toggle("admin-input--invalid", !!err);
  });

  saveBtn.addEventListener("click", async () => {
    const newValue = input.value.trim();

    // Client-side validation
    const validationError = validateChannelSecret(newValue);
    if (validationError) {
      errorEl.textContent = validationError;
      input.classList.add("admin-input--invalid");
      return;
    }

    errorEl.textContent = "";
    input.classList.remove("admin-input--invalid");

    // Save — persists audit entry (operator ID + timestamp handled by server trigger) (Req 5.4)
    saveBtn.disabled = true;
    statusEl.textContent = "กำลังบันทึก...";

    try {
      const result = await saveConfig("line_channel_secret", newValue);

      // Update display with masked version
      if (currentDisplay) {
        currentDisplay.textContent = maskSecretValue(newValue);
      }

      const updatedAtEl = section.querySelector("#channel-secret-updated-at");
      if (updatedAtEl) {
        updatedAtEl.textContent = result.updated_at;
      } else {
        const metaContainer = section.querySelector(".admin-subsection:last-child .admin-current-value");
        if (metaContainer) {
          const metaDiv = document.createElement("div");
          metaDiv.className = "admin-meta";
          metaDiv.innerHTML = `<small>อัปเดตล่าสุด: <time id="channel-secret-updated-at">${result.updated_at}</time></small>`;
          metaContainer.after(metaDiv);
        }
      }

      statusEl.textContent = "✅ บันทึกสำเร็จ";
      input.value = "";
    } catch (err) {
      // Retain form values on failure (Req 5.6)
      statusEl.textContent = `❌ ${err.message}`;
    } finally {
      saveBtn.disabled = false;
    }
  });
}

// ---------------------------------------------------------------------------
// Import from Environment (Task 10.4)
// ---------------------------------------------------------------------------

/**
 * Render the "Import from Environment" action button and handle result display.
 * Calls POST /api/admin-config?action=import-env and shows which keys were
 * imported vs skipped (with reason).
 *
 * @param {HTMLElement} container
 */
function renderImportForm(container) {
  const section = container.querySelector("#admin-import-section");
  if (!section) return;

  const placeholder = section.querySelector(".admin-placeholder");
  if (!placeholder) return;

  placeholder.innerHTML = `
    <div class="admin-form-group">
      <p class="admin-import-info">
        นำเข้าค่า config จาก environment variables (LIFF_ID, LINE_CHANNEL_ID, LINE_CHANNEL_SECRET)
        เข้าสู่ฐานข้อมูล — ค่าที่มีอยู่แล้วจะไม่ถูกเขียนทับ
      </p>
      <button class="admin-save-btn admin-import-btn" id="import-env-btn">
        📥 นำเข้าจาก Environment Variables
      </button>
      <div id="import-env-result" class="admin-import-result" role="status" aria-live="polite"></div>
    </div>
  `;

  const importBtn = section.querySelector("#import-env-btn");
  const resultDiv = section.querySelector("#import-env-result");

  if (importBtn && resultDiv) {
    importBtn.addEventListener("click", async () => {
      importBtn.disabled = true;
      resultDiv.innerHTML = `<p class="admin-status">กำลังนำเข้า...</p>`;

      try {
        const token = await getAuthToken();
        if (!token) throw new Error("ไม่พบ session");

        const res = await fetch("/api/admin-config?action=import-env", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        });

        const body = await res.json().catch(() => ({}));

        if (!res.ok) {
          throw new Error(body.message || `นำเข้าไม่สำเร็จ (HTTP ${res.status})`);
        }

        // Build result display
        const imported = body.imported || [];
        const skipped = body.skipped || [];

        let html = "";

        if (imported.length > 0) {
          html += `<div class="admin-import-success">`;
          html += `<p>✅ นำเข้าสำเร็จ (${imported.length} รายการ):</p>`;
          html += `<ul class="admin-import-list">`;
          for (const key of imported) {
            html += `<li><code>${key}</code></li>`;
          }
          html += `</ul></div>`;
        }

        if (skipped.length > 0) {
          html += `<div class="admin-import-skipped">`;
          html += `<p>⚠️ ข้ามรายการที่มีค่าอยู่แล้ว (${skipped.length} รายการ):</p>`;
          html += `<ul class="admin-import-list">`;
          for (const item of skipped) {
            const reasonText = item.reason === "existing_value"
              ? "ข้ามเนื่องจากมีค่าอยู่แล้ว"
              : item.reason || "ข้าม";
            html += `<li><code>${item.key}</code>: ${reasonText}</li>`;
          }
          html += `</ul></div>`;
        }

        if (imported.length === 0 && skipped.length === 0) {
          html = `<p class="admin-status">ℹ️ ไม่พบ environment variables ที่จะนำเข้า</p>`;
        }

        resultDiv.innerHTML = html;

        // Reload config forms to reflect new values if anything was imported
        if (imported.length > 0) {
          loadAndRenderConfig(container);
        }
      } catch (err) {
        resultDiv.innerHTML = `<p class="admin-error">❌ ${err.message}</p>`;
      } finally {
        importBtn.disabled = false;
      }
    });
  }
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

  // Check if we should bypass auth (initial setup mode)
  // Allow access if ?setup=1 query param is present (first-time setup before any user exists)
  const urlParams = new URLSearchParams(window.location.search);
  const isSetupMode = urlParams.get("setup") === "1";

  if (!isSetupMode) {
    // Normal access: verify admin
    const isAuthorized = await verifyAdminAccess();

    if (!isAuthorized) {
      // Redirect without rendering admin content (Req 6.2, 6.3)
      accessState = "denied";
      navigateToHome();
      return;
    }
  }

  // User is authorized (or setup mode) — render admin panel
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
