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
