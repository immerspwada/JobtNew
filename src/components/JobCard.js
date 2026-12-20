/**
 * JobCard Component
 * Renders a single job listing card as an HTML string.
 * Pure function — no DOM side-effects.
 *
 * Requirements: 2.1, 2.4
 * @module components/JobCard
 */

const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );

import { tagLabel, isNewJob, jobIcon, plainTitle, postedText } from "../lib/jobInfo.js";

const iconSave = () =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>`;

/**
 * Renders a single job card HTML string.
 *
 * @param {Object}  job     - job listing object
 * @param {boolean} saved   - whether job is currently saved by the user
 * @param {boolean} applied - whether user has already applied to this job
 * @returns {string} HTML string safe to assign to element.innerHTML
 */
export function renderCard(job, saved, applied) {
  // Card stays short: when it went up sits beside the pay, plus a "ใหม่" badge for today/yesterday.
  const demo = String(job.id || "").startsWith("demo-");
  const meta = [
    ...(demo ? ['<span class="demo-badge">ตัวอย่าง</span>'] : []),
    ...(isNewJob(job) && !applied ? ['<span class="new-badge">ใหม่</span>'] : []),
    ...(job.tags || []).slice(0, 3).map((t) => esc(tagLabel(t))),
    ...(applied ? ['<span class="applied-badge">สมัครแล้ว</span>'] : []),
  ].map((t) => (t.startsWith("<span") ? t : `<span class="tag">${t}</span>`)).join("");

  // The whole card opens the job detail (where the single "apply" button lives); only "save" is a separate control.
  return `
    <article class="job-card" data-detail="${esc(job.id)}">
      <div class="job-head">
        <div class="company-logo">${job.logo_url ? `<img src="${esc(job.logo_url)}" alt="" loading="lazy">` : jobIcon(job.category)}</div>
        <div class="job-title">
          <h3>${esc(demo ? plainTitle(job.title) : job.title)}</h3>
          <p>${esc(job.company)}${job.employer_id ? ' <span class="verified" title="นายจ้างผ่านการตรวจสอบจากแอดมิน">✓ ยืนยันแล้ว</span>' : ""}</p>
          <p class="job-loc"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>${esc(job.location)}</p>
        </div>
        <button class="save ${saved ? "saved" : ""}" data-save="${esc(job.id)}"
          aria-label="${saved ? "นำออกจากงานที่บันทึก" : "บันทึกงาน"}"
          aria-pressed="${saved}">
          ${iconSave()}
        </button>
      </div>
      <div class="salary"><strong>${esc(job.salary)}</strong><span class="posted">${esc(postedText(job))}</span></div>
      <div class="tags">${meta}</div>
    </article>`;
}
