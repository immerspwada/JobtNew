import { modeLabel, tagLabel } from '../src/lib/jobInfo.js';
/**
 * Integration tests — render paths that remain active in the app.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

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

global.localStorage = makeMockStorage();
global.sessionStorage = makeMockStorage();

import { jobsSeed } from '../src/data/jobs.js';
import { StorageManager } from '../src/managers/StorageManager.js';
import { renderCard } from '../src/components/JobCard.js';
import { renderSavedJobsScreen } from '../src/components/SavedJobsScreen.js';
import { renderApplicationsScreen } from '../src/components/ApplicationsScreen.js';
import { renderProfileScreen } from '../src/components/ProfileScreen.js';

function reset() {
  StorageManager.resetInstance();
  global.localStorage = makeMockStorage();
  global.sessionStorage = makeMockStorage();
}

test('saved screen shows empty state when nothing saved', () => {
  reset();
  const html = renderSavedJobsScreen([], [], []);
  assert.ok(html.includes('ยังไม่มีงานที่บันทึก'));
  assert.ok(html.includes('<svg class="ico"') && !html.includes('🔖'));
});

test('saved screen shows saved jobs when saved', () => {
  reset();
  const savedIds = ['frontend'];
  const savedJobs = jobsSeed.filter((job) => savedIds.includes(job.id));
  const html = renderSavedJobsScreen(savedJobs, savedIds, []);
  assert.ok(html.includes('Frontend Developer'));
  assert.ok(html.includes('saved'));
});

test('applications screen shows empty state when no applications', () => {
  reset();
  const html = renderApplicationsScreen([], () => null);
  assert.ok(html.includes('ยังไม่มีใบสมัคร'));
  assert.ok(html.includes('<svg class="ico"') && !html.includes('📄'));
});

test('applications screen shows application details and status', () => {
  reset();
  const job = jobsSeed[0];
  const application = {
    jobId: job.id,
    status: 'submitted',
    date: '1 ม.ค. 2568',
  };
  const html = renderApplicationsScreen([application], (id) => jobsSeed.find((item) => item.id === id));
  assert.ok(html.includes(job.title));
  assert.ok(html.includes(job.company));
  assert.ok(html.includes('กำลังพิจารณา'));
  assert.ok(html.includes('1 ม.ค. 2568'));
});

test('applications timeline reflects application status progression', () => {
  reset();
  const job = jobsSeed[0];
  const getJob = (id) => jobsSeed.find((item) => item.id === id);

  const submitted = renderApplicationsScreen([{ jobId: job.id, status: 'submitted', date: '' }], getJob);
  const accepted = renderApplicationsScreen([{ jobId: job.id, status: 'accepted', date: '' }], getJob);

  const submittedDone = (submitted.match(/class="done"/g) || []).length;
  const acceptedDone = (accepted.match(/class="done"/g) || []).length;
  assert.ok(acceptedDone > submittedDone);
});

test('profile screen renders completion bar correctly', () => {
  reset();
  const profile = {
    name: 'Test',
    email: 'a@b.com',
    phone: '08',
    resume: 'cv.pdf',
    title: 'Dev',
    location: 'BKK',
  };
  const html = renderProfileScreen(profile, 100, { linked: true, displayName: 'Test' });
  assert.ok(html.includes('โปรไฟล์สมบูรณ์ 100%'));
  assert.ok(html.includes('width:100%'));
});

test('profile screen shows only the login card when logged out', () => {
  reset();
  const html = renderProfileScreen({ name: '', email: '', phone: '', resume: '', title: '', location: '' }, 0, { linked: false });
  assert.ok(html.includes('line-login-btn'));
  assert.ok(!html.includes('โปรไฟล์สมบูรณ์'));
  assert.ok(!html.includes('profile-card'));
});

test('profile menu has no dead entries', () => {
  reset();
  const html = renderProfileScreen({ name: 'T', email: '', phone: '', resume: '', title: '', location: '' }, 20, { linked: true });
  // privacy is a real link now (not a dead menu row)
  assert.ok(html.includes('href="/privacy"'));
  assert.ok(html.includes('href="/terms"'));
  assert.ok(!html.includes('data-profile-edit="privacy"'));
  assert.ok(!html.includes('ตั้งค่าการแจ้งเตือนงาน'));
});

test('job card renders all required fields', () => {
  reset();
  const job = jobsSeed[0];
  const html = renderCard(job, false, false);
  assert.ok(html.includes(job.title));
  assert.ok(html.includes(job.company));
  assert.ok(html.includes(job.location));
  assert.ok(html.includes(job.salary));
  assert.ok(html.includes('job-icon'), 'no shop logo: a picture of the kind of work');
  assert.ok(html.includes('data-detail'));
  assert.ok(html.includes('data-save'));
  // The card itself opens the detail sheet; the single apply button lives there, not on every card.
  assert.ok(!html.includes('data-apply'));
});

test('job card shows applied badge when already applied', () => {
  reset();
  const job = jobsSeed[0];
  const html = renderCard(job, false, true);
  assert.ok(html.includes('สมัครแล้ว'));
  assert.ok(!html.includes('data-apply'));
});

test('job card shows saved state when saved', () => {
  reset();
  const job = jobsSeed[0];
  const html = renderCard(job, true, false);
  assert.ok(html.includes('class="save saved"') || html.includes('"saved"'));
  assert.ok(html.includes('นำออกจากงานที่บันทึก'));
});

test('job card renders its first three tags', () => {
  reset();
  const job = jobsSeed[0];
  const html = renderCard(job, false, false);
  job.tags.slice(0, 3).forEach((tag) => assert.ok(html.includes(tagLabel(tag))));
});

test('main.js defines the filter-sheet option lists (regression: filter button once threw ReferenceError)', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(src, /const WORK_MODES\s*=/);
  assert.match(src, /const SALARY_OPTIONS\s*=/);
});
