/**
 * Integration tests — End-to-end user flow validation
 * Tests: search→apply flow, save/unsave, profile pre-fill, data persistence
 * Requirements: 1.1, 3.1, 4.1, 9.1
 */
import test from 'node:test';
import assert from 'node:assert/strict';

// ── Mock web storage ──────────────────────────────────────────────────────────
function makeMockStorage() {
  const store = new Map();
  return {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
    key: (i) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
}
global.localStorage   = makeMockStorage();
global.sessionStorage = makeMockStorage();

// ── Imports ───────────────────────────────────────────────────────────────────
import { jobsSeed } from '../src/data/jobs.js';
import { SearchManager } from '../src/managers/SearchManager.js';
import { SavedJobsManager } from '../src/managers/SavedJobsManager.js';
import { ProfileManager } from '../src/managers/ProfileManager.js';
import { StorageManager } from '../src/managers/StorageManager.js';
import { renderCard } from '../src/components/JobCard.js';
import { renderSavedJobsScreen } from '../src/components/SavedJobsScreen.js';
import { renderApplicationsScreen } from '../src/components/ApplicationsScreen.js';
import { renderProfileScreen } from '../src/components/ProfileScreen.js';

function reset() {
  StorageManager.resetInstance();
  SavedJobsManager.resetInstance();
  ProfileManager.resetInstance();
  global.localStorage   = makeMockStorage();
  global.sessionStorage = makeMockStorage();
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. Job search flow — Req 1.1, 1.2
// ─────────────────────────────────────────────────────────────────────────────
test('search flow: home screen shows all jobs, search narrows results', () => {
  reset();
  const sm = new SearchManager();
  sm.filters.location = 'ทั้งหมด';

  // All jobs shown when no filter
  const all = sm.searchJobs(jobsSeed);
  assert.strictEqual(all.length, jobsSeed.length);

  // Search "frontend" returns only matching jobs
  sm.setSearchTerm('frontend');
  const filtered = sm.searchJobs(jobsSeed);
  assert.ok(filtered.length >= 1);
  assert.ok(filtered.every((j) =>
    j.title.toLowerCase().includes('frontend') ||
    j.company.toLowerCase().includes('frontend') ||
    j.location.toLowerCase().includes('frontend')
  ));
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. Save / unsave flow — Req 3.1, 3.2, 3.3, 3.4, 3.5
// ─────────────────────────────────────────────────────────────────────────────
test('save flow: toggle save persists and updates saved list', () => {
  reset();
  const mgr = SavedJobsManager.getInstance();

  assert.strictEqual(mgr.isSaved('frontend'), false);

  // Save
  const r1 = mgr.toggle('frontend');
  assert.strictEqual(r1.changedToSaved, true);
  assert.ok(r1.saved.includes('frontend'));
  assert.strictEqual(mgr.isSaved('frontend'), true);

  // Unsave
  const r2 = mgr.toggle('frontend');
  assert.strictEqual(r2.changedToSaved, false);
  assert.ok(!r2.saved.includes('frontend'));
  assert.strictEqual(mgr.isSaved('frontend'), false);
});

test('save flow: persistence — new instance reads saved state from storage', () => {
  reset();
  const mgr1 = SavedJobsManager.getInstance();
  mgr1.save('frontend');
  mgr1.save('product-designer');

  // New instance (simulates page reload)
  SavedJobsManager.resetInstance();
  const mgr2 = SavedJobsManager.getInstance();
  assert.ok(mgr2.isSaved('frontend'));
  assert.ok(mgr2.isSaved('product-designer'));
});

test('save flow: saved screen shows empty state when nothing saved', () => {
  reset();
  const html = renderSavedJobsScreen([], [], []);
  assert.ok(html.includes('ยังไม่มีงานที่บันทึก'));
  assert.ok(html.includes('🔖'));
});

test('save flow: saved screen shows saved jobs when saved', () => {
  reset();
  const savedIds = ['frontend'];
  const savedJobs = jobsSeed.filter((j) => savedIds.includes(j.id));
  const html = renderSavedJobsScreen(savedJobs, savedIds, []);
  assert.ok(html.includes('Frontend Developer'));
  assert.ok(html.includes('saved'));
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. Application tracking — Req 5.1, 5.2, 5.4
// ─────────────────────────────────────────────────────────────────────────────
test('applications screen: shows empty state when no applications', () => {
  reset();
  const html = renderApplicationsScreen([], () => null);
  assert.ok(html.includes('ยังไม่มีใบสมัคร'));
  assert.ok(html.includes('📄'));
});

test('applications screen: shows application with job details and status', () => {
  reset();
  const job = jobsSeed[0];
  const application = {
    jobId: job.id,
    status: 'submitted',
    date: '1 ม.ค. 2568',
  };
  const html = renderApplicationsScreen([application], (id) => jobsSeed.find((j) => j.id === id));
  assert.ok(html.includes(job.title));
  assert.ok(html.includes(job.company));
  assert.ok(html.includes('กำลังพิจารณา'));
  assert.ok(html.includes('1 ม.ค. 2568'));
});

test('applications screen: timeline steps reflect application status', () => {
  reset();
  const job = jobsSeed[0];
  const getJob = (id) => jobsSeed.find((j) => j.id === id);

  const submitted = renderApplicationsScreen(
    [{ jobId: job.id, status: 'submitted', date: '' }], getJob
  );
  const accepted = renderApplicationsScreen(
    [{ jobId: job.id, status: 'accepted', date: '' }], getJob
  );
  // accepted should have more "done" steps
  const submittedDone = (submitted.match(/class="done"/g) || []).length;
  const acceptedDone  = (accepted.match(/class="done"/g) || []).length;
  assert.ok(acceptedDone > submittedDone);
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. Profile management flow — Req 9.1, 9.2, 9.3, 9.4
// ─────────────────────────────────────────────────────────────────────────────
test('profile flow: save and reload profile persists data', () => {
  reset();
  const pm1 = ProfileManager.getInstance();
  pm1.updateProfile({ name: 'สมชาย ใจดี', email: 'somchai@test.com', phone: '0812345678' });

  ProfileManager.resetInstance();
  const pm2 = ProfileManager.getInstance();
  assert.strictEqual(pm2.getProfile().name, 'สมชาย ใจดี');
  assert.strictEqual(pm2.getProfile().email, 'somchai@test.com');
});

test('profile flow: completion percentage increases as fields are filled', () => {
  reset();
  const pm = ProfileManager.getInstance();
  const empty = pm.getCompletionPct();

  pm.updateProfile({ name: 'Test' });
  const partial = pm.getCompletionPct();

  pm.updateProfile({ email: 'a@b.com', phone: '0812345678', resume: 'cv.pdf', title: 'Dev' });
  const full = pm.getCompletionPct();

  assert.ok(partial > empty);
  assert.ok(full > partial);
  assert.strictEqual(full, 100);
});

test('profile flow: profile screen renders completion bar correctly', () => {
  reset();
  const profile = { name: 'Test', email: 'a@b.com', phone: '08', resume: 'cv.pdf', title: 'Dev', location: 'BKK' };
  const html = renderProfileScreen(profile, 100);
  assert.ok(html.includes('โปรไฟล์สมบูรณ์ 100%'));
  assert.ok(html.includes('width:100%'));
});

test('profile flow: pre-fill returns profile fields for application forms', () => {
  reset();
  const pm = ProfileManager.getInstance();
  pm.updateProfile({ name: 'พิมพ์', email: 'p@test.com', phone: '0891234567', resume: 'cv.pdf' });
  const prefill = pm.getApplicationPrefill();
  assert.strictEqual(prefill.name, 'พิมพ์');
  assert.strictEqual(prefill.email, 'p@test.com');
  assert.strictEqual(prefill.phone, '0891234567');
  assert.strictEqual(prefill.resume, 'cv.pdf');
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Job card rendering — Req 2.1, 2.4
// ─────────────────────────────────────────────────────────────────────────────
test('job card: renders all required fields', () => {
  reset();
  const job = jobsSeed[0];
  const html = renderCard(job, false, false);
  assert.ok(html.includes(job.title));
  assert.ok(html.includes(job.company));
  assert.ok(html.includes(job.location));
  assert.ok(html.includes(job.salary));
  assert.ok(html.includes(job.logo));
  assert.ok(html.includes('data-detail'));
  assert.ok(html.includes('data-save'));
  assert.ok(html.includes('data-apply'));
});

test('job card: shows applied badge when already applied', () => {
  reset();
  const job = jobsSeed[0];
  const html = renderCard(job, false, true);
  assert.ok(html.includes('สมัครแล้ว'));
  assert.ok(!html.includes('data-apply'));
});

test('job card: shows saved state when saved', () => {
  reset();
  const job = jobsSeed[0];
  const html = renderCard(job, true, false);
  assert.ok(html.includes('class="save saved"') || html.includes('"saved"'));
  assert.ok(html.includes('นำออกจากงานที่บันทึก'));
});

test('job card: renders all tags', () => {
  reset();
  const job = jobsSeed[0]; // has tags array
  const html = renderCard(job, false, false);
  job.tags.forEach((tag) => assert.ok(html.includes(tag)));
});
