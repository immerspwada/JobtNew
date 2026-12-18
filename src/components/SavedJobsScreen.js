/**
 * SavedJobsScreen Component
 * Renders the saved jobs screen HTML string.
 * Requirements: 3.4
 */
import { ICONS } from './icons.js';
import { renderCard } from './JobCard.js';

const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

/**
 * @param {Object[]} savedJobs  - filtered list of saved job objects
 * @param {string[]} savedIds   - array of saved job IDs (for saved state)
 * @param {string[]} appliedIds - array of job IDs the user has applied to
 * @returns {string} HTML string
 */
export function renderSavedJobsScreen(savedJobs, savedIds, appliedIds) {
  const hasJobs = savedJobs.length > 0;

  const jobsHtml = hasJobs
    ? savedJobs
        .map((job) => renderCard(job, savedIds.includes(job.id), appliedIds.includes(job.id)))
        .join('')
    : `<div class="empty">
         <div class="circle">${ICONS.bookmark}</div>
         <h2>ยังไม่มีงานที่บันทึก</h2>
         <p>แตะไอคอนบันทึกบนงานที่สนใจ แล้วกลับมาดูได้ที่นี่</p>
         <div class="empty-actions"><button class="primary" data-goto="home">ดูงานทั้งหมด</button></div>
       </div>`;

  return `
    <h1 class="page-title">งานที่บันทึกไว้</h1>
    <div class="job-list">${jobsHtml}</div>`;
}
