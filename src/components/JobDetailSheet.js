/**
 * JobDetailSheet Component
 * Renders the job detail bottom sheet HTML string.
 * Pure function — no DOM side-effects.
 *
 * Requirements: 1.5, 2.2
 * @module components/JobDetailSheet
 */

import { MODE_TH, tagLabel, postedLabel, closingLabel, jobIcon, plainTitle } from "../lib/jobInfo.js";

const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );

/** Sample jobs seeded before real employers arrive. */
export const isDemoJob = (job) => String(job?.id || "").startsWith("demo-");

const iconSave = () =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>`;

/**
 * Renders job detail bottom sheet HTML.
 *
 * @param {Object}  job     - job listing object
 * @param {boolean} saved   - whether job is currently saved
 * @param {boolean} applied - whether user has already applied
 * @returns {string} HTML string safe to assign to element.innerHTML
 */
export function renderJobDetailSheet(job, saved, applied) {
  const requirements = Array.isArray(job.requirements) ? job.requirements.filter(Boolean) : [];
  const requirementsList = requirements.map((r) => `<li>${esc(r)}</li>`).join("");
  // Facts people ask first: type of hire and field (the work mode is already next to the place). When it went up and until when: is it still worth applying?
  const facts = [...(job.tags || []).filter((t) => !MODE_TH[t] && t !== tagLabel(job.mode)).slice(0, 3), job.category].filter(Boolean);
  const posted = postedLabel(job);
  const dates = [posted && `ลงประกาศ ${posted}`, closingLabel(job)].filter(Boolean);

  // Sample jobs (id "demo-…") only show what a posting looks like: nobody can apply to them.
  const demo = isDemoJob(job);
  const applyBtn = demo
    ? `<button class="primary" disabled style="opacity:.6;cursor:default">งานตัวอย่าง</button>`
    : applied
    ? `<button class="primary" disabled style="opacity:.6;cursor:default">สมัครงานนี้แล้ว</button>`
    : `<button class="primary" data-apply="${esc(job.id)}">สมัครด่วน</button>`;

  return `
    <div class="handle" role="presentation"></div>
    <div class="jd">
    <div class="detail-top">
      <div class="company-logo">${job.logo_url ? `<img src="${esc(job.logo_url)}" alt="">` : jobIcon(job.category)}</div>
      <div>
        <h2>${esc(demo ? plainTitle(job.title) : job.title)}</h2>
        <p>${esc(job.company)}${job.employer_id ? ' <span class="verified">✓ นายจ้างยืนยันแล้ว</span>' : ""}</p>
        <p class="detail-meta">${esc(job.location)} · ${esc(tagLabel(job.mode || ""))}</p>
      </div>
    </div>
    ${Array.isArray(job.photos) && job.photos.length ? `<div class="shop-photos">${job.photos.map((u) => `<img src="${esc(u)}" alt="รูปร้าน" loading="lazy">`).join("")}</div>` : ""}
    ${demo ? `<p class="demo-note">นี่คืองานตัวอย่าง ให้เห็นว่าประกาศจริงหน้าตาเป็นอย่างไร ยังสมัครไม่ได้ งานจริงจากร้านในพื้นที่จะขึ้นแทนเร็ว ๆ นี้</p>` : ""}
    <div class="detail-pay">${esc(job.salary)}</div>
    ${facts.length ? `<div class="detail-facts">${facts.map((f) => `<span>${esc(f)}</span>`).join("")}</div>` : ""}
    <div class="description">
      <h3>รายละเอียดงาน</h3>
      <p>${esc(job.description)}</p>
      ${requirementsList ? `<h3>คุณสมบัติ</h3><ul>${requirementsList}</ul>` : ""}
      ${dates.length ? `<p class="detail-dates">${esc(dates.join(" · "))}</p>` : ""}
      <a class="report-link" href="/support?report=${encodeURIComponent(job.id)}">แจ้งประกาศนี้ไม่ถูกต้อง</a>
    </div>
    <div class="sheet-actions">
      <button class="save-large save ${saved ? "saved" : ""}" data-save="${esc(job.id)}"
        aria-label="${saved ? "นำออกจากงานที่บันทึก" : "บันทึกงาน"}"
        aria-pressed="${saved}">
        ${iconSave()}
      </button>
      <button class="save-large share-btn" data-share="${esc(job.id)}" aria-label="แชร์งานนี้">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>
      </button>
      <button class="save-large line-share-btn" data-line-share="${esc(job.id)}" aria-label="ส่งงานนี้เข้า LINE">LINE</button>
      ${applyBtn}
    </div>
    </div>`;
}
