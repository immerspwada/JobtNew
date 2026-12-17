/**
 * Profile-driven helpers: completion checklist and job matching.
 * Pure functions (no DOM, no storage) so they are easy to test.
 */

import { PROVINCES } from "./geo.js";

const FIELDS = [
  { key: "name", label: "ชื่อ-นามสกุล", benefit: "ใช้กรอกใบสมัครให้อัตโนมัติ" },
  { key: "phone", label: "เบอร์โทรศัพท์", benefit: "นายจ้างติดต่อกลับได้เร็วขึ้น" },
  { key: "title", label: "ตำแหน่งงานที่สนใจ", benefit: "เราจะจัดงานที่ตรงกับคุณขึ้นก่อน" },
  { key: "location", label: "รหัสไปรษณีย์", benefit: "เราจะแสดงงานใกล้คุณก่อน" },
];

/** Completion based on the fields the app actually uses (email is optional). */
export function profileCompletion(profile = {}) {
  const missing = FIELDS.filter((f) => !String(profile[f.key] ?? "").trim());
  const pct = Math.round(((FIELDS.length - missing.length) / FIELDS.length) * 100);
  return { pct, missing };
}

const norm = (s) => String(s ?? "").toLowerCase().trim();

/** Words worth matching on: whitespace/comma separated tokens of 2+ chars, plus the whole phrase. */
function tokens(text) {
  const t = norm(text);
  if (!t) return [];
  const parts = t.split(/[\s,/|]+/).filter((x) => x.length >= 2);
  return [...new Set([t, ...parts])];
}

/** How well a job fits the profile (0 = no signal). Position weighs more than place. */
export function matchScore(job, profile = {}) {
  const wantTitle = tokens(profile.title);
  const wantPlace = norm(profile.location);
  let score = 0;

  if (wantTitle.length) {
    const title = norm(job.title);
    const other = norm([job.category, ...(job.tags || [])].join(" "));
    if (wantTitle.some((w) => title.includes(w) || (title.length >= 3 && w.includes(title)))) score += 3;
    else if (wantTitle.some((w) => other.includes(w))) score += 2;
  }
  if (wantPlace) {
    const where = norm(job.location);
    const province = PROVINCES.find((pv) => wantPlace.includes(norm(pv)));
    if (province) {
      // "อำเภอ, จังหวัด": same province is the main signal, the same district is a bonus
      if (where.includes(norm(province))) {
        score += 2;
        const district = wantPlace.split(",")[0].trim();
        if (district && district !== norm(province) && where.includes(district)) score += 1;
      }
    } else if (where && (where.includes(wantPlace) || wantPlace.includes(where))) score += 2; // older free-text values
  }
  return score;
}

/** Same jobs, best matches first; order is unchanged when the profile has no signal. */
export function rankJobs(jobs, profile = {}) {
  if (!norm(profile.title) && !norm(profile.location)) return jobs;
  return jobs
    .map((job, i) => ({ job, i, s: matchScore(job, profile) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.job);
}

/** Top jobs that actually match (score > 0). */
export function bestMatches(jobs, profile = {}, limit = 3) {
  return rankJobs(jobs, profile).filter((j) => matchScore(j, profile) > 0).slice(0, limit);
}
