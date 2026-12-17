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
function supportLink() {
  return `<a class="support-link" href="/support"><span><strong>แจ้งปัญหา / ติดต่อแอดมิน</strong><small>เจอปัญหาหรือมีคำถาม ส่งเรื่องแล้วรอรับคำตอบทาง LINE</small></span><span aria-hidden="true">›</span></a>`;
}

function employerCta(v) {
  const isEmployer = v && v.role === "employer";
  return `<a class="employer-cta" href="/employer">
      <span class="employer-cta-text"><strong>${isEmployer ? "สถานะประกาศงานของคุณ" : "เป็นนายจ้าง? ลงประกาศหางานฟรี"}</strong><small>${isEmployer ? "ผู้สมัครใหม่ ผลการตรวจสอบ และงานที่ต้องดำเนินการ" : "หาคนทำงานในชายแดนใต้ได้ทันที"}</small></span>
      <span class="employer-cta-go" aria-hidden="true">›</span>
    </a>`;
}

function verificationCard(v) {
  if (!v || !v.loaded) return "";
  const status = v.status || "none";
  const photo = v.selfieUrl ? `<img class="verify-photo" src="${esc(v.selfieUrl)}" alt="รูปถ่ายของคุณ" width="56" height="56">` : "";
  const map = {
    none: ["🪪", "ยังไม่ได้ยืนยันตัวตน", "ต้องส่งรูปถ่ายและบัตรประชาชนก่อนจึงจะสมัครงานได้", `<button class="primary" id="verify-open">ยืนยันตัวตน</button>`],
    pending: ["⏳", "รอแอดมินตรวจสอบ", "ส่งข้อมูลแล้ว สมัครงานได้ระหว่างรอ เราจะแจ้งผลทาง LINE", `<button class="link-btn" id="verify-delete">ลบข้อมูลที่ส่ง</button>`],
    approved: ["✅", "ยืนยันตัวตนแล้ว", "นายจ้างจะเห็นรูปถ่ายและเครื่องหมายยืนยันของคุณ ไม่เห็นบัตรประชาชน", `<button class="link-btn" id="verify-delete">ลบรูปและยกเลิกการยืนยัน</button>`],
    rejected: ["⚠️", "ยืนยันตัวตนไม่ผ่าน", v.note ? `เหตุผล: ${v.note}` : "กรุณาส่งรูปใหม่", `<button class="primary" id="verify-open">ส่งใหม่</button>`],
  };
  const [icon, title, text, action] = map[status] || map.none;
  return `
    <section class="menu-card verify-card verify-${status}">
      <div class="verify-row">${photo || `<span class="verify-icon" aria-hidden="true">${icon}</span>`}
        <div><strong>${esc(title)}</strong><p>${esc(text)}</p></div></div>
      <div class="verify-actions">${action}</div>
    </section>`;
}

export function renderProfileScreen(profile, completionPct, lineState = {}) {
  const p = profile;
  const { linked = false, displayName = "", pictureUrl = "", loading = false } = lineState;

  const hint = completionPct < 100
    ? ' · เพิ่มข้อมูลเพื่อให้โดดเด่นขึ้น'
    : ' · โปรไฟล์สมบูรณ์แล้ว';

  // ── LINE Login Section ────────────────────────────────────────────────────
  const lineSection = linked
    ? `
      <section class="menu-card line-linked-card">
        <div class="line-linked-header">
          ${pictureUrl
            ? `<img src="${esc(pictureUrl)}" alt="LINE profile" class="line-avatar"
                 width="40" height="40" loading="lazy">`
            : `<span class="line-avatar-placeholder" aria-hidden="true">LINE</span>`}
          <div class="line-linked-info">
            <span class="line-linked-name">${esc(displayName || p.name || "ผู้ใช้ LINE")}</span>
            <span class="line-linked-badge">✓ เชื่อมต่อกับ LINE แล้ว</span>
          </div>
        </div>
        <button class="menu-btn-danger" id="line-logout-btn" aria-label="ยกเลิกการเชื่อมต่อ LINE">
          ออกจากระบบ
        </button>
      </section>`
    : `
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

  // Logged out: nothing to show yet except the login card (no empty "0%" profile).
  if (!linked) {
    return `
    <h1 class="page-title">โปรไฟล์</h1>

    ${lineSection}

    ${employerCta(lineState.verification)}
    ${supportLink()}
    <p class="legal-links"><a href="/terms">ข้อกำหนดการใช้งาน</a> · <a href="/privacy">นโยบายความเป็นส่วนตัว</a></p>`;
  }

  return `
    <h1 class="page-title">โปรไฟล์</h1>

    ${lineSection}

    ${verificationCard(lineState.verification)}

    <section class="profile-card">
      <h2>${esc(p.name || displayName || 'ชื่อของคุณ')}</h2>
      <small>${esc(p.title || 'ตำแหน่งงาน')} · ${esc(p.location || 'ชายแดนใต้')}</small>
      <div class="completion"
           role="progressbar"
           aria-valuenow="${completionPct}"
           aria-valuemin="0"
           aria-valuemax="100"
           aria-label="โปรไฟล์สมบูรณ์ ${completionPct}%">
        <i style="width:${completionPct}%"></i>
      </div>
      <small>โปรไฟล์สมบูรณ์ ${completionPct}%${hint}</small>
    </section>

    <section class="menu-card">
      <div>
        <span>ประวัติส่วนตัว</span>
        <button class="menu-arrow" data-profile-edit="personal">แก้ไข ›</button>
      </div>
    </section>

    ${employerCta(lineState.verification)}
    ${supportLink()}
    <p class="legal-links"><a href="/terms">ข้อกำหนดการใช้งาน</a> · <a href="/privacy">นโยบายความเป็นส่วนตัว</a></p>`;
}
