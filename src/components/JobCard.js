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
  const applySection = applied
    ? `<span class="applied-badge">สมัครแล้ว</span>`
    : `<button class="apply-mini" data-apply="${esc(job.id)}">สมัครเลย</button>`;

  return `
    <article class="job-card" data-detail="${esc(job.id)}">
      <div class="job-head">
        <div class="company-logo">${job.logo_url ? `<img src="${esc(job.logo_url)}" alt="" loading="lazy">` : esc(job.logo)}</div>
        <div class="job-title">
          <h3>${esc(job.title)}</h3>
          <p>${esc(job.company)}${job.employer_id ? ' <span class="verified" title="นายจ้างผ่านการตรวจสอบจากแอดมิน">✓ ยืนยันแล้ว</span>' : ""} · ${esc(job.location)}</p>
        </div>
        <button class="save ${saved ? "saved" : ""}" data-save="${esc(job.id)}"
          aria-label="${saved ? "นำออกจากงานที่บันทึก" : "บันทึกงาน"}"
          aria-pressed="${saved}">
          ${iconSave()}
        </button>
      </div>
      <div class="tags">
        ${job.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("")}
      </div>
      <div class="salary">
        <strong>${esc(job.salary)}</strong>
        ${applySection}
      </div>
    </article>`;
}
