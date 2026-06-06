/**
 * ProfileScreen Component
 * Renders the profile screen HTML string.
 * Requirements: 9.2
 */

const esc = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

/**
 * @param {Object} profile       - user profile object
 * @param {number} completionPct - profile completion 0–100
 * @returns {string} HTML string
 */
export function renderProfileScreen(profile, completionPct) {
  const p = profile;
  const hint = completionPct < 100
    ? ' · เพิ่มข้อมูลเพื่อให้โดดเด่นขึ้น'
    : ' · โปรไฟล์สมบูรณ์แล้ว';

  return `
    <h1 class="page-title">โปรไฟล์</h1>
    <section class="profile-card">
      <h2>${esc(p.name || 'ชื่อของคุณ')}</h2>
      <small>${esc(p.title || 'ตำแหน่งงาน')} · ${esc(p.location || 'กรุงเทพฯ')}</small>
      <div class="completion"
           role="progressbar"
           aria-valuenow="${completionPct}"
           aria-valuemin="0"
           aria-valuemax="100">
        <i style="width:${completionPct}%"></i>
      </div>
      <small>โปรไฟล์สมบูรณ์ ${completionPct}%${hint}</small>
    </section>
    <section class="menu-card">
      <div>
        <span>ประวัติส่วนตัว</span>
        <button class="menu-arrow" data-profile-edit="personal">แก้ไข ›</button>
      </div>
      <div>
        <span>เรซูเม่และ Portfolio</span>
        <span>${p.resume ? `${esc(p.resume)} ›` : 'เพิ่มไฟล์ ›'}</span>
      </div>
      <div><span>ตั้งค่าการแจ้งเตือนงาน</span><span>›</span></div>
      <div><span>ความเป็นส่วนตัว</span><span>›</span></div>
    </section>`;
}
