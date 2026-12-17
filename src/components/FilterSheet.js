/**
 * FilterSheet Component
 *
 * Renders the filter bottom-sheet HTML string for work mode and salary filters.
 * This is a pure function — no DOM side-effects, no innerHTML injection risk.
 * All user-controlled strings are escaped via `esc()` before insertion.
 *
 * @module components/FilterSheet
 */

// ─── HTML Escaper ─────────────────────────────────────────────────────────────

/** Escape HTML entities to prevent XSS */
const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Renders the filter sheet HTML string.
 *
 * Requirements 1.3 — category / work-mode filter
 * Requirements 1.4 — salary range filter + multi-criteria apply
 *
 * @param {{ mode: string, salary: string }} filters  - current filter state
 * @param {{ workModes: string[], salaryOptions: string[] }} options - available choices
 * @returns {string} HTML string safe to assign to `element.innerHTML`
 */
export function renderFilterSheet(filters, options) {
  const { mode, salary } = filters;
  const { workModes, salaryOptions } = options;

  const hasActiveFilters = mode !== "ทั้งหมด" || salary !== "ทั้งหมด";

  const clearBtn = hasActiveFilters
    ? `<button class="clear-filters-btn" id="clear-filters">ล้างตัวกรอง</button>`
    : "";

  const MODE_TH = { "On-site": "ที่ทำงาน", Hybrid: "ผสม", Remote: "ทางไกล" };
  const modeButtons = workModes
    .map(
      (m) =>
        `<button class="option ${mode === m ? "selected" : ""}"
          data-mode="${esc(m)}"
          aria-pressed="${mode === m}">${esc(MODE_TH[m] || m)}</button>`
    )
    .join("");

  const salaryButtons = salaryOptions
    .map(
      (s) =>
        `<button class="option ${salary === s ? "selected" : ""}"
          data-salary="${esc(s)}"
          aria-pressed="${salary === s}">${esc(s)}</button>`
    )
    .join("");

  return `
    <div class="handle" role="presentation"></div>
    <div class="sheet-header-row">
      <h2 class="sheet-title">กรองงาน</h2>
      ${clearBtn}
    </div>
    <div class="filter-group">
      <label id="mode-label">รูปแบบการทำงาน</label>
      <div class="options" role="group" aria-labelledby="mode-label">
        ${modeButtons}
      </div>
    </div>
    <div class="filter-group">
      <label id="salary-label">เงินเดือนขั้นต่ำ</label>
      <div class="options" role="group" aria-labelledby="salary-label">
        ${salaryButtons}
      </div>
    </div>
    <button class="primary" id="apply-filters">แสดงงานที่ตรงกัน</button>`;
}
