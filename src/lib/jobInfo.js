/**
 * Plain-Thai labels for job facts, shared by the job card and the job detail sheet.
 * Pure functions (no DOM), so they are easy to test.
 */

/** Work mode is stored in English (On-site / Hybrid / Remote); people read Thai. */
export const MODE_TH = { "On-site": "ทำที่สถานที่ทำงาน", Hybrid: "ทำงานผสม (ที่ทำงาน + ที่บ้าน)", Remote: "ทำงานที่บ้าน" };
const MODE_SHORT = { "On-site": "ทำที่สถานที่ทำงาน", Hybrid: "ทำงานผสม", Remote: "ทำงานที่บ้าน" };

export const modeLabel = (mode) => MODE_TH[mode] || mode || "";
/** For tags on a card: the work mode reads short Thai, everything else as written. */
export const tagLabel = (t) => MODE_SHORT[t] || t;

const DAY = 864e5;
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** "วันนี้" / "เมื่อวาน" / "3 วันก่อน" / "12 ธ.ค." — when the job went up. */
export function postedLabel(job, now = Date.now()) {
  const at = job?.published_at || job?.created_at;
  if (!at) return "";
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY);
  if (days <= 0) return "วันนี้";
  if (days === 1) return "เมื่อวาน";
  if (days < 7) return `${days} วันก่อน`;
  return new Date(at).toLocaleDateString("th-TH", { day: "numeric", month: "short" });
}

/** The one wording for that date, on every screen that lists jobs (not yet published → when it was sent in). */
export function postedText(job, now = Date.now()) {
  const when = postedLabel(job, now);
  return when ? `${job.status === "pending" || job.status === "draft" ? "ส่งมา" : "ลงประกาศ"} ${when}` : "";
}

/** Posted today or yesterday (same calendar days as postedLabel, so "ใหม่" never sits next to "3 วันก่อน"). */
export function isNewJob(job, now = Date.now()) {
  const at = job?.published_at || job?.created_at;
  return Boolean(at) && Math.round((startOfDay(now) - startOfDay(at)) / DAY) <= 1;
}

/** "รับสมัครถึง 17 ม.ค." (or "" when the job has no end date). */
export function closingLabel(job) {
  if (!job?.expires_at) return "";
  return `รับสมัครถึง ${new Date(job.expires_at).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}`;
}

// A picture of the kind of work, for shops without a logo: easier to scan than two letters.
const ICONS = {
  "ขาย/บริการ": '<path d="M4 9h16v11H4zM3 9l2-5h14l2 5M9 20v-6h6v6"/>',
  "ช่าง/โรงงาน": '<path d="M14.5 6.5a4 4 0 0 0-5.3 5L4 16.7 7.3 20l5.2-5.2a4 4 0 0 0 5-5.3l-2.8 2.8-3-3z"/>',
  "เทคโนโลยี": '<path d="M5 5h14v10H5zM3 19h18"/>',
  "ออกแบบ": '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>',
  "การตลาด": '<path d="M4 10v4h3l8 4V6l-8 4zM18.5 9.5a4 4 0 0 1 0 5"/>',
  "การเงิน": '<path d="M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/>',
};
const BRIEFCASE = '<path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"/>';
export const jobIcon = (category) => `<svg class="job-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[category] || BRIEFCASE}</svg>`;

/** Sample postings carry "[ตัวอย่าง]" in the title; screens show that as a badge instead. */
export const plainTitle = (title) => String(title || "").replace(/^\[ตัวอย่าง\]\s*/, "");
