/**
 * ApplicationsScreen Component
 * Renders the applications tracking screen HTML string.
 * Requirements: 5.1, 5.2, 5.4
 */

import { ICONS } from './icons.js';

const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

const STATUS_MAP = {
  submitted:        { label: 'กำลังพิจารณา',        steps: 2, tone: 'pending' },
  reviewed:         { label: 'ผ่านการคัดเลือก',      steps: 3, tone: 'ok' },
  interview:        { label: 'นัดสัมภาษณ์',          steps: 3, tone: 'info' },
  accepted:         { label: 'ได้รับการตอบรับ',      steps: 4, tone: 'ok' },
  rejected:         { label: 'ไม่ผ่านการคัดเลือก',  steps: 1, tone: 'bad' },
  'กำลังพิจารณา':  { label: 'กำลังพิจารณา',         steps: 2, tone: 'pending' },
};

/**
 * @param {Object[]} applications - submitted application objects
 * @param {Function} getJob       - (jobId: string) => job | undefined
 * @returns {string} HTML string
 */
export function renderApplicationsScreen(applications, getJob) {
  const valid = applications.filter((a) => getJob(a.jobId));

  if (!valid.length) {
    return `
      <h1 class="page-title">ใบสมัครของฉัน</h1>
      <div class="empty">
        <div class="circle">${ICONS.doc}</div>
        <h2>ยังไม่มีใบสมัคร</h2>
        <p>เลือกงานที่สนใจ แล้วกด "สมัครด่วน" ใช้เวลาไม่ถึงนาที</p>
        <div class="empty-actions"><button class="primary" data-goto="home">ดูงานทั้งหมด</button></div>
      </div>`;
  }

  const cards = valid.map((item) => {
    const job = getJob(item.jobId);
    const status = STATUS_MAP[item.status] || STATUS_MAP['submitted'];
    const timeline = Array.from({ length: 4 }, (_, i) =>
      `<i class="${i < status.steps ? 'done' : ''}"></i>`
    ).join('');

    return `
      <article class="application">
        <header>
          <div>
            <h3>${esc(job.title)}</h3>
            <p>${esc(job.company)} · ส่งเมื่อ ${esc(item.date || '')}${job.status && job.status !== 'published' ? ' · ปิดรับสมัครแล้ว' : ''}</p>
          </div>
          <span class="status status-${status.tone}">${esc(status.label)}</span>
        </header>
        <div class="timeline" role="progressbar" aria-label="สถานะใบสมัคร">
          ${timeline}
        </div>
      </article>`;
  });

  return `
    <h1 class="page-title">ใบสมัครของฉัน</h1>
    ${cards.join('')}`;
}
