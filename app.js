const jobs = [
  {
    id: "product-designer",
    title: "Product Designer (Mobile App)",
    company: "FlowPay Thailand",
    logo: "FP",
    salary: "45,000 - 65,000 บาท/เดือน",
    location: "อโศก, กรุงเทพฯ",
    mode: "Hybrid",
    category: "ออกแบบ",
    tags: ["ประจำ", "Hybrid", "ประสบการณ์ 2-4 ปี"],
    description: "ออกแบบประสบการณ์การชำระเงินบนแอปที่ใช้งานง่าย ร่วมงานกับ Product และ Engineering เพื่อส่งมอบฟีเจอร์คุณภาพ",
    requirements: ["ใช้ Figma และสร้าง Design System ได้", "มี Portfolio งาน Mobile UI/UX", "สื่อสารและทดสอบกับผู้ใช้ได้"]
  },
  {
    id: "frontend",
    title: "Frontend Developer",
    company: "GreenCart",
    logo: "GC",
    salary: "50,000 - 80,000 บาท/เดือน",
    location: "พระโขนง, กรุงเทพฯ",
    mode: "Remote",
    category: "เทคโนโลยี",
    tags: ["ประจำ", "Remote", "React"],
    description: "พัฒนา storefront ที่เร็วและเข้าถึงได้สำหรับธุรกิจค้าปลีกยุคใหม่ พร้อมร่วมปรับปรุงประสบการณ์ลูกค้า",
    requirements: ["ประสบการณ์ React หรือ Vue", "เข้าใจ Responsive Web และ Accessibility", "ทำงานร่วมกับ API ได้"]
  },
  {
    id: "marketing",
    title: "Digital Marketing Executive",
    company: "Bright Habitat",
    logo: "BH",
    salary: "32,000 - 45,000 บาท/เดือน",
    location: "รัชดา, กรุงเทพฯ",
    mode: "On-site",
    category: "การตลาด",
    tags: ["ประจำ", "On-site", "เริ่มงานทันที"],
    description: "ดูแลแคมเปญสื่อออนไลน์ วิเคราะห์ผล และสร้างการเติบโตให้แบรนด์ที่อยู่อาศัยสมัยใหม่",
    requirements: ["ใช้งาน Ads Manager ได้", "วิเคราะห์ performance report", "เขียนคอนเทนต์ภาษาไทยดี"]
  },
  {
    id: "accountant",
    title: "เจ้าหน้าที่บัญชี AP",
    company: "Nimble Logistics",
    logo: "NL",
    salary: "25,000 - 33,000 บาท/เดือน",
    location: "บางนา, กรุงเทพฯ",
    mode: "On-site",
    category: "การเงิน",
    tags: ["ประจำ", "On-site", "โบนัส"],
    description: "ดูแลเอกสารเจ้าหนี้ ตรวจสอบยอดชำระ และสนับสนุนทีมการเงินของธุรกิจโลจิสติกส์",
    requirements: ["ปริญญาตรีบัญชี", "ใช้ Excel ได้คล่อง", "ละเอียดรอบคอบ"]
  }
];

const profile = {
  name: "พิมพ์ชนก ศรีสุข",
  email: "pimchanok.s@email.com",
  phone: "089-245-6890",
  resume: "Resume_Pimchanok_2026.pdf"
};

const state = {
  view: "home",
  search: "",
  category: "ทั้งหมด",
  filters: { mode: "ทั้งหมด", salary: "ทั้งหมด" },
  saved: getLocalStorageItem("jobthai-saved", '["frontend"]'),
  applications: getLocalStorageItem("jobthai-applications", "[]"),
  selectedJob: null,
  applyStep: 1,
  draft: { cover: "", start: "ภายใน 30 วัน", expected: "" }
};

const content = document.getElementById("content");
const backdrop = document.getElementById("sheet-backdrop");
const jobSheet = document.getElementById("job-sheet");
const filterSheet = document.getElementById("filter-sheet");
const applySheet = document.getElementById("apply-sheet");
const toast = document.getElementById("toast");

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function getLocalStorageItem(key, defaultValue) {
  // Check if running in a browser environment with localStorage support
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      // Attempt to retrieve and parse the item
      return JSON.parse(localStorage.getItem(key) || defaultValue);
    } catch (e) {
      // Log error if parsing fails and return default
      console.error(`Error parsing localStorage item "${key}":`, e);
      return JSON.parse(defaultValue);
    }
  }
  // If not in a browser environment or localStorage is not available, return the default value
  return JSON.parse(defaultValue);
}

function setLocalStorageItem(key, value) {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.error(`Error setting localStorage item "${key}":`, e);
    }
  }
}

function persist() {
  setLocalStorageItem("jobthai-saved", state.saved);
  setLocalStorageItem("jobthai-applications", state.applications);
}

function iconSearch() {
  return '<svg viewBox="0 0 24 24"><path d="m21 21-4.5-4.5M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14"/></svg>';
}

function iconSave() {
  return '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>';
}

function filteredJobs() {
  const term = state.search.trim().toLowerCase();
  return jobs.filter((job) => {
    const textMatch = !term || `${job.title} ${job.company} ${job.location}`.toLowerCase().includes(term);
    const catMatch = state.category === "ทั้งหมด" || job.category === state.category;
    const modeMatch = state.filters.mode === "ทั้งหมด" || job.mode === state.filters.mode;
    const lowerSalary = Number(job.salary.replace(/,/g, "").match(/\d+/)[0]);
    const salaryMatch = state.filters.salary === "ทั้งหมด" ||
      (state.filters.salary === "30,000+" && lowerSalary >= 30000) ||
      (state.filters.salary === "50,000+" && lowerSalary >= 50000);
    return textMatch && catMatch && modeMatch && salaryMatch;
  });
}

function card(job) {
  const saved = state.saved.includes(job.id);
  return `
    <article class="job-card" data-detail="${job.id}">
      <div class="job-head">
        <div class="company-logo">${job.logo}</div>
        <div class="job-title"><h3>${job.title}</h3><p>${job.company} · ${job.location}</p></div>
        <button class="save ${saved ? "saved" : ""}" data-save="${job.id}" aria-label="${saved ? "นำออกจากงานที่บันทึก" : "บันทึกงาน"}">${iconSave()}</button>
      </div>
      <div class="tags">${job.tags.map((tag) => `<span class="tag">${tag}</span>`).join("")}</div>
      <div class="salary">
        <strong>${job.salary}</strong>
        <button class="apply-mini" data-apply="${job.id}">สมัครเลย</button>
      </div>
    </article>`;
}

function renderHome() {
  const list = filteredJobs();
  content.innerHTML = `
    <section class="hero">
      <h1>ค้นหางานที่ใช่<br><span>เริ่มอนาคตใหม่วันนี้</span></h1>
      <div class="search-row">
        <label class="search-box">
          <span class="search-icon">${iconSearch()}</span>
          <input id="search" type="search" value="${escapeHtml(state.search)}" placeholder="ตำแหน่ง, บริษัท หรือพื้นที่" aria-label="ค้นหางาน">
        </label>
        <button id="filters" class="filter-button" aria-label="กรองงาน">
          <svg viewBox="0 0 24 24"><path d="M4 6h16M7 12h10M10 18h4"/></svg>
        </button>
      </div>
    </section>
    <div class="chips" aria-label="ประเภทงาน">
      ${["ทั้งหมด", "เทคโนโลยี", "ออกแบบ", "การตลาด", "การเงิน"].map((item) =>
        `<button class="chip ${state.category === item ? "active" : ""}" data-category="${item}">${item}</button>`).join("")}
    </div>
    <div class="section-heading"><h2>งานแนะนำสำหรับคุณ</h2><span>${list.length} ตำแหน่ง</span></div>
    <div class="job-list">${list.length ? list.map(card).join("") : empty("ไม่พบงานที่ตรงกับการค้นหา", "ลองปรับตัวกรองหรือคำค้นหา")}</div>`;
}

function empty(title, subtitle) {
  return `<div class="empty"><div class="circle">⌕</div><h2>${title}</h2><p>${subtitle}</p></div>`;
}

function renderSaved() {
  const list = jobs.filter((job) => state.saved.includes(job.id));
  content.innerHTML = `<h1 class="page-title">งานที่บันทึกไว้</h1>
    <div class="job-list">${list.length ? list.map(card).join("") : empty("ยังไม่มีงานที่บันทึก", "แตะไอคอนบันทึกบนงานที่สนใจ")}</div>`;
}

function renderApplications() {
  content.innerHTML = `<h1 class="page-title">ใบสมัครของฉัน</h1>
    ${state.applications.filter((item) => getJob(item.jobId)).length ? state.applications.filter((item) => getJob(item.jobId)).map((item) => {
      const job = jobs.find((current) => current.id === item.jobId);
      return `<article class="application">
        <header><div><h3>${job.title}</h3><p>${job.company} · ส่งเมื่อ ${escapeHtml(item.date)}</p></div><span class="status">กำลังพิจารณา</span></header>
        <div class="timeline" aria-label="สถานะใบสมัคร"><i class="done"></i><i class="done"></i><i></i><i></i></div>
      </article>`;
    }).join("") : empty("ยังไม่มีใบสมัคร", "งานใหม่รอให้คุณส่งใบสมัครแรกอยู่")}`;
}

function renderProfile() {
  content.innerHTML = `<h1 class="page-title">โปรไฟล์</h1>
    <section class="profile-card">
      <h2>${profile.name}</h2><small>Product Designer · กรุงเทพฯ</small>
      <div class="completion"><i></i></div><small>โปรไฟล์สมบูรณ์ 82% · เพิ่ม Portfolio เพื่อให้โดดเด่นขึ้น</small>
    </section>
    <section class="menu-card">
      <div><span>ประวัติส่วนตัว</span><span>›</span></div>
      <div><span>เรซูเม่และ Portfolio</span><span>1 ไฟล์ ›</span></div>
      <div><span>ตั้งค่าการแจ้งเตือนงาน</span><span>›</span></div>
      <div><span>ความเป็นส่วนตัว</span><span>›</span></div>
    </section>`;
}

function render() {
  document.querySelectorAll(".nav-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === state.view);
  });
  if (state.view === "home") renderHome();
  if (state.view === "saved") renderSaved();
  if (state.view === "applications") renderApplications();
  if (state.view === "profile") renderProfile();
}

function openLayer(layer) {
  backdrop.classList.remove("hidden");
  layer.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeLayers() {
  [backdrop, jobSheet, filterSheet, applySheet].forEach((layer) => layer.classList.add("hidden"));
  document.body.style.overflow = "";
}

function getJob(id) {
  return jobs.find((job) => job.id === id);
}

function showDetail(job) {
  state.selectedJob = job;
  jobSheet.innerHTML = `<div class="handle"></div>
    <div class="detail-top">
      <div class="company-logo">${job.logo}</div>
      <div><h2>${job.title}</h2><p>${job.company}</p><p class="detail-meta">${job.location} · ${job.mode}</p></div>
    </div>
    <div class="detail-pay">${job.salary}</div>
    <div class="description">
      <h3>รายละเอียดงาน</h3><p>${job.description}</p>
      <h3>คุณสมบัติ</h3><ul>${job.requirements.map((item) => `<li>${item}</li>`).join("")}</ul>
    </div>
    <div class="sheet-actions">
      <button class="save-large save ${state.saved.includes(job.id) ? "saved" : ""}" data-save="${job.id}" aria-label="บันทึกงาน">${iconSave()}</button>
      <button class="primary" data-apply="${job.id}">สมัครงานนี้</button>
    </div>`;
  openLayer(jobSheet);
}

function showFilters() {
  const modes = ["ทั้งหมด", "Remote", "Hybrid", "On-site"];
  const salary = ["ทั้งหมด", "30,000+", "50,000+"];
  filterSheet.innerHTML = `<div class="handle"></div><h2 class="sheet-title">กรองงาน</h2>
    <div class="filter-group"><label>รูปแบบการทำงาน</label><div class="options">${modes.map((item) =>
      `<button class="option ${state.filters.mode === item ? "selected" : ""}" data-mode="${item}">${item}</button>`).join("")}</div></div>
    <div class="filter-group"><label>เงินเดือนขั้นต่ำ</label><div class="options">${salary.map((item) =>
      `<button class="option ${state.filters.salary === item ? "selected" : ""}" data-salary="${item}">${item}</button>`).join("")}</div></div>
    <button class="primary" id="apply-filters">แสดงงานที่ตรงกัน</button>`;
  openLayer(filterSheet);
}

function startApply(job) {
  state.selectedJob = job;
  state.applyStep = 1;
  state.draft = { cover: "", start: "ภายใน 30 วัน", expected: job.salary.split(" ")[0] };
  jobSheet.classList.add("hidden");
  renderApply();
  openLayer(applySheet);
}

function renderApply() {
  const job = state.selectedJob;
  let body = "";
  if (state.applyStep === 1) {
    body = `<div class="field"><label for="applicant-name">ชื่อ-นามสกุล</label><input id="applicant-name" value="${profile.name}" readonly></div>
      <div class="field"><label for="applicant-email">อีเมล</label><input id="applicant-email" value="${profile.email}" readonly></div>
      <div class="field"><label for="applicant-phone">เบอร์โทรศัพท์</label><input id="applicant-phone" value="${profile.phone}" readonly></div>
      <div class="field"><label>เรซูเม่</label><div class="upload">✓ ${profile.resume} &nbsp; เปลี่ยนไฟล์</div></div>`;
  } else if (state.applyStep === 2) {
    body = `<div class="field"><label for="expected">เงินเดือนที่คาดหวัง</label><input id="expected" value="${escapeHtml(state.draft.expected)}" placeholder="เช่น 55,000 บาท"></div>
      <div class="field"><label for="start">พร้อมเริ่มงานเมื่อใด</label><select id="start"><option>ทันที</option><option selected>ภายใน 30 วัน</option><option>มากกว่า 30 วัน</option></select></div>
      <div class="field"><label for="cover">ข้อความแนะนำตัว (ไม่บังคับ)</label><textarea id="cover" placeholder="เล่าเหตุผลที่คุณเหมาะกับตำแหน่งนี้">${escapeHtml(state.draft.cover)}</textarea></div>`;
  } else {
    body = `<p>ตรวจสอบข้อมูลก่อนส่งให้ <strong>${job.company}</strong></p>
      <div class="summary"><p><strong>${job.title}</strong></p><p>${profile.name}</p><p>${profile.resume}</p><p>เงินเดือนที่คาดหวัง: ${escapeHtml(state.draft.expected || "-")}</p><p>เริ่มงาน: ${escapeHtml(state.draft.start)}</p></div>`;
  }
  applySheet.innerHTML = `<div class="handle"></div>
    <h2 class="sheet-title">สมัครงาน</h2>
    <div class="stepper">${[1, 2, 3].map((step) => `<i class="step ${state.applyStep >= step ? "current" : ""}"></i>`).join("")}</div>
    ${body}
    <button class="primary" id="next-apply">${state.applyStep === 3 ? "ยืนยันส่งใบสมัคร" : "ถัดไป"}</button>`;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2300);
}

function toggleSave(id) {
  if (state.saved.includes(id)) {
    state.saved = state.saved.filter((saved) => saved !== id);
    showToast("นำออกจากงานที่บันทึกแล้ว");
  } else {
    state.saved.push(id);
    showToast("บันทึกงานเรียบร้อย");
  }
  persist();
  render();
  if (!jobSheet.classList.contains("hidden")) showDetail(getJob(id));
}

document.addEventListener("click", (event) => {
  const target = event.target.closest("button, article[data-detail]");
  if (!target) return;
  if (target.matches(".nav-item")) {
    state.view = target.dataset.view;
    render();
    return;
  }
  if (target.dataset.save) {
    event.stopPropagation();
    toggleSave(target.dataset.save);
    return;
  }
  if (target.dataset.apply) {
    event.stopPropagation();
    startApply(getJob(target.dataset.apply));
    return;
  }
  if (target.dataset.detail) {
    showDetail(getJob(target.dataset.detail));
    return;
  }
  if (target.id === "filters") showFilters();
  if (target.dataset.category) {
    state.category = target.dataset.category;
    render();
  }
  if (target.dataset.mode) {
    state.filters.mode = target.dataset.mode;
    showFilters();
  }
  if (target.dataset.salary) {
    state.filters.salary = target.dataset.salary;
    showFilters();
  }
  if (target.id === "apply-filters") {
    closeLayers();
    render();
  }
  if (target.id === "next-apply") {
    if (state.applyStep === 2) {
      state.draft.expected = document.getElementById("expected").value;
      state.draft.start = document.getElementById("start").value;
      state.draft.cover = document.getElementById("cover").value;
    }
    if (state.applyStep < 3) {
      state.applyStep += 1;
      renderApply();
    } else {
      const alreadyApplied = state.applications.some((item) => item.jobId === state.selectedJob.id);
      if (!alreadyApplied) {
        state.applications.unshift({
          jobId: state.selectedJob.id,
          date: new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(new Date())
        });
        persist();
      }
      closeLayers();
      state.view = "applications";
      render();
      showToast(alreadyApplied ? "คุณเคยสมัครตำแหน่งนี้แล้ว" : "ส่งใบสมัครสำเร็จ");
    }
  }
});

content.addEventListener("input", (event) => {
  if (event.target.id === "search") {
    state.search = event.target.value;
    renderHome();
    const search = document.getElementById("search");
    search.focus();
    search.setSelectionRange(search.value.length, search.value.length);
  }
});

backdrop.addEventListener("click", closeLayers);
render();

if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js"));
}