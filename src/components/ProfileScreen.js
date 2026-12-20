import { postedText } from "../lib/jobInfo.js";
import { ICONS } from "./icons.js";
/**
 * ProfileScreen Component
 * Renders the profile screen HTML string.
 */

const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

/**
 * @param {Object} profile         - user profile object
 * @param {number} completionPct   - profile completion 0–100
 * @param {Object} lineState       - { linked: bool, displayName, pictureUrl, loading }
 * @returns {string} HTML string
 */
const ICON = {
  store: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5 5.5 4h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 12.5V20h13v-7.5"/></svg>',
  help: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M9.5 9.5h5M9.5 12h3"/></svg>',
  chev: '<svg class="pf-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 6.5 15 12l-5.5 5.5"/></svg>',
};

function row(href, icon, title, sub) {
  return `<a class="pf-row" href="${href}"><span class="pf-ico">${icon}</span><span class="pf-txt"><strong>${title}</strong><small>${sub}</small></span>${ICON.chev}</a>`;
}

/** Grouped link list: employer entry + support. Same rows whether logged in or not. */
function linkList(v) {
  const isEmployer = v && v.role === "employer";
  return `<nav class="pf-list" aria-label="เมนูอื่น ๆ">
    ${row("/employer", ICON.store, isEmployer ? "สถานะประกาศงานของคุณ" : "เป็นนายจ้าง? ลงประกาศหางาน", isEmployer ? "ผู้สมัครใหม่ ผลการตรวจสอบ และงานที่ต้องดำเนินการ" : "กรอกข้อมูลร้านและงานแรก แอดมินตรวจแล้วขึ้นหน้าเว็บ")}
    ${row("/support", ICON.help, "แจ้งปัญหา / ติดต่อแอดมิน", "ส่งเรื่องแล้วรอรับคำตอบทาง LINE")}
  </nav>`;
}

/** Compact row for a matched job (the whole row opens the job detail via data-detail). */
export function renderMatchRow(job) {
  const logo = job.logo_url ? `<img src="${esc(job.logo_url)}" alt="" loading="lazy">` : esc(job.logo || "");
  return `<article class="pf-job" data-detail="${esc(job.id)}" tabindex="0">
    <div class="company-logo">${logo}</div>
    <div class="pf-job-t"><strong>${esc(job.title)}</strong><small>${esc(job.company)} · ${esc(job.location)}</small><span>${esc(job.salary)} <em class="posted">${esc(postedText(job))}</em></span></div>
    ${ICON.chev}
  </article>`;
}

const legal = '<p class="legal-links"><a href="/terms">ข้อกำหนดการใช้งาน</a> · <a href="/privacy">นโยบายความเป็นส่วนตัว</a></p>';

/** Shown only when LINE is linked but the OA isn't a friend: without it, no result notifications arrive. */
function lineFriendCard(v) {
  if (!v || v.lineFriend !== false || !v.lineAddUrl) return "";
  return `<a class="pf-notify" href="${esc(v.lineAddUrl)}" target="_blank" rel="noopener">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>
      <span><b>รับแจ้งผลสมัครทาง LINE</b><small>เพิ่มเพื่อน LINE ของเรา แล้วนายจ้างตอบเมื่อไรจะเด้งแจ้งทันที</small></span>
      <em>เพิ่มเพื่อน</em>
    </a>`;
}

function verificationCard(v) {
  if (!v || !v.loaded) return "";
  const status = v.status || "none";
  const photo = v.selfieUrl ? `<img class="verify-photo" src="${esc(v.selfieUrl)}" alt="รูปถ่ายของคุณ" width="44" height="44">` : "";
  const map = {
    none: [ICONS.idcard, "ยังไม่ได้ยืนยันตัวตน", "ไม่บังคับ · ได้ป้ายยืนยันและขึ้นก่อนในรายชื่อผู้สมัครของนายจ้าง", `<button class="primary" id="verify-open">ยืนยันตัวตน</button>`],
    pending: [ICONS.clock, "รอแอดมินตรวจสอบ", "สมัครงานได้ระหว่างรอ เราจะแจ้งผลทาง LINE", `<button class="link-btn" id="verify-delete">ลบข้อมูลที่ส่ง</button>`],
    approved: [ICONS.check, "ยืนยันตัวตนแล้ว", "นายจ้างเห็นรูปถ่ายและเครื่องหมายยืนยัน ไม่เห็นบัตร", `<button class="link-btn" id="verify-delete">ลบรูปและยกเลิกการยืนยัน</button>`],
    rejected: [ICONS.alert, "ยืนยันตัวตนไม่ผ่าน", v.note ? `เหตุผล: ${v.note}` : "กรุณาส่งรูปใหม่", `<button class="primary" id="verify-open">ส่งใหม่</button>`],
  };
  const [icon, title, text, action] = map[status] || map.none;
  return `
    <section class="pf-card verify-card verify-${status}">
      <div class="verify-row">${photo || `<span class="verify-icon" aria-hidden="true">${icon}</span>`}
        <div class="verify-txt"><strong>${esc(title)}</strong><p>${esc(text)}</p></div></div>
      <div class="verify-actions">${action}</div>
    </section>`;
}

export function renderProfileScreen(profile, completionPct, lineState = {}) {
  const p = profile;
  const { linked = false, displayName = "", pictureUrl = "", loading = false, missing = [], matches = [], moreMatches = 0, stats = { applied: 0, waiting: 0, saved: 0 } } = lineState;

  // ── LINE Login Section (logged out only) ───────────────────────────────────
  const lineSection = `
      <section class="menu-card line-login-card">
        <div class="line-login-prompt">
          <div class="line-login-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="28" height="28" fill="#fff"><path d="M19.952 11.062C19.952 7.148 16.023 4 11.178 4c-4.845 0-8.774 3.148-8.774 7.062 0 3.49 3.095 6.416 7.277 6.972.283.062.668.19.765.435.088.222.058.57.028.796l-.124.743c-.038.221-.175.866.76.472.934-.394 5.039-2.966 6.875-5.078 1.268-1.39 1.946-2.906 1.946-4.34z"/></svg>
          </div>
          <div>
            <strong>เข้าสู่ระบบด้วย LINE</strong>
            <p>บันทึกงานและใบสมัครของคุณไว้ในบัญชี LINE</p>
          </div>
        </div>
        <button class="line-login-btn ${loading ? "loading" : ""}"
          id="line-login-btn"
          ${loading ? "disabled" : ""}
          aria-label="เข้าสู่ระบบด้วย LINE"
          aria-busy="${loading}">
          ${loading
            ? `<span class="spinner" aria-hidden="true"></span> กำลังเชื่อมต่อ…`
            : `<svg viewBox="0 0 24 24" width="20" height="20" fill="white" aria-hidden="true"><path d="M19.952 11.062C19.952 7.148 16.023 4 11.178 4c-4.845 0-8.774 3.148-8.774 7.062 0 3.49 3.095 6.416 7.277 6.972.283.062.668.19.765.435.088.222.058.57.028.796l-.124.743c-.038.221-.175.866.76.472.934-.394 5.039-2.966 6.875-5.078 1.268-1.39 1.946-2.906 1.946-4.34z"/></svg>
              เข้าสู่ระบบด้วย LINE`}
        </button>
      </section>`;

  // Logged out: only the login card (no empty "0%" profile).
  if (!linked) {
    return `
    <h1 class="page-title">โปรไฟล์</h1>
    ${lineSection}
    ${linkList(lineState.verification)}
    ${legal}`;
  }

  const name = p.name || displayName || "ชื่อของคุณ";
  const avatar = pictureUrl
    ? `<img src="${esc(pictureUrl)}" alt="" class="pf-avatar" width="56" height="56" loading="lazy">`
    : `<span class="pf-avatar pf-avatar-ph" aria-hidden="true">${esc(Array.from(name)[0] || "?")}</span>`;

  return `
    <h1 class="page-title">โปรไฟล์</h1>

    <section class="pf-card">
      <div class="pf-head">
        ${avatar}
        <div class="pf-who">
          <h2>${esc(name)}</h2>
          <p>${esc([p.title, p.location].filter(Boolean).join(" · ") || "เพิ่มตำแหน่งงานที่สนใจ")}</p>
        </div>
        <button class="pf-edit" data-profile-edit="personal">แก้ไข</button>
      </div>
      <div class="pf-progress">
        <div class="completion" role="progressbar" aria-valuenow="${completionPct}" aria-valuemin="0" aria-valuemax="100" aria-label="โปรไฟล์สมบูรณ์ ${completionPct}%">
          <i style="width:${completionPct}%"></i>
        </div>
        <small>โปรไฟล์สมบูรณ์ ${completionPct}%${missing.length ? ` · ${esc(missing[0].benefit)}` : " · ครบแล้ว ใช้กรอกใบสมัครให้อัตโนมัติ"}</small>
        ${missing.length ? `<div class="pf-todo">${missing.map((m) => `<button class="pf-chip" data-profile-edit="personal" data-focus="edit-${m.key === "location" ? "zip" : m.key}">+ ${esc(m.label)}</button>`).join("")}</div>` : ""}
      </div>
    </section>

    <div class="pf-stats" role="group" aria-label="สรุปของคุณ">
      <button class="pf-stat" data-goto="applications"><strong>${stats.applied}</strong><span>ใบสมัคร</span></button>
      <button class="pf-stat ${stats.waiting ? "hot" : ""}" data-goto="applications"><strong>${stats.waiting}</strong><span>รอตอบ</span></button>
      <button class="pf-stat" data-goto="saved"><strong>${stats.saved}</strong><span>งานที่บันทึก</span></button>
    </div>

    ${lineFriendCard(lineState.verification)}
    ${verificationCard(lineState.verification)}

    ${matches.length ? `<section class="pf-matches"><h3>งานที่ตรงกับคุณ</h3><p class="pf-sub">คัดจากตำแหน่งและพื้นที่ที่คุณกรอก</p><div class="pf-jobs" id="pf-jobs">${matches.map(renderMatchRow).join("")}</div>${moreMatches > 0 ? `<button class="pf-more" id="pf-more" data-more-matches="1">ดูงานที่ตรงกับคุณเพิ่ม <span>(${moreMatches})</span></button>` : ""}</section>` : ""}

    ${linkList(lineState.verification)}

    <button class="pf-logout" id="line-logout-btn" aria-label="ออกจากระบบ">ออกจากระบบ${displayName ? ` (${esc(displayName)})` : ""}</button>
    ${legal}`;
}
