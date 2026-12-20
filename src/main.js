/**
 * JobThai Go — Main Application Entry Point
 * Single source of truth for all UI rendering and state management.
 */

import { ICONS } from "./components/icons.js";
import { authService, jobService, savedService, applicationService } from "./services/backend.js";
import { track, trackError } from "./services/analytics.js";
import { StorageManager } from "./managers/StorageManager.js";
import { debounce } from "./utils/helpers.js";
import { renderFilterSheet } from "./components/FilterSheet.js";
import { renderCard } from "./components/JobCard.js";
import { renderJobDetailSheet, isDemoJob } from "./components/JobDetailSheet.js";
import { initSwipeToClose, animateOut } from "./components/BottomSheet.js";
import { confirmSheet } from "./lib/confirm.js";
import { initPullToRefresh } from "./lib/pull.js";
import { slideIn, stepIn, pop } from "./lib/motion.js";
import { reloadWhenSafe } from "./lib/update.js";
import { createBack } from "./lib/back.js";
import { renderSavedJobsScreen } from "./components/SavedJobsScreen.js";
import { renderApplicationsScreen } from "./components/ApplicationsScreen.js";
import { renderProfileScreen, renderMatchRow } from "./components/ProfileScreen.js";
import { escapeHtml, sanitizeInput, validateEmail, validatePhone, validateSalary } from "./utils/validation.js";
import { isLiffEnabled, isSupabaseEnabled, config, loadConfig } from "./config.js";
import { lineLogin, lineLogout, isLoggedInLine, getLineProfile, isLiffConfigured, initLiff } from "./services/liff.js";
import { loginWithLine, logout, getLoginState, onLoginStateChange } from "./services/login.js";
import { initSession, getSession } from "./services/session-manager.js";
import { setLineSession, getLineLinkedProfile, resetSupabaseClient } from "./services/supabase.js";
import { PROVINCES, nearestProvince, placeLabel, areaFromZip } from "./lib/geo.js";
import { profileCompletion, rankJobs, bestMatches } from "./lib/match.js";
import { profileApi, compressImage } from "./services/identity.js";
// Admin panel moved to standalone admin.html — no longer part of SPA

// ─── Constants ───────────────────────────────────────────────────────────────

const MATCH_PAGE = 3;
const MATCH_MAX = 12;
const STORAGE_PROFILE_KEY = "jobthai-profile";
// Same list the employer posting form offers, so every posted job is reachable by a chip.
const savingJobs = new Set();
const CATEGORIES = ["ทั้งหมด", "ขาย/บริการ", "ช่าง/โรงงาน", "เทคโนโลยี", "ออกแบบ", "การตลาด", "การเงิน", "อื่น ๆ"];
const WORK_MODES = ["ทั้งหมด", "Remote", "Hybrid", "On-site"];
const SALARY_OPTIONS = ["ทั้งหมด", "10,000+", "15,000+", "25,000+", "50,000+"];
// Service area: the three southern border provinces only.
const ALL_PROVINCES = "ทั้ง 3 จังหวัด";
const LOCATIONS = [...PROVINCES, ALL_PROVINCES];
const STORAGE_LOCATION_KEY = "jobthai-location";

// Resolves once the background auth/user-data load of bootstrap() has finished.
let authReadyResolve = () => {};
const authReadyPromise = new Promise((resolve) => { authReadyResolve = resolve; });

function loadSavedLocation() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_LOCATION_KEY) || "null");
    return LOCATIONS.includes(saved?.value) ? saved.value : null;
  } catch {
    return null;
  }
}

const DEFAULT_PROFILE = {
  name: "",
  email: "",
  phone: "",
  resume: "",
  title: "",
  location: "",
};

// ─── State ───────────────────────────────────────────────────────────────────

const storage = StorageManager.getInstance();

const state = {
  view: "home",
  search: "",
  category: "ทั้งหมด",
  location: loadSavedLocation() || ALL_PROVINCES,
  filters: { mode: "ทั้งหมด", salary: "ทั้งหมด" },
  jobs: [],
  saved: [],
  applications: [],
  profile: storage.loadData(STORAGE_PROFILE_KEY) || { ...DEFAULT_PROFILE },
  selectedJob: null,
  applyStep: 1,
  draft: { cover: "", start: "ภายใน 30 วัน", expected: "" },
  loading: true,
  verification: { loaded: false, status: "none", note: "", selfieUrl: null },
  _jobLoadError: null,
  // LINE auth state
  line: {
    linked: false,
    loading: false,
    displayName: "",
    pictureUrl: "",
  },
};

// ─── DOM refs ─────────────────────────────────────────────────────────────────

const content   = document.getElementById("content");
const backdrop  = document.getElementById("sheet-backdrop");
const jobSheet  = document.getElementById("job-sheet");
const filterSheet = document.getElementById("filter-sheet");
const applySheet  = document.getElementById("apply-sheet");
const toastEl     = document.getElementById("toast");
/** Keep every area selector (top bar and the one inside the search row) in sync. */
function updateLocationLabel() {
  document.querySelectorAll(".location strong").forEach((el) => { el.textContent = state.location; });
}
const locationChip = () =>
  `<button class="location inline" aria-label="เปลี่ยนพื้นที่ค้นหางาน"><svg class="loc-pin" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z"/><circle cx="12" cy="10" r="2.3"/></svg><strong>${esc(state.location)}</strong><svg class="loc-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 9.5l5.5 5.5 5.5-5.5"/></svg></button>`;

// ─── Utilities ────────────────────────────────────────────────────────────────

/** Escape HTML to prevent XSS */
const esc = escapeHtml;

function cleanText(value) {
  return sanitizeInput(String(value ?? "")).trim();
}

function readInputValue(id) {
  return cleanText(document.getElementById(id)?.value);
}

function persistProfile(updates) {
  state.profile = {
    ...state.profile,
    ...updates,
  };
  storage.saveData(STORAGE_PROFILE_KEY, state.profile);
}

function validateProfileInput({ name, email, phone }, { requireName = false, requireEmail = false, requirePhone = false } = {}) {
  if (requireName && !name) {
    return "กรุณากรอกชื่อ-นามสกุล";
  }
  if (requireEmail && !email) {
    return "กรุณากรอกอีเมล";
  }
  if (requirePhone && !phone) {
    return "กรุณากรอกเบอร์โทรศัพท์ เพื่อให้นายจ้างติดต่อกลับ";
  }
  if (email && !validateEmail(email)) {
    return "กรุณากรอกอีเมลให้ถูกต้อง";
  }
  if (phone && !validatePhone(phone)) {
    return "กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง";
  }
  return null;
}

/** Show toast notification */
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toastEl.classList.remove("show"), 2400);
}

/** Show warning toast (visible for 3+ seconds per Req 3.3) */
function showWarningToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add("show", "toast-warning");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toastEl.classList.remove("show", "toast-warning");
  }, 4000); // 4 seconds to satisfy ≥3s requirement
}

const back = createBack();

/** Open a bottom sheet. The phone's back button closes it; from the apply form it returns to the job. */
function openLayer(layer) {
  const under = layer !== jobSheet && back.has("job-sheet") ? jobSheet : null;
  back.open(layer.id, () => {
    if (!under) { hideLayers(); return; }
    animateOut(layer);
    layer.classList.add("hidden");
    under.classList.remove("hidden");
  });
  backdrop.classList.remove("hidden");
  layer.classList.remove("hidden");
  document.body.style.overflow = "hidden";
  // Move focus into the sheet itself (screen readers start at its top), not onto its first control:
  // focusing a button made it look selected, and focusing a pre-filled field popped the phone keyboard over the form.
  setTimeout(() => {
    if (!layer.hasAttribute("tabindex")) layer.setAttribute("tabindex", "-1");
    layer.focus({ preventScroll: true });
  }, 200);
}

/** Close all bottom sheets */
function closeLayers() {
  hideLayers();
  back.closeAll();
}

function hideLayers() {
  const added = ["location-sheet", "profile-edit-sheet"].map((id) => document.getElementById(id));
  [backdrop, jobSheet, filterSheet, applySheet, ...added].forEach(animateOut);
  [backdrop, jobSheet, filterSheet, applySheet].forEach((l) => l.classList.add("hidden"));
  added.forEach((l) => l?.remove());
  document.body.style.overflow = "";
}

// ─── Tabs: each remembers how far it was scrolled ─────────────────────────────

const scrollOf = {};
const TABS = ["home", "saved", "applications", "profile"]; // as laid out in the bottom bar
let chipsX = 0; // the category row's own sideways scroll
const keepChips = () => { const c = content.querySelector(".chips"); if (c) chipsX = c.scrollLeft; };

function showView(view, { top = false } = {}) {
  scrollOf[state.view] = window.scrollY;
  keepChips();
  const dir = TABS.indexOf(view) > TABS.indexOf(state.view) ? 1 : -1;
  state.view = view;
  render();
  window.scrollTo(0, top ? 0 : scrollOf[view] || 0);
  slideIn(content, dir);
}

/** Tab tapped. The tab that is already open goes back to its top instead. */
function goToView(view, opts) {
  if (view === state.view) {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: still ? "auto" : "smooth" });
    return;
  }
  syncUrl(view);
  showView(view, opts);
}

// We restore the position ourselves (the browser's own guess runs before the list is drawn), also after a reload.
const SCROLL_KEY = "jobthai-scroll";
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
window.addEventListener("pagehide", () => {
  try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ view: state.view, y: window.scrollY })); } catch { /* private mode */ }
});
function restoreScroll() {
  const how = performance.getEntriesByType?.("navigation")[0]?.type;
  if (how !== "reload" && how !== "back_forward") return;
  try {
    const last = JSON.parse(sessionStorage.getItem(SCROLL_KEY) || "null");
    if (last?.view === state.view) window.scrollTo(0, last.y);
  } catch { /* nothing saved */ }
}

/** Get job from state by id */
const getJob = (id) => state.jobs.find((j) => j.id === id) || state.applications.find((a) => a.jobId === id && a.job)?.job;

// state.jobs can also hold closed/expired jobs the user applied to (so their applications still
// show the job). Only open jobs are offered for browsing, saving and applying.
const isOpenJob = (job) =>
  (!job.status || job.status === "published") &&
  (!job.expires_at || new Date(job.expires_at) > new Date());

// ─── SVG Icons ────────────────────────────────────────────────────────────────

const iconSave = () =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>`;

const iconSearch = () =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m21 21-4.5-4.5M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14"/></svg>`;

// ─── Filtering ────────────────────────────────────────────────────────────────

function filteredJobs() {
  const term = state.search.trim().toLowerCase();
  return state.jobs.filter((job) => {
    if (!isOpenJob(job)) return false;
    const textMatch =
      !term ||
      `${job.title} ${job.company} ${job.location}`.toLowerCase().includes(term);
    const catMatch =
      state.category === "ทั้งหมด" || job.category === state.category;
    const modeMatch =
      state.filters.mode === "ทั้งหมด" || job.mode === state.filters.mode;
    const locMatch =
      state.location === ALL_PROVINCES
        ? PROVINCES.some((p) => job.location?.includes(p))
        : job.location?.includes(state.location);
    const salaryMin = job.salary_min || 0;
    const salaryMatch =
      state.filters.salary === "ทั้งหมด" ||
      salaryMin >= Number.parseInt(String(state.filters.salary).replace(/\D/g, ""), 10);
    return textMatch && catMatch && modeMatch && locMatch && salaryMatch;
  });
}

// ─── Skeleton Loader ──────────────────────────────────────────────────────────

function renderSkeleton() {
  const skeletonCard = `
    <div class="job-card skeleton-card">
      <div class="job-head">
        <div class="skeleton skeleton-logo"></div>
        <div class="job-title">
          <div class="skeleton skeleton-title"></div>
          <div class="skeleton skeleton-subtitle"></div>
        </div>
      </div>
      <div class="tags"><div class="skeleton skeleton-tag"></div><div class="skeleton skeleton-tag"></div></div>
      <div class="skeleton skeleton-footer"></div>
    </div>`;
  content.innerHTML = `
    <section class="hero">
      <h1 class="sr-only">ค้นหางานที่ใช่ เริ่มอนาคตใหม่วันนี้</h1>
      <div class="search-row">
        ${locationChip()}
        <label class="search-box">
          <span class="search-icon">${iconSearch()}</span>
          <input type="search" placeholder="กำลังโหลด…" disabled aria-label="กำลังโหลด">
        </label>
        <button class="filter-button" disabled aria-label="กรองงาน">
          <svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M10 18h4"/></svg>
        </button>
      </div>
    </section>
    <div class="section-heading"><h2>กำลังโหลดงาน…</h2></div>
    <div class="job-list">${skeletonCard.repeat(3)}</div>`;
}

// ─── Empty State ──────────────────────────────────────────────────────────────

function renderEmpty(title, subtitle, icon = "search", actionsHtml = "") {
  return `
    <div class="empty">
      <div class="circle">${ICONS[icon] || ICONS.search}</div>
      <h2>${esc(title)}</h2>
      <p>${esc(subtitle)}</p>
      ${actionsHtml ? `<div class="empty-actions">${actionsHtml}</div>` : ""}
    </div>`;
}

// ─── Load Error State ─────────────────────────────────────────────────────────

function renderLoadError(err) {
  const reason = err?.message || "ไม่ทราบสาเหตุ";
  const isNetwork = reason.includes("fetch") || reason.includes("network") || reason.includes("Failed");
  const hint = isNetwork
    ? "ตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่"
    : "กรุณาลองรีเฟรชหน้าเว็บ";

  console.error("[renderLoadError] reason:", reason);

  content.innerHTML = `
    <div class="empty">
      <div class="circle">${ICONS.alert}</div>
      <h2>ไม่สามารถโหลดข้อมูลได้</h2>
      <p>${esc(hint)}</p>
      <button class="primary" id="retry-load-btn" style="margin-top:16px;min-width:140px">
        ลองใหม่
      </button>
    </div>`;

  document.getElementById("retry-load-btn")?.addEventListener("click", () => {
    // reset supabase client singleton + re-run bootstrap
    resetSupabaseClient();
    bootstrap().catch((e) => {
      trackError(e, { scope: "bootstrap_retry" });
      console.error("[bootstrap retry] still failing:", e);
      renderLoadError(e);
    });
  });
}

// ─── Job Card ─────────────────────────────────────────────────────────────────
// Wraps the imported renderCard, injecting live state (saved/applied).
function cardHtml(job) {
  const saved = state.saved.includes(job.id);
  const applied = state.applications.some((a) => a.jobId === job.id);
  return renderCard(job, saved, applied);
}

// ─── Screen: Home ─────────────────────────────────────────────────────────────

function renderHome() {
  const found = filteredJobs();
  // No search typed: put the jobs that fit the user's profile (position / area) first.
  const list = state.search.trim() ? found : rankJobs(found, state.profile);
  keepChips();
  content.innerHTML = `
    <section class="hero">
      <h1 class="sr-only">ค้นหางานที่ใช่ เริ่มอนาคตใหม่วันนี้</h1>
      <div class="search-row">
        ${locationChip()}
        <label class="search-box">
          <span class="search-icon">${iconSearch()}</span>
          <input id="search" type="search" value="${esc(state.search)}"
            placeholder="ค้นหา" aria-label="ค้นหางาน">
        </label>
        <button id="filters" class="filter-button" aria-label="กรองงาน">
          <svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M10 18h4"/></svg>
        </button>
      </div>
    </section>
    <div class="chips" role="list" aria-label="หมวดหมู่งาน">
      ${CATEGORIES.map((cat) =>
        `<button class="chip ${state.category === cat ? "active" : ""}" data-category="${cat}"
          role="listitem" aria-pressed="${state.category === cat}">${esc(cat)}</button>`
      ).join("")}
    </div>
    <div class="section-heading">
      <h2>งานแนะนำสำหรับคุณ</h2>
      <span>${list.length} ตำแหน่ง</span>
    </div>
    <div class="job-list">
      ${list.length
        ? list.map(cardHtml).join("") + hiddenByFiltersNote(found.length)
        : state._jobLoadError
          ? renderEmpty("ไม่สามารถเชื่อมต่อฐานข้อมูลได้", state._jobLoadError, "alert")
          : state.jobs.length === 0
            ? renderNoJobsYet()
            : renderEmpty(
                "ไม่พบงานที่ตรงกับการค้นหา",
                state.location !== ALL_PROVINCES ? `ยังไม่มีงานที่ตรงเงื่อนไขใน${state.location}` : "ลองปรับตัวกรองหรือคำค้นหา",
                "search",
                `${state.location !== ALL_PROVINCES ? `<button class="secondary" data-loc="${ALL_PROVINCES}">ดูทั้ง 3 จังหวัด</button>` : ""}
                 <button class="secondary" data-clear-filters="1">ล้างตัวกรอง</button>`
              )}
    </div>`;
  content.querySelector(".chips").scrollLeft = chipsX;
}

// Public link of the LINE Official Account (the same one the server uses for notifications).
const LINE_OA_ADD_URL = "https://line.me/R/ti/p/@065dwirp";

/** No job on the site at all (e.g. launch day): give both kinds of visitor a next step, never a dead end. */
function renderNoJobsYet() {
  return `<div class="nojobs">
    <h2>ยังไม่มีงานเปิดรับตอนนี้</h2>
    <p>งานใหม่ในปัตตานี ยะลา นราธิวาส กำลังทยอยเข้ามา</p>
    <div class="nojobs-card">
      <b>หางานอยู่?</b>
      <span>เพิ่มเพื่อน LINE ไว้ เราแจ้งงานใหม่ให้ทาง LINE</span>
      <a class="line-btn" href="${LINE_OA_ADD_URL}" target="_blank" rel="noopener" data-track="add_line_nojobs">เพิ่มเพื่อน LINE รับแจ้งงานใหม่</a>
    </div>
    <div class="nojobs-card">
      <b>เป็นเจ้าของร้าน / บริษัท?</b>
      <span>ลงประกาศหาคนทำงาน กรอกข้อมูลร้านและงานในครั้งเดียว ผู้สมัครติดต่อคุณทางโทรศัพท์และ LINE</span>
      <a class="secondary-link" href="/employer">ลงประกาศหาคนทำงาน</a>
    </div>
  </div>`;
}

/** Open jobs that the current area / category / filters / search hide — never let a job vanish silently. */
function hiddenByFiltersNote(shown) {
  const hidden = state.jobs.filter(isOpenJob).length - shown;
  if (hidden <= 0) return "";
  return `<div class="hidden-note">มีอีก ${hidden} ตำแหน่งที่ถูกซ่อนด้วย${state.location !== ALL_PROVINCES ? `พื้นที่ (${esc(state.location)}) หรือ` : ""}ตัวกรอง
    <button class="secondary" data-show-all="1">ดูงานทั้งหมด</button></div>`;
}

function isRealUser(sessionState) {
  return Boolean(state.line.linked || (sessionState.authenticated && !sessionState.user?.is_anonymous));
}

// ─── Screen: Saved ────────────────────────────────────────────────────────────

function renderSaved() {
  // Check authentication
  const sessionState = getSession();
  const isAuthenticated = isRealUser(sessionState);

  if (!isAuthenticated) {
    // Show login prompt for saved jobs
    content.innerHTML = `
      <h1 class="page-title">งานที่บันทึก</h1>
      <section class="menu-card line-login-card">
        <div class="line-login-prompt">
          <div class="line-login-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="28" height="28" fill="#fff"><path d="M19.952 11.062C19.952 7.148 16.023 4 11.178 4c-4.845 0-8.774 3.148-8.774 7.062 0 3.49 3.095 6.416 7.277 6.972.283.062.668.19.765.435.088.222.058.57.028.796l-.124.743c-.038.221-.175.866.76.472.934-.394 5.039-2.966 6.875-5.078 1.268-1.39 1.946-2.906 1.946-4.34z"/></svg>
          </div>
          <div>
            <strong>เข้าสู่ระบบเพื่อดูงานที่บันทึก</strong>
            <p>บันทึกงานและเข้าถึงได้จากทุกที่ด้วยบัญชี LINE</p>
          </div>
        </div>
        <button class="line-login-btn" id="line-login-btn" aria-label="เข้าสู่ระบบด้วย LINE">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="white" aria-hidden="true"><path d="M19.952 11.062C19.952 7.148 16.023 4 11.178 4c-4.845 0-8.774 3.148-8.774 7.062 0 3.49 3.095 6.416 7.277 6.972.283.062.668.19.765.435.088.222.058.57.028.796l-.124.743c-.038.221-.175.866.76.472.934-.394 5.039-2.966 6.875-5.078 1.268-1.39 1.946-2.906 1.946-4.34z"/></svg>
          เข้าสู่ระบบด้วย LINE
        </button>
      </section>`;
    return;
  }

  const appliedIds = state.applications.map((a) => a.jobId);
  content.innerHTML = renderSavedJobsScreen(
    state.jobs.filter((job) => isOpenJob(job) && state.saved.includes(job.id)),
    state.saved,
    appliedIds
  );
}

// ─── Screen: Applications ────────────────────────────────────────────────────

function renderApplications() {
  // Check authentication
  const sessionState = getSession();
  const isAuthenticated = isRealUser(sessionState);

  if (!isAuthenticated) {
    // Show login prompt for applications
    content.innerHTML = `
      <h1 class="page-title">ใบสมัครของฉัน</h1>
      <section class="menu-card line-login-card">
        <div class="line-login-prompt">
          <div class="line-login-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="28" height="28" fill="#fff"><path d="M19.952 11.062C19.952 7.148 16.023 4 11.178 4c-4.845 0-8.774 3.148-8.774 7.062 0 3.49 3.095 6.416 7.277 6.972.283.062.668.19.765.435.088.222.058.57.028.796l-.124.743c-.038.221-.175.866.76.472.934-.394 5.039-2.966 6.875-5.078 1.268-1.39 1.946-2.906 1.946-4.34z"/></svg>
          </div>
          <div>
            <strong>เข้าสู่ระบบเพื่อดูใบสมัครของคุณ</strong>
            <p>ติดตามสถานะใบสมัครของคุณได้จากทุกที่</p>
          </div>
        </div>
        <button class="line-login-btn" id="line-login-btn" aria-label="เข้าสู่ระบบด้วย LINE">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="white" aria-hidden="true"><path d="M19.952 11.062C19.952 7.148 16.023 4 11.178 4c-4.845 0-8.774 3.148-8.774 7.062 0 3.49 3.095 6.416 7.277 6.972.283.062.668.19.765.435.088.222.058.57.028.796l-.124.743c-.038.221-.175.866.76.472.934-.394 5.039-2.966 6.875-5.078 1.268-1.39 1.946-2.906 1.946-4.34z"/></svg>
          เข้าสู่ระบบด้วย LINE
        </button>
      </section>`;
    return;
  }

  content.innerHTML = renderApplicationsScreen(state.applications, getJob);
}

// ─── Screen: Profile ──────────────────────────────────────────────────────────

function renderProfile() {
  // Check authentication status
  const sessionState = getSession();
  const isAuthenticated = isRealUser(sessionState);

  // Session may have become ready after bootstrap: fetch verification once per render pass if missing.
  if (isAuthenticated && !state.verification.loaded && !verifyLoading && !state._verifyTried) {
    state._verifyTried = true;
    loadVerification();
  }

  const p = state.profile;
  const { pct: completionPct, missing } = profileCompletion(p);
  const openJobs = state.jobs.filter(isOpenJob);
  // Best matches only (not already applied); 3 are shown, "show more" reveals the rest in pages of 3.
  state._matchPool = bestMatches(openJobs.filter((j) => !state.applications.some((a) => a.jobId === j.id)), p, MATCH_MAX);
  const stats = {
    applied: state.applications.length,
    waiting: state.applications.filter((a) => !a.status || a.status === "submitted").length,
    saved: state.saved.length,
  };

  // Check Login_Service state for error feedback (Req 9.1, 9.2, 9.3, 9.5)
  const loginStateNow = getLoginState();
  const hasError = loginStateNow.status === "error" && loginStateNow.error;
  const isConfigMissing = hasError && loginStateNow.error.code === "config_missing";

  // Render base profile screen
  content.innerHTML = renderProfileScreen(p, completionPct, {
    linked: isAuthenticated, // Show as linked if session exists OR LINE linked
    loading: state.line.loading,
    displayName: state.line.displayName || p.name,
    pictureUrl: state.line.pictureUrl,
    verification: state.verification,
    missing,
    stats,
    matches: state._matchPool.slice(0, MATCH_PAGE),
    moreMatches: Math.max(0, state._matchPool.length - MATCH_PAGE),
  });
  state._matchShown = MATCH_PAGE;

  // If config missing: hide login button and show setup message (Req 1.11, 9.5)
  if (isConfigMissing && !isAuthenticated) {
    const loginBtn = document.getElementById("line-login-btn");
    if (loginBtn) loginBtn.style.display = "none";

    const loginCard = content.querySelector(".line-login-card");
    if (loginCard) {
      const errorBanner = document.createElement("div");
      errorBanner.className = "login-error-banner";
      errorBanner.setAttribute("role", "alert");
      errorBanner.innerHTML = `
        <p class="login-error-message">⚠️ ระบบยังไม่ได้ตั้งค่า LINE Login</p>
        <p class="login-error-hint">กรุณาติดต่อผู้ดูแลระบบ</p>`;
      loginCard.appendChild(errorBanner);
    }
  }
  // If other error: show error banner with retry button (Req 1.8, 9.2)
  else if (hasError && !isAuthenticated) {
    const loginCard = content.querySelector(".line-login-card");
    if (loginCard) {
      const retryCount = loginStateNow.retryCount || 0;
      const canRetry = loginStateNow.error.code === "network" && retryCount < 3;
      const retryDisabledMsg = retryCount >= 3;

      const errorBanner = document.createElement("div");
      errorBanner.className = "login-error-banner";
      errorBanner.setAttribute("role", "alert");
      errorBanner.innerHTML = `
        <p class="login-error-message">❌ ${esc(loginStateNow.error.message)}</p>
        ${canRetry
          ? `<button class="login-retry-btn" id="login-retry-btn">ลองอีกครั้ง</button>`
          : retryDisabledMsg
            ? `<button class="login-retry-btn" disabled>กรุณาลองใหม่ภายหลัง</button>`
            : ""}`;
      loginCard.appendChild(errorBanner);
    }
  }
}

// ─── Master Render ─────────────────────────────────────────────────────────────

function render() {
  // Update nav active state
  document.querySelectorAll(".nav-item").forEach((btn) =>
    btn.classList.toggle("active", btn.dataset.view === state.view)
  );
  // Update location button text
  updateLocationLabel();
  document.body.dataset.view = state.view;

  switch (state.view) {
    case "home":         return renderHome();
    case "saved":        return renderSaved();
    case "applications": return renderApplications();
    case "profile":      return renderProfile();
    // "admin" view removed — use standalone /admin page (admin.html) instead
  }
}

// ─── Detail Sheet ─────────────────────────────────────────────────────────────

/** Share (or copy) a link that opens this job directly. */
async function shareJob(job) {
  if (!job) return;
  const url = `${location.origin}/job/${encodeURIComponent(job.id)}`; // /job/… carries the job in link previews
  const text = `${job.title} · ${job.company} (${job.location}) ${job.salary}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: job.title, text, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    showToast("คัดลอกลิงก์งานแล้ว");
  } catch (err) {
    if (err?.name === "AbortError") return; // user closed the share sheet
    showToast(url);
  }
  track("job_share", { jobId: job.id });
}

/** A LINE card for one job, with a button that opens it inside LINE. */
function jobFlex(job, link) {
  const cut = (s, n) => (String(s || "").length > n ? String(s).slice(0, n - 1) + "…" : String(s || ""));
  return {
    type: "flex",
    altText: cut(`งาน: ${job.title} · ${job.company}`, 380),
    contents: {
      type: "bubble",
      body: { type: "box", layout: "vertical", spacing: "sm", contents: [
        { type: "text", text: cut(job.title, 80), weight: "bold", size: "lg", wrap: true },
        { type: "text", text: cut(`${job.company} · ${job.location}`, 120), size: "sm", color: "#677477", wrap: true },
        ...(job.salary ? [{ type: "text", text: cut(job.salary, 60), size: "md", weight: "bold", color: "#00799b", wrap: true }] : []),
      ] },
      footer: { type: "box", layout: "vertical", contents: [
        { type: "button", style: "primary", color: "#00B8E6", action: { type: "uri", label: "ดูงานและสมัคร", uri: link } },
      ] },
    },
  };
}

/**
 * Send a job to a LINE chat. The link is a LIFF URL, so it opens inside the LINE app with login ready.
 * Inside LINE it goes as a card through LINE's own friend/group picker; elsewhere as text via line.me/R/share.
 */
async function shareToLine(job) {
  if (!job) return;
  const link = config.liffId
    ? `https://liff.line.me/${config.liffId}?job=${encodeURIComponent(job.id)}`
    : `${location.origin}/job/${encodeURIComponent(job.id)}`;
  track("job_share_line", { jobId: job.id });
  if (isLiffConfigured() && /\bLine\//i.test(navigator.userAgent)) {
    try {
      await initLiff();
      if (window.liff.isApiAvailable("shareTargetPicker")) {
        const r = await window.liff.shareTargetPicker([jobFlex(job, link)], { isMultiple: true });
        if (r) showToast("ส่งงานให้เพื่อนแล้ว");
        return; // r is false when the person closed the picker
      }
    } catch (err) {
      console.warn("[share]", err?.message || err); // fall back to the share link below
    }
  }
  const text = `${job.title} · ${job.company} (${job.location})\n${job.salary}\n${link}`;
  window.open(`https://line.me/R/share?text=${encodeURIComponent(text)}`, "_blank", "noopener");
}

/** Job id from a shared link: ?job=... directly, or wrapped by LIFF as ?liff.state=?job=... */
function sharedJobId() {
  const q = new URLSearchParams(location.search);
  if (q.get("job")) return q.get("job");
  const wrapped = q.get("liff.state");
  return wrapped ? new URLSearchParams(wrapped.replace(/^[^?]*\?/, "")).get("job") : null;
}

/**
 * Open the job named in ?job=... (shared link), then clean the URL.
 * A job missing from the (possibly older) list is asked for directly, so a job published a moment
 * ago still opens instead of being reported as closed.
 */
async function openSharedJob() {
  const id = sharedJobId();
  if (!id) return;
  history.replaceState(history.state, "", location.pathname);
  let job = getJob(id);
  if (!job || !isOpenJob(job)) {
    try {
      const res = await fetch(`/api/jobs?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      if (res.ok) {
        job = await res.json();
        state.jobs = [job, ...state.jobs.filter((j) => j.id !== job.id)];
        render();
      }
    } catch { /* offline: fall through to the message below */ }
  }
  if (job && isOpenJob(job)) showDetail(job);
  else showToast("งานนี้ปิดรับสมัครแล้วหรือไม่พบ");
}

function showDetail(job) {
  if (!job) return;
  // Count a view only when the sheet opens (not when it re-renders after "save").
  if (jobSheet.classList.contains("hidden") || state.selectedJob?.id !== job.id) track("job_view", { jobId: job.id });
  state.selectedJob = job;
  const saved = state.saved.includes(job.id);
  const applied = state.applications.some((a) => a.jobId === job.id);
  jobSheet.innerHTML = renderJobDetailSheet(job, saved, applied);
  openLayer(jobSheet);
}

// ─── Filter Sheet ─────────────────────────────────────────────────────────────

function showFilters() {
  filterSheet.innerHTML = renderFilterSheet(
    state.filters,
    { workModes: WORK_MODES, salaryOptions: SALARY_OPTIONS }
  );
  openLayer(filterSheet);
}

// ─── GPS default area ─────────────────────────────────────────────────────────

/**
 * Use the visitor's GPS as the default area. Skipped when they already picked an area
 * themselves. Coordinates are never stored or sent anywhere — only the resulting province name is used.
 */
const PLACE_KEY = "jobthai-place";

function showPlace(label) {
  const el = document.getElementById("place-label");
  if (!el) return;
  el.textContent = label ? `ตำแหน่งของคุณ: ${label}` : "";
  document.querySelectorAll(".location").forEach((b) => { b.title = label ? `ตำแหน่งของคุณ: ${label}` : ""; });
  el.hidden = !label;
}

/** Show the visitor's current district next to the area selector (label only; coordinates are not kept). */
async function updateCurrentPlace(coords) {
  const label = await placeLabel(coords.latitude, coords.longitude);
  showPlace(label);
  try { label ? sessionStorage.setItem(PLACE_KEY, label) : sessionStorage.removeItem(PLACE_KEY); } catch { /* private mode */ }
}

/** Re-use the label from earlier in this visit, or refresh silently when GPS is already allowed. */
function restoreCurrentPlace() {
  try { showPlace(sessionStorage.getItem(PLACE_KEY)); } catch { /* private mode */ }
  if (!("geolocation" in navigator) || !navigator.permissions?.query) return;
  navigator.permissions.query({ name: "geolocation" }).then((p) => {
    if (p.state !== "granted") return;
    navigator.geolocation.getCurrentPosition(({ coords }) => updateCurrentPlace(coords), () => {}, { timeout: 8000, maximumAge: 10 * 60 * 1000 });
  }).catch(() => {});
}

function applyGpsDefaultLocation() {
  restoreCurrentPlace();
  if (loadSavedLocation() || !("geolocation" in navigator)) return;
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      updateCurrentPlace(coords);
      if (loadSavedLocation()) return; // user chose manually while we were waiting
      const province = nearestProvince(coords.latitude, coords.longitude);
      if (!province || province === state.location) return;
      state.location = province;
      updateLocationLabel();
      render();
      showToast(`ใช้ตำแหน่งของคุณ: ${province}`);
      track("location_gps", { province });
    },
    () => { /* denied or unavailable: stay on "ทั้ง 3 จังหวัด" */ },
    { enableHighAccuracy: false, timeout: 8000, maximumAge: 10 * 60 * 1000 }
  );
}

// ─── Location Sheet ───────────────────────────────────────────────────────────

function showLocationPicker() {
  const locSheet = document.createElement("section");
  locSheet.className = "sheet compact";
  locSheet.id = "location-sheet";
  locSheet.setAttribute("role", "dialog");
  locSheet.setAttribute("aria-modal", "true");
  locSheet.setAttribute("aria-label", "เลือกพื้นที่ค้นหางาน");
  locSheet.innerHTML = `
    <div class="handle" role="presentation"></div>
    <h2 class="sheet-title">เลือกพื้นที่</h2>
    <div class="options" style="flex-direction:column;gap:0">
      ${LOCATIONS.map((loc) =>
        `<button class="location-option ${state.location === loc ? "location-option--active" : ""}"
          data-loc="${loc}">
          <span>${esc(loc)}</span>
          ${state.location === loc ? `<span style="color:var(--green)">✓</span>` : ""}
        </button>`
      ).join("")}
    </div>`;
  document.body.appendChild(locSheet);
  initSwipeToClose(locSheet, closeLayers);
  openLayer(locSheet);

  locSheet.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-loc]");
    if (!btn) return;
    state.location = btn.dataset.loc;
    try { localStorage.setItem(STORAGE_LOCATION_KEY, JSON.stringify({ value: state.location })); } catch { /* private mode */ }
    updateLocationLabel();
    closeLayers();
    render();
    track("location_change", { location: state.location });
  });
}

// ─── Profile Edit Sheet ────────────────────────────────────────────────────────

function showProfileEdit(focusId = "edit-name") {
  const p = state.profile;
  const editSheet = document.createElement("section");
  editSheet.className = "sheet";
  editSheet.id = "profile-edit-sheet";
  editSheet.setAttribute("role", "dialog");
  editSheet.setAttribute("aria-modal", "true");
  editSheet.setAttribute("aria-label", "แก้ไขโปรไฟล์");
  editSheet.innerHTML = `
    <div class="handle" role="presentation"></div>
    <h2 class="sheet-title">แก้ไขประวัติส่วนตัว</h2>
    <div class="field">
      <label for="edit-name">ชื่อ-นามสกุล</label>
      <input id="edit-name" type="text" value="${esc(p.name || "")}" placeholder="ชื่อ-นามสกุล">
    </div>
    <div class="field">
      <label for="edit-title">ตำแหน่งงาน</label>
      <input id="edit-title" type="text" value="${esc(p.title || "")}" placeholder="เช่น Product Designer">
    </div>
    <div class="field">
      <label for="edit-email">อีเมล</label>
      <input id="edit-email" type="email" value="${esc(p.email || "")}" placeholder="email@example.com">
    </div>
    <div class="field">
      <label for="edit-phone">เบอร์โทรศัพท์</label>
      <input id="edit-phone" type="tel" value="${esc(p.phone || "")}" placeholder="0XX-XXX-XXXX">
    </div>
    <div class="field">
      <label for="edit-zip">รหัสไปรษณีย์</label>
      <input id="edit-zip" type="text" inputmode="numeric" maxlength="5" autocomplete="postal-code" value="${esc(p.zip || "")}" placeholder="เช่น 96000">
      <div id="zip-result" class="zip-result" aria-live="polite"></div>
    </div>
    <button class="primary" id="save-profile">บันทึกข้อมูล</button>`;
  document.body.appendChild(editSheet);
  initSwipeToClose(editSheet, closeLayers);
  openLayer(editSheet);
  setTimeout(() => editSheet.querySelector(`#${focusId}`)?.focus(), 200);

  // Postal code → province + district, filled in automatically.
  const zipInput = document.getElementById("edit-zip");
  const zipOut = document.getElementById("zip-result");
  const pinSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21z"/><circle cx="12" cy="10" r="2.3"/></svg>';
  const setZip = (state, html) => { zipOut.dataset.state = state; zipOut.innerHTML = html; };
  const refreshZip = () => {
    const raw = zipInput.value.replace(/\D/g, "");
    if (raw !== zipInput.value) zipInput.value = raw;
    if (!raw) {
      return p.location && !p.zip
        ? setZip("note", `${pinSvg}<span>พื้นที่ตอนนี้: <b>${esc(p.location)}</b><small>กรอกรหัสไปรษณีย์เพื่อเปลี่ยน</small></span>`)
        : setZip("hint", "กรอกเลข 5 หลัก ระบบเติมจังหวัดและอำเภอให้อัตโนมัติ");
    }
    if (raw.length < 5) return setZip("hint", `กรอกอีก ${5 - raw.length} หลัก`);
    const chosen = document.getElementById("edit-district")?.value || p.district || "";
    const a = areaFromZip(raw, chosen);
    if (!a) return setZip("bad", `${pinSvg}<span>ไม่พบรหัสนี้ใน นราธิวาส ยะลา ปัตตานี<small>ตรวจเลขอีกครั้ง</small></span>`);
    if (a.districts.length > 1) {
      setZip(a.needsDistrict ? "pick" : "ok", `${pinSvg}<span>จังหวัด<b>${esc(a.province)}</b> · รหัสนี้มีหลายอำเภอ เลือกอำเภอของคุณ
        <select id="edit-district" aria-label="อำเภอ"><option value="">— เลือกอำเภอ —</option>${a.districts.map((d) => `<option value="${esc(d)}" ${d === a.district ? "selected" : ""}>${esc(d)}</option>`).join("")}</select></span>`);
      document.getElementById("edit-district").addEventListener("change", refreshZip);
    } else {
      setZip("ok", `${pinSvg}<span>อำเภอ<b>${esc(a.districts[0])}</b> · จังหวัด<b>${esc(a.province)}</b></span>`);
    }
  };
  zipInput.addEventListener("input", refreshZip);
  refreshZip();

  document.getElementById("save-profile")?.addEventListener("click", () => {
    let zip = "", district = "", location = p.location || "";
    const rawZip = zipInput.value.replace(/\D/g, "");
    if (rawZip) {
      const a = areaFromZip(rawZip, document.getElementById("edit-district")?.value || "");
      if (!a) { showToast("ไม่พบรหัสไปรษณีย์นี้ใน นราธิวาส ยะลา ปัตตานี"); return; }
      if (a.needsDistrict) { showToast("รหัสนี้ครอบคลุมหลายอำเภอ กรุณาเลือกอำเภอ"); return; }
      zip = rawZip; district = a.district; location = a.location;
    } else if (p.zip) { location = ""; district = ""; } // cleared on purpose; older free-text addresses are kept
    const updates = {
      name: readInputValue("edit-name"),
      title: readInputValue("edit-title"),
      email: readInputValue("edit-email"),
      phone: readInputValue("edit-phone"),
      zip,
      district,
      location,
    };
    const validationError = validateProfileInput(updates);
    if (validationError) {
      showToast(validationError);
      return;
    }
    persistProfile(updates);
    closeLayers();
    render();
    showToast("บันทึกโปรไฟล์เรียบร้อย");
    track("profile_save");
  });
}

// ─── Apply Flow (3 Steps) ─────────────────────────────────────────────────────

const PENDING_APPLY_KEY = "jobthai-pending-apply";
const PENDING_APPLY_TTL_MS = 30 * 60 * 1000;

function refreshProfileIfVisible() {
  if (state.view === "profile") renderProfile();
}

function renderApplyLoginGate(job) {
  applySheet.innerHTML = `
    <div class="handle" role="presentation"></div>
    <h2 class="sheet-title">เข้าสู่ระบบก่อนสมัครงาน</h2>
    <p class="field-hint">สมัครตำแหน่ง <strong>${escapeHtml(job.title)}</strong> ที่ ${escapeHtml(job.company)}<br>
      กรุณาเข้าสู่ระบบด้วย LINE เพื่อให้นายจ้างทราบว่าใครสมัครและติดต่อกลับได้</p>
    <ul class="gate-steps">
      <li>กดปุ่มสีเขียว แล้วอนุญาตใน LINE (ใช้เวลาไม่ถึงนาที)</li>
      <li>กรอกชื่อและเบอร์โทรหน้าเดียว ก็ส่งใบสมัครได้</li>
      <li>แนะนำให้เพิ่มเพื่อนบัญชี <b>bearjob</b> เมื่อ LINE ถาม เราจะแจ้งผลการสมัครให้คุณทาง LINE (ไม่เพิ่มก็สมัครได้ แต่จะไม่ได้รับแจ้ง)</li>
    </ul>
    <div class="apply-nav">
      <button class="secondary" id="apply-login-cancel">ยกเลิก</button>
      <button class="primary line-green" id="apply-login-btn">เข้าสู่ระบบด้วย LINE</button>
    </div>`;
  openLayer(applySheet);
}

function resumePendingApply() {
  let pending = null;
  try { pending = JSON.parse(localStorage.getItem(PENDING_APPLY_KEY) || "null"); } catch { /* ignore */ }
  localStorage.removeItem(PENDING_APPLY_KEY);
  if (!pending || Date.now() - pending.at > PENDING_APPLY_TTL_MS) return;
  const job = getJob(pending.jobId);
  if (!job || !isRealUser(getSession())) return;
  if (state.applications.some((a) => a.jobId === job.id)) { showToast("คุณเคยสมัครตำแหน่งนี้แล้ว"); return; }
  if (!isOpenJob(job)) { showToast("ประกาศนี้ปิดรับสมัครแล้ว"); return; }
  startApply(job);
}

// ─── Is this job still open? (asked of the server, not the list loaded when the page opened) ───
const JOBS_CACHE_KEY = "jobthai-jobs-cache";
function saveJobsCache() {
  try { localStorage.setItem(JOBS_CACHE_KEY, JSON.stringify({ t: Date.now(), jobs: state.jobs })); } catch { /* storage full */ }
}

/** Drop a job that the server says is closed / expired / gone, everywhere on this page. */
function dropClosedJob(id) {
  state.jobs = state.jobs.filter((j) => j.id !== id);
  saveJobsCache();
  closeLayers();
  render();
  showToast("ประกาศนี้ปิดรับสมัครแล้ว");
}

/**
 * true = open, false = closed (or removed), null = couldn't ask (offline). A page left open keeps the
 * list it loaded, so an admin may have closed the job since: ask the server before showing the form.
 * The unique query skips the CDN copy, which may be up to 30 s old.
 */
async function jobStillOpen(id) {
  try {
    const res = await fetch(`/api/jobs?id=${encodeURIComponent(id)}&fresh=${Date.now()}`, { cache: "no-store" });
    if (res.status === 404) return false;
    if (!res.ok) return null;
    return isOpenJob(await res.json());
  } catch { return null; }
}

/** Reload the job list when the visitor comes back to a page left open (at most once a minute). */
let jobsRefreshedAt = Date.now();
async function refreshJobsIfStale() {
  if (document.visibilityState !== "visible" || Date.now() - jobsRefreshedAt < 60000) return;
  jobsRefreshedAt = Date.now();
  try {
    const jobs = await jobService.listJobs();
    if (!Array.isArray(jobs)) return;
    state.jobs = jobs;
    saveJobsCache();
    if (state.selectedJob && !jobs.some((j) => j.id === state.selectedJob.id) && !applySheet.classList.contains("hidden")) {
      dropClosedJob(state.selectedJob.id);
      return;
    }
    if (state.view === "home") render();
  } catch { /* keep what we have */ }
}
document.addEventListener("visibilitychange", refreshJobsIfStale);
window.addEventListener("focus", refreshJobsIfStale);

/** Pulled down at the top: fetch everything this screen shows again. */
async function pullRefresh() {
  if (!navigator.onLine) { showToast("ไม่มีอินเทอร์เน็ต"); return; }
  try {
    const [jobs, saved, applications] = await Promise.all([
      jobService.listJobs(),
      savedService.listSaved().catch(() => state.saved),
      applicationService.listApplications().catch(() => state.applications),
    ]);
    if (Array.isArray(jobs)) { state.jobs = jobs; saveJobsCache(); jobsRefreshedAt = Date.now(); }
    state.saved = saved;
    state.applications = applications;
    loadVerification();
    render();
  } catch {
    showToast("โหลดใหม่ไม่สำเร็จ ลองอีกครั้ง");
  }
}
initPullToRefresh({ canPull: () => document.body.style.overflow !== "hidden" && !state.loading, onRefresh: pullRefresh });
window.addEventListener("offline", () => showWarningToast("ไม่มีอินเทอร์เน็ต ข้อมูลที่เห็นอาจไม่ล่าสุด"));
window.addEventListener("online", () => showToast("กลับมาออนไลน์แล้ว"));

async function startApply(job) {
  if (!job) return;
  if (!isOpenJob(job)) { showToast("ประกาศนี้ปิดรับสมัครแล้ว"); return; }
  if (isDemoJob(job)) { showToast("นี่คืองานตัวอย่าง ยังสมัครไม่ได้"); return; }
  if ((await jobStillOpen(job.id)) === false) { dropClosedJob(job.id); return; }
  track("apply_start", { jobId: job.id });
  // Don't mistake "login still loading" for "not logged in".
  await Promise.race([authReadyPromise, new Promise((r) => setTimeout(r, 6000))]);
  if (!isRealUser(getSession())) {
    state.selectedJob = job;
    jobSheet.classList.add("hidden");
    renderApplyLoginGate(job);
    return;
  }
  // Identity verification is optional: it only earns a "verified" badge that employers see first.
  if (!state.verification.loaded) loadVerification().catch(() => {});
  state.selectedJob = job;
  state.applyStep = 1;
  state.draft = { cover: "", start: "ทันที", expected: "" };
  jobSheet.classList.add("hidden");
  renderApplyStep();
  openLayer(applySheet);
}

const START_OPTIONS = ["ทันที", "ภายใน 30 วัน", "มากกว่า 30 วัน"];

/** Quick apply: one screen. Name and phone come from the profile; everything else is optional. */
function renderApplyStep() {
  const job = state.selectedJob;
  const p = state.profile;
  const verified = ["pending", "approved"].includes(state.verification?.status);
  applySheet.innerHTML = `
    <div class="handle" role="presentation"></div>
    <h2 class="sheet-title">สมัครด่วน</h2>
    <div class="qa-job"><b>${esc(job.title)}</b><span>${esc(job.company)}${job.salary ? ` · ${esc(job.salary)}` : ""}</span></div>
    <div class="field">
      <label for="app-name">ชื่อ-นามสกุล <span class="required-mark">*</span></label>
      <input id="app-name" type="text" autocomplete="name" value="${esc(p.name || "")}" placeholder="ชื่อ-นามสกุลของคุณ">
    </div>
    <div class="field">
      <label for="app-phone">เบอร์โทรที่นายจ้างโทรหาได้ <span class="required-mark">*</span></label>
      <input id="app-phone" type="tel" autocomplete="tel" inputmode="tel" value="${esc(p.phone || "")}" placeholder="0XX-XXX-XXXX">
    </div>
    <div class="field">
      <label>พร้อมเริ่มงาน</label>
      <div class="options" id="qa-start" role="radiogroup">${START_OPTIONS.map((o) => `<button type="button" class="option ${state.draft.start === o ? "selected" : ""}" role="radio" aria-checked="${state.draft.start === o}" data-start="${esc(o)}">${esc(o)}</button>`).join("")}</div>
    </div>
    <details class="qa-more" ${state.draft.cover ? "open" : ""}>
      <summary>เพิ่มข้อความถึงนายจ้าง <span class="optional-mark">(ไม่บังคับ)</span></summary>
      <div class="field"><textarea id="cover" maxlength="500" placeholder="เช่น มีประสบการณ์ขายหน้าร้าน 2 ปี บ้านอยู่ใกล้ร้าน">${esc(state.draft.cover)}</textarea></div>
    </details>
    ${verified ? "" : `<p class="field-hint qa-tip">ยืนยันตัวตนที่หน้าโปรไฟล์ภายหลังได้ ผู้สมัครที่ยืนยันแล้วจะมีป้ายและขึ้นก่อนในรายชื่อของนายจ้าง</p>`}
    <label class="consent-check apply-consent"><input type="checkbox" id="apply-consent">
      <span>ฉันยินยอมให้นายจ้างของงานนี้เห็นชื่อ เบอร์โทร และข้อความของฉัน เพื่อติดต่อเรื่องงาน ตาม<a href="/terms" target="_blank" rel="noopener">ข้อกำหนด</a>และ<a href="/privacy" target="_blank" rel="noopener">นโยบายความเป็นส่วนตัว</a></span>
    </label>
    <div class="apply-nav">
      <button class="secondary" id="cancel-apply">ยกเลิก</button>
      <button class="primary apply-next-btn" id="next-apply">ส่งใบสมัคร</button>
    </div>`;
  document.getElementById("qa-start")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-start]"); if (!b) return;
    state.draft.start = b.dataset.start;
    applySheet.querySelectorAll("[data-start]").forEach((x) => { const on = x === b; x.classList.toggle("selected", on); x.setAttribute("aria-checked", on); });
  });
}

// ─── Swipe-to-Close ───────────────────────────────────────────────────────────
// initSwipeToClose is imported from ./components/BottomSheet.js

// ─── Event Delegation ─────────────────────────────────────────────────────────

document.addEventListener("click", async (e) => {
  try {
    const target = e.target.closest(
      "button, article[data-detail], a"
    );
    if (!target) return;

    // Profile: reveal the next page of matched jobs (rendered only when asked, so the page stays light)
    if (target.dataset.moreMatches) {
      const next = state._matchPool.slice(state._matchShown, state._matchShown + MATCH_PAGE);
      document.getElementById("pf-jobs")?.insertAdjacentHTML("beforeend", next.map(renderMatchRow).join(""));
      state._matchShown += next.length;
      const left = state._matchPool.length - state._matchShown;
      if (left > 0) target.querySelector("span").textContent = `(${left})`;
      else target.remove();
      return;
    }

    // Shortcut tiles (e.g. profile stats) jump to another tab
    if (target.dataset.goto) {
      goToView(target.dataset.goto);
      return;
    }

    // Navigation
    if (target.matches(".nav-item")) {
      goToView(target.dataset.view);
      return;
    }

    // Job card → open detail
    if (target.matches("article[data-detail]")) {
      showDetail(getJob(target.dataset.detail));
      return;
    }

    // Save toggle
    if (target.dataset.save) {
      e.stopPropagation();
      if (savingJobs.has(target.dataset.save)) return; // second tap while the first is still saving
      savingJobs.add(target.dataset.save);
      let result;
      try { result = await savedService.toggleSaved(target.dataset.save); }
      finally { savingJobs.delete(target.dataset.save); }
      state.saved = result.saved;
      showToast(result.changedToSaved ? "บันทึกงานเรียบร้อย" : "นำออกจากงานที่บันทึกแล้ว");
      render();
      if (!jobSheet.classList.contains("hidden")) showDetail(getJob(target.dataset.save));
      if (result.changedToSaved) document.querySelectorAll(`[data-save="${CSS.escape(target.dataset.save)}"] svg`).forEach(pop);
      track("save_toggle", { jobId: target.dataset.save, saved: result.changedToSaved });
      return;
    }

    // Apply button
    if (target.dataset.share) {
      shareJob(getJob(target.dataset.share));
      return;
    }
    if (target.dataset.lineShare) {
      shareToLine(getJob(target.dataset.lineShare));
      return;
    }

    if (target.dataset.apply) {
      e.stopPropagation();
      startApply(getJob(target.dataset.apply));
      return;
    }

    // Filter button
    if (target.id === "filters") { showFilters(); return; }

    // Empty-state: reset search + filters (keeps the chosen province)
    if (target.dataset.showAll) {
      state.search = "";
      state.category = "ทั้งหมด";
      state.filters = { mode: "ทั้งหมด", salary: "ทั้งหมด" };
      state.location = ALL_PROVINCES;
      try { localStorage.setItem(STORAGE_LOCATION_KEY, JSON.stringify({ value: state.location })); } catch { /* private mode */ }
      render();
      return;
    }

    if (target.dataset.clearFilters) {
      state.search = "";
      state.category = "ทั้งหมด";
      state.filters = { mode: "ทั้งหมด", salary: "ทั้งหมด" };
      render();
      return;
    }

    // Category chip
    if (target.dataset.category) {
      state.category = target.dataset.category;
      render();
      stepIn(content.querySelectorAll(".job-list > *"));
      track("search_filter", { category: state.category });
      return;
    }

    // Filter options (mode / salary)
    if (target.dataset.mode) {
      state.filters.mode = target.dataset.mode;
      showFilters();
      return;
    }
    if (target.dataset.salary) {
      state.filters.salary = target.dataset.salary;
      showFilters();
      return;
    }

    // Apply filters
    if (target.id === "apply-filters") { closeLayers(); render(); stepIn(content.querySelectorAll(".job-list > *")); return; }

    // Clear filters
    if (target.id === "clear-filters") {
      state.filters = { mode: "ทั้งหมด", salary: "ทั้งหมด" };
      showFilters();
      return;
    }

    // Location picker
    if (target.closest(".location")) { showLocationPicker(); return; }

    // Profile edit
    if (target.dataset.profileEdit || target.id === "edit-profile-btn") {
      showProfileEdit(target.dataset.focus || "edit-name");
      return;
    }

    // Apply login gate
    if (target.closest("#apply-login-cancel")) { closeLayers(); return; }
    if (target.closest("#apply-login-btn")) {
      if (state.selectedJob) {
        localStorage.setItem(PENDING_APPLY_KEY, JSON.stringify({ jobId: state.selectedJob.id, at: Date.now() }));
      }
      await handleLineLogin();
      return;
    }

    // LINE Login
    if (target.closest("#line-login-btn")) {
      await handleLineLogin();
      return;
    }

    // LINE Login Retry (Req 1.8, 9.2)
    if (target.closest("#login-retry-btn")) {
      await handleLineLogin();
      return;
    }

    // LINE Logout
    if (target.closest("#line-logout-btn")) {
      await handleLineLogout();
      return;
    }

    // Identity verification
    if (target.id === "verify-open") { openVerifySheet(); return; }
    if (target.id === "verify-delete") { await deleteVerification(); return; }

    // Quick apply: cancel
    if (target.id === "cancel-apply") { closeLayers(); return; }

    // Quick apply: validate and send
    if (target.id === "next-apply") {
      const name = readInputValue("app-name");
      const phone = readInputValue("app-phone");
      const validationError = validateProfileInput(
        { name, email: state.profile.email || "", phone },
        { requireName: true, requireEmail: false, requirePhone: true }
      );
      if (validationError) { showToast(validationError); return; }
      if (!document.getElementById("apply-consent")?.checked) { showToast("กรุณาติ๊กยินยอมก่อนส่งใบสมัคร"); return; }
      persistProfile({ name, phone }); // next application is pre-filled
      state.draft.cover = cleanText(document.getElementById("cover")?.value).slice(0, 500);
      if (!isRealUser(getSession())) { renderApplyLoginGate(state.selectedJob); return; }
      if (state._submittingApplication) return; // ignore double taps while a submit is in flight
      state._submittingApplication = true;
      const btn = document.getElementById("next-apply");
      if (btn) { btn.disabled = true; btn.textContent = "กำลังส่ง…"; }
      let result;
      try {
        result = await applicationService.createApplication({
          jobId: state.selectedJob.id,
          expectedSalary: state.draft.expected || "ตามที่ประกาศ",
          startDateOption: state.draft.start,
          coverLetter: state.draft.cover,
          applicantName: name,
          applicantPhone: phone,
          applicantEmail: state.profile.email,
        });
      } catch (err) {
        trackError(err, { scope: "apply_submit" });
        if (err.expose && err.message === "ประกาศนี้ปิดรับสมัครแล้ว") { dropClosedJob(state.selectedJob.id); return; }
        showToast(err.expose ? err.message : "ส่งใบสมัครไม่สำเร็จ กรุณาลองอีกครั้ง");
        if (btn) { btn.disabled = false; btn.textContent = "ส่งใบสมัคร"; }
        return; // keep the form open so nothing the user typed is lost
      } finally {
        state._submittingApplication = false;
      }
      state.applications = await applicationService.listApplications().catch(() => state.applications);
      closeLayers();
      if (state.view === "applications") render();
      goToView("applications", { top: true });
      showToast(result.alreadyApplied ? "คุณเคยสมัครตำแหน่งนี้แล้ว" : "ส่งใบสมัครแล้ว นายจ้างจะติดต่อกลับทางโทรศัพท์หรือ LINE");
      track("apply_submit", { jobId: state.selectedJob.id, alreadyApplied: result.alreadyApplied, quick: true });
      return;
    }

  } catch (err) {
    trackError(err, { scope: "click_handler" });
    showToast("เกิดข้อผิดพลาด กรุณาลองอีกครั้ง");
  }
});

// ─── Search Input (debounced) ─────────────────────────────────────────────────

const handleSearchInput = debounce((value) => {
  state.search = value;
  renderHome();
  // Restore focus + cursor position
  const el = document.getElementById("search");
  if (el) {
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }
  track("search_input", { length: value.length });
}, 150);

content.addEventListener("input", (e) => {
  if (e.target.id === "search") handleSearchInput(e.target.value);
});

// ─── Backdrop / Close ─────────────────────────────────────────────────────────

backdrop.addEventListener("click", () => {
  closeLayers();
});

// Keyboard: Escape closes sheets
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    closeLayers();
  }
});

// ─── Swipe init on fixed sheets ───────────────────────────────────────────────

[jobSheet, filterSheet, applySheet].forEach((s) => initSwipeToClose(s, closeLayers));
document.addEventListener("touchstart", () => {}, { passive: true }); // lets iPhones show the pressed style

// ─── Global Error Handlers ────────────────────────────────────────────────────

window.addEventListener("error", (e) => trackError(e.error || e.message, { scope: "window_error" }));
window.addEventListener("unhandledrejection", (e) => trackError(e.reason, { scope: "promise" }));

// ─── LINE Auth Handlers ───────────────────────────────────────────────────────

async function handleLineLogin() {
  // Use Login_Service which handles config check, LIFF init, token exchange, session
  state.line.loading = true;
  refreshProfileIfVisible();

  try {
    const result = await loginWithLine();

    // loginWithLine() returns null if redirecting to LINE or if config/retry error
    if (!result) {
      // Check login state for error info
      const loginStateNow = getLoginState();
      if (loginStateNow.status === "error") {
        // Only a real session counts as "linked" (the LINE name may have been shown before the exchange failed).
        state.line = { linked: false, loading: false, displayName: "", pictureUrl: "" };
        refreshProfileIfVisible();
        if (loginStateNow.error?.raw) console.warn("[line-login]", loginStateNow.error.raw);
        showToast(`${loginStateNow.error?.message || "เข้าสู่ระบบด้วย LINE ไม่สำเร็จ"}`);
        // Error UI is rendered via onLoginStateChange listener
      }
      return;
    }

    // อัพเดท LINE state from successful login
    state.line = {
      linked: true,
      loading: false,
      displayName: result.user?.name || "",
      pictureUrl: result.user?.picture || "",
    };

    // Sync profile name ถ้ายังไม่มี
    if (!state.profile.name && state.line.displayName) {
      persistProfile({ name: state.line.displayName });
    }

    // Reload saved + applications ด้วย user session ใหม่
    const [saved, applications] = await Promise.all([
      savedService.listSaved().catch(() => state.saved),
      applicationService.listApplications().catch(() => state.applications),
    ]);
    state.saved = saved;
    state.applications = applications;
    loadVerification();

    refreshProfileIfVisible();
    showToast(`ยินดีต้อนรับ ${state.line.displayName || "คุณ"} 🎉`);
    track("line_login_success");
    resumePendingApply();

  } catch (err) {
    trackError(err, { scope: "line_login" });
    state.line = { linked: false, loading: false, displayName: "", pictureUrl: "" };
    refreshProfileIfVisible();
    showToast("เข้าสู่ระบบด้วย LINE ไม่สำเร็จ กรุณาลองอีกครั้ง");
  }
}

async function handleLineLogout() {
  try {
    // Login_Service.logout() handles: LIFF revoke, Supabase signOut,
    // storage cleanup, state reset, event dispatch, and redirect
    await logout();
    // Note: logout() redirects to "/" so code below may not execute,
    // but we update state for cases where redirect is delayed
    state.line = { linked: false, loading: false, displayName: "", pictureUrl: "" };
    state.saved = [];
    state.applications = [];
    state.verification = { loaded: false, status: "none", note: "", selfieUrl: null };
    state.profile = { ...DEFAULT_PROFILE };
    renderProfile();
    track("line_logout");
  } catch (err) {
    trackError(err, { scope: "line_logout" });
    // Even if logout() throws, it still clears local state
    state.line = { linked: false, loading: false, displayName: "", pictureUrl: "" };
    renderProfile();
    showToast("เกิดข้อผิดพลาด กรุณาลองอีกครั้ง");
  }
}

/**
 * โหลด LINE state จาก Supabase profile เมื่อเปิดแอป
 * ถ้า user เคย login with LINE ไว้แล้ว จะแสดงสถานะ linked ทันที
 */
// ─── Identity verification (selfie + ID card) ────────────────────────────────

let verifyLoading = false;

async function loadVerification() {
  if (verifyLoading) return;
  verifyLoading = true;
  try { await loadVerificationInner(); } finally { verifyLoading = false; }
  if (state.view === "profile") renderProfile();
}

async function loadVerificationInner() {
  if (!isRealUser(getSession())) {
    state.verification = { loaded: false, status: "none", note: "", selfieUrl: null };
    return;
  }
  try {
    const { verification, role, lineFriend, lineAddUrl } = await profileApi("me");
    state.verification = { role, loaded: true, status: verification.status, note: verification.note, selfieUrl: verification.selfieUrl, lineFriend, lineAddUrl };
  } catch (err) {
    console.warn("[verify] load failed:", err.message);
  }
}

/** Bottom sheet with the verification form. `afterJob`: the job the user wanted to apply to. */
function openVerifySheet(afterJob = null) {
  const p = state.profile;
  const draft = { selfie: null, idCard: null };
  const reason = afterJob ? `<p class="field-hint">ยืนยันตัวตนเพื่อเพิ่มโอกาสได้งาน <strong>${escapeHtml(afterJob.title)}</strong></p>` : "";
  applySheet.innerHTML = `
    <div class="handle" role="presentation"></div>
    <h2 class="sheet-title">ยืนยันตัวตน</h2>
    ${reason}
    <p class="field-hint">เพื่อให้แพลตฟอร์มคัดกรองผู้สมัคร และให้นายจ้างมั่นใจว่าเป็นตัวจริง</p>
    <div class="field"><label for="vf-name">ชื่อ-นามสกุล (ตามบัตรประชาชน) <span class="required-mark">*</span></label>
      <input id="vf-name" type="text" autocomplete="name" value="${escapeHtml(p.name || "")}"></div>
    <div class="field"><label for="vf-phone">เบอร์โทรศัพท์ <span class="required-mark">*</span></label>
      <input id="vf-phone" type="tel" autocomplete="tel" inputmode="tel" value="${escapeHtml(p.phone || "")}" placeholder="0XX-XXX-XXXX"></div>
    <div class="field"><label for="vf-selfie">1. รูปถ่ายหน้าตรงของคุณ <span class="required-mark">*</span></label>
      <input id="vf-selfie" type="file" accept="image/*" capture="user"><img id="vf-selfie-prev" class="verify-prev hidden" alt="ตัวอย่างรูปถ่าย"></div>
    <div class="field"><label for="vf-id">2. รูปบัตรประชาชน (ด้านหน้า) <span class="required-mark">*</span></label>
      <input id="vf-id" type="file" accept="image/*" capture="environment"><img id="vf-id-prev" class="verify-prev hidden" alt="ตัวอย่างบัตร">
      <small class="field-hint">เห็นชื่อและรูปชัดเจน ไม่สะท้อนแสง</small></div>
    <label class="consent-check"><input type="checkbox" id="vf-consent">
      <span>ฉันยินยอมให้เก็บรูปถ่ายและบัตรประชาชนเพื่อตรวจสอบตัวตน ตาม<a href="/privacy" target="_blank" rel="noopener">นโยบายความเป็นส่วนตัว</a>
      (ผู้ดูแลระบบเท่านั้นที่เห็นบัตร และบัตรจะถูกลบทันทีหลังตรวจ นายจ้างเห็นเฉพาะรูปถ่ายเมื่อผ่านการยืนยัน)</span></label>
    <div class="apply-nav"><button class="secondary" id="vf-cancel">ยกเลิก</button>
      <button class="primary" id="vf-submit">ส่งตรวจสอบ</button></div>`;
  openLayer(applySheet);

  const bind = (inputId, prevId, key) => {
    document.getElementById(inputId).addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        draft[key] = await compressImage(file);
        const img = document.getElementById(prevId);
        img.src = draft[key];
        img.classList.remove("hidden");
      } catch (err) {
        draft[key] = null;
        e.target.value = "";
        showToast(err.message);
      }
    });
  };
  bind("vf-selfie", "vf-selfie-prev", "selfie");
  bind("vf-id", "vf-id-prev", "idCard");

  document.getElementById("vf-cancel").onclick = closeLayers;
  document.getElementById("vf-submit").onclick = async (e) => {
    const fullName = readInputValue("vf-name");
    const phone = readInputValue("vf-phone");
    if (!fullName || fullName.length < 2) return showToast("กรอกชื่อ-นามสกุลตามบัตรประชาชน");
    if (!validatePhone(phone)) return showToast("เบอร์โทรไม่ถูกต้อง");
    if (!draft.selfie) return showToast("กรุณาถ่ายหรือเลือกรูปถ่ายของคุณ");
    if (!draft.idCard) return showToast("กรุณาถ่ายหรือเลือกรูปบัตรประชาชน");
    if (!document.getElementById("vf-consent").checked) return showToast("กรุณาติ๊กยินยอมก่อนส่ง");
    e.target.disabled = true;
    e.target.textContent = "กำลังส่ง…";
    try {
      await profileApi("verification.submit", { fullName, phone, selfie: draft.selfie, idCard: draft.idCard, consent: true });
      persistProfile({ name: fullName, phone });
      await loadVerification();
      closeLayers();
      showToast("ส่งแล้ว รอแอดมินตรวจสอบ");
      track("verify_submit");
      if (afterJob) startApply(afterJob);
    } catch (err) {
      showToast(err.message || "ส่งไม่สำเร็จ กรุณาลองอีกครั้ง");
      e.target.disabled = false;
      e.target.textContent = "ส่งตรวจสอบ";
    }
  };
}

async function deleteVerification() {
  if (!(await confirmSheet({ title: "ลบรูปและข้อมูลยืนยันตัวตน?", message: "หลังลบจะสมัครงานไม่ได้จนกว่าจะส่งใหม่", ok: "ลบข้อมูล" }, back))) return;
  try {
    await profileApi("verification.delete");
    await loadVerification();
    showToast("ลบข้อมูลแล้ว");
  } catch (err) {
    showToast(err.message || "ลบไม่สำเร็จ");
  }
}

async function loadLineState() {
  if (!isLiffConfigured()) return;
  try {
    const linkedProfile = await getLineLinkedProfile();
    if (linkedProfile?.line_id) {
      state.line = {
        linked: true,
        loading: false,
        displayName: linkedProfile.line_display_name || linkedProfile.full_name || "",
        pictureUrl: linkedProfile.line_picture_url || "",
      };
    }
  } catch (err) {
    // ไม่ใช่ error ร้ายแรง — ผู้ใช้แค่ยังไม่ได้ login
    console.warn("[main] loadLineState:", err.message);
  }
}

// ─── Bootstrap ────────────────────────────────────────────────────────────────

// ─── Bootstrap ────────────────────────────────────────────────────────────────

/** One "visit" per page load: where the visitor came from (no personal data). */
function trackVisit() {
  const q = new URLSearchParams(location.search);
  let from = "";
  try { from = document.referrer ? new URL(document.referrer).hostname : ""; } catch { /* bad referrer */ }
  if (from === location.hostname) from = ""; // moving between our own pages is not a source
  track("visit", {
    view: state.view,
    source: q.get("utm_source") || (/\bLine\//i.test(navigator.userAgent) ? "line_app" : from || "direct"),
    sharedJob: q.has("job"),
  });
}

/**
 * A LINE link with a path (liff.line.me/<id>/applications, the rich menu, notification buttons)
 * arrives as /?liff.state=%2Fapplications. Go there ourselves at once instead of waiting for
 * liff.init(), which this page may not call (it skips LIFF when the visitor is already signed in).
 * Returns true when the browser is leaving for another page.
 */
function followLiffPath() {
  const target = new URLSearchParams(location.search).get("liff.state");
  if (!target || !target.startsWith("/") || target.startsWith("//")) return false; // "?job=…" → openSharedJob
  let u;
  try { u = new URL(target, location.origin); } catch { return false; }
  if (u.origin !== location.origin) return false;
  if (PATH_TO_VIEW[u.pathname]) {
    history.replaceState(null, "", u.pathname + u.search + location.hash);
    return false;
  }
  // Separate pages (employer, support, terms, privacy): keep the hash, LIFF passes its tokens there.
  location.replace(u.pathname + u.search + location.hash);
  return true;
}

async function bootstrap() {
  if (followLiffPath()) return;
  // A shared /job/<id> link: carry on as /?job=<id> (the app's own form) before routing reads the path.
  const sharedPath = location.pathname.match(/^\/job\/([^/]+)\/?$/);
  if (sharedPath) {
    history.replaceState(null, "", `/?job=${sharedPath[1]}`);
    document.title = "JobThai Go | หางานและสมัครทันที"; // the server put the job's name there for the preview
  }
  state.view = viewFromUrl();
  document.body.dataset.view = state.view;
  syncUrl(state.view, true);
  renderSkeleton();

  // Start the jobs request immediately (it needs neither config nor login) and paint the last
  // known list at once, so a repeat visitor sees jobs before any network answer arrives.
  try {
    const cached = JSON.parse(localStorage.getItem(JOBS_CACHE_KEY) || "null");
    if (cached && Array.isArray(cached.jobs) && cached.jobs.length) {
      state.jobs = cached.jobs;
      state.loading = false;
      render();
      restoreScroll();
    }
  } catch { /* ignore a corrupt cache */ }
  const jobsRequest = jobService.listJobs().then((jobs) => ({ jobs }), (err) => ({ err }));
  trackVisit();

  // 1. Load runtime config — must complete before any Supabase call
  await loadConfig();
  console.log("[bootstrap] config ready | isSupabaseEnabled:", isSupabaseEnabled(), "| url:", config.supabaseUrl ? config.supabaseUrl.slice(0, 35) + "..." : "(empty)");

  // 2. Session restore (non-blocking on error)
  try {
    await initSession();
  } catch (err) {
    trackError(err, { scope: "bootstrap_session_init" });
    console.warn("[bootstrap] initSession failed (non-fatal):", err.message);
  }

  // 3. Subscribe to Login_Service state changes
  onLoginStateChange((loginStateUpdate) => {
    if (loginStateUpdate.status === "authenticated" && loginStateUpdate.user) {
      state.line = {
        linked: true,
        loading: false,
        displayName: loginStateUpdate.user.name || "",
        pictureUrl: loginStateUpdate.user.picture || "",
      };
    } else if (loginStateUpdate.status === "error") {
      state.line.loading = false;
    } else if (loginStateUpdate.status === "initializing" || loginStateUpdate.status === "authenticating") {
      state.line.loading = true;
    } else if (loginStateUpdate.status === "idle") {
      state.line = { linked: false, loading: false, displayName: "", pictureUrl: "" };
    }
    if (state.view === "profile") renderProfile();
  });

  // 4. Listen for logout warning toast
  window.addEventListener("jobthai:notification", (e) => {
    const detail = e.detail;
    if (detail?.type === "warning" && detail.message) showWarningToast(detail.message);
  });

  // 5. Load jobs — must succeed for the app to be useful
  try {
    const result = await jobsRequest;
    if (result.err) throw result.err;
    state.jobs = result.jobs;
    jobsRefreshedAt = Date.now();
    saveJobsCache();
    console.log("[bootstrap] jobs loaded:", state.jobs.length);
  } catch (err) {
    trackError(err, { scope: "bootstrap_jobs" });
    console.error("[bootstrap] job load failed:", err.message);
    // err.message already contains user-friendly text from jobService
    if (!state.jobs.length) state._jobLoadError = err.message; // keep the cached list if we have one
  }

  // Show the jobs right away; auth / saved / applications / LINE load in the background
  // so the visitor is not stuck on the skeleton while the LINE SDK initialises.
  state.loading = false;
  render();
  openSharedJob();
  applyGpsDefaultLocation();

  // 6. Auth + user data (graceful fallback)
  try {
    await authService.getSession();
    const [saved, applications] = await Promise.all([
      savedService.listSaved().catch(() => []),
      applicationService.listApplications().catch(() => []),
    ]);
    state.saved = saved;
    state.applications = applications;
    await loadLineState();
    if (state.view === "profile") renderProfile();
    // Auto-complete LIFF token exchange after LINE redirect back
    if (isLiffConfigured() && !state.line.linked) {
      try {
        await initLiff();
        if (isLoggedInLine()) {
          const lp = await getLineProfile();
          if (lp) {
            state.line = { linked: true, loading: false, displayName: lp.displayName || "", pictureUrl: lp.pictureUrl || "" };
            if (!state.profile.name && lp.displayName) persistProfile({ name: lp.displayName });
            if (state.view === "profile") renderProfile();
          }
          await handleLineLogin();
        }
      } catch (_) { /* non-fatal */ }
    }
  } catch (err) {
    trackError(err, { scope: "bootstrap_auth" });
    state.saved = [];
    state.applications = [];
  }

  authReadyResolve();
  render();
  loadVerification();
}

// Route tables must be initialized before bootstrap() reads them.
const VIEW_TO_PATH = {
  home:         "/",
  saved:        "/saved",
  applications: "/applications",
  profile:      "/profile",
  admin:        "/admin",
};

const PATH_TO_VIEW = {
  "/":             "home",
  "/saved":        "saved",
  "/applications": "applications",
  "/profile":      "profile",
  "/admin":        "admin",
};

bootstrap().catch((err) => {
  // Only reaches here if bootstrap() throws outside all inner try/catch
  trackError(err, { scope: "bootstrap_fatal" });
  authReadyResolve();
  console.error("[bootstrap] FATAL:", err.message, err.stack);
  state.loading = false;
  if (state.jobs.length > 0) {
    render();
  } else {
    renderLoadError(err);
  }
});

// ─── Service Worker ───────────────────────────────────────────────────────────

if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let updating = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController && !updating) {
      updating = true;
      reloadWhenSafe(() => window.location.reload()); // never under the user's fingers
    }
  });
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).then((r) => r.update()).catch(() => {})
  );
}

// ─── Public Navigation API ────────────────────────────────────────────────────

/**
 * Programmatically navigate to a named view.
 * Other modules can import this instead of mutating `state` directly.
 * @param {"home"|"saved"|"applications"|"profile"} view
 */
// ─── URL Routing ──────────────────────────────────────────────────────────────

/** Return the view name for the current browser URL. */
function viewFromUrl() {
  return PATH_TO_VIEW[window.location.pathname] || "home";
}

/** Push or replace URL in browser history. */
function syncUrl(view, replace = false) {
  const path = VIEW_TO_PATH[view] || "/";
  if (window.location.pathname !== path) {
    if (replace) {
      history.replaceState({ view }, "", path);
    } else {
      back.push({ view }, path);
    }
  }
}

// Handle browser back / forward buttons
back.onScreen((s) => {
  const view = s?.view || viewFromUrl();
  if (view !== state.view) showView(view); // closing a sheet lands on the same view: nothing to redraw
});

// ─── Public Navigation API ────────────────────────────────────────────────────

/**
 * Programmatically navigate to a named view.
 * Updates the browser URL and re-renders the matching screen.
 * @param {"home"|"saved"|"applications"|"profile"} view
 */
export function navigateTo(view) {
  const VALID_VIEWS = ["home", "saved", "applications", "profile", "admin"];
  if (!VALID_VIEWS.includes(view)) {
    console.warn(`navigateTo: unknown view "${view}"`);
    return;
  }
  goToView(view);
}
