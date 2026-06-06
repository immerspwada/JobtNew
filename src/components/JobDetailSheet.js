/**
 * JobDetailSheet Component
 * Renders the job detail bottom sheet HTML string.
 * Pure function — no DOM side-effects.
 *
 * Requirements: 1.5, 2.2
 * @module components/JobDetailSheet
 */

const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );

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
  const requirementsList = Array.isArray(job.requirements)
    ? job.requirements.map((r) => `<li>${esc(r)}</li>`).join("")
    : "";

  const applyBtn = applied
    ? `<button class="primary" disabled style="opacity:.6;cursor:default">สมัครงานนี้แล้ว</button>`
    : `<button class="primary" data-apply="${esc(job.id)}">สมัครงานนี้</button>`;

  return `
    <div class="handle" role="presentation"></div>
    <div class="detail-top">
      <div class="company-logo">${esc(job.logo)}</div>
      <div>
        <h2>${esc(job.title)}</h2>
        <p>${esc(job.company)}</p>
        <p class="detail-meta">${esc(job.location)} · ${esc(job.mode)}</p>
      </div>
    </div>
    <div class="detail-pay">${esc(job.salary)}</div>
    <div class="description">
      <h3>รายละเอียดงาน</h3>
      <p>${esc(job.description)}</p>
      <h3>คุณสมบัติ</h3>
      <ul>${requirementsList}</ul>
    </div>
    <div class="sheet-actions">
      <button class="save-large save ${saved ? "saved" : ""}" data-save="${esc(job.id)}"
        aria-label="${saved ? "นำออกจากงานที่บันทึก" : "บันทึกงาน"}"
        aria-pressed="${saved}">
        ${iconSave()}
      </button>
      ${applyBtn}
    </div>`;
}
