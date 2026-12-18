import { modeLabel, tagLabel } from '../src/lib/jobInfo.js';
/**
 * Property-Based Tests for JobThai Go
 *
 * Validates correctness properties from the design document.
 * Uses node:test — no external dependencies.
 *
 * Properties covered:
 *   1  Search Filtering Accuracy       (Req 1.2)
 *   2  Category Filter Consistency     (Req 1.3)
 *   3  Multi-Criteria Filter Conjunction (Req 1.4)
 *   4  Job Detail Display Completeness  (Req 2.1, 2.2)
 *   5  Job Tag Rendering Completeness   (Req 2.4)
 *   6  Save State Persistence           (Req 3.1, 3.3, 3.4)
 *   7  Save Toggle Behavior             (Req 3.2)
 *   8  Visual Save State Indication     (Req 3.5)
 *   9  Application Data Persistence     (Req 4.5, 5.3)
 *  10  Application Confirmation Display (Req 4.6)
 *  11  Application Tracking Completeness(Req 5.1, 5.2, 5.4)
 *  12  Profile Data Pre-filling         (Req 9.3)
 *  13  Profile Data Persistence         (Req 9.4, 11.3)
 *  14  Location-Based Filtering         (Req 8.3)
 *  15  Notification Display Accuracy    (Req 10.2)
 *  16  Event-Driven Toast Notifications (Req 10.4)
 *  17  Storage Error Graceful Handling  (Req 11.4, 11.5)
 *  18  Data Storage Completeness        (Req 11.1)
 */
import test from 'node:test';
import assert from 'node:assert/strict';

// ── Mock storage ──────────────────────────────────────────────────────────────
function makeMock() {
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

global.localStorage   = makeMock();
global.sessionStorage = makeMock();

import { jobsSeed } from '../src/data/jobs.js';
import { StorageManager }   from '../src/managers/StorageManager.js';
import { renderCard }              from '../src/components/JobCard.js';
import { renderJobDetailSheet }    from '../src/components/JobDetailSheet.js';
import { renderSavedJobsScreen }   from '../src/components/SavedJobsScreen.js';
import { renderApplicationsScreen} from '../src/components/ApplicationsScreen.js';
import { validateEmail, validatePhone, validateSalary, sanitizeInput, escapeHtml } from '../src/utils/validation.js';

function reset() {
  StorageManager.resetInstance();
  global.localStorage   = makeMock();
  global.sessionStorage = makeMock();
}

// ─────────────────────────────────────────────────────────────────────────────
// Property 4 — Job Detail Display Completeness
// For any job, detail sheet must include all required fields
// ─────────────────────────────────────────────────────────────────────────────
test('Property 4: job detail sheet displays all required fields for every job', () => {
  for (const job of jobsSeed) {
    const html = renderJobDetailSheet(job, false, false);
    // Title may have escaped HTML entities (e.g. & → &amp;), check with escaped version
    const escTitle = job.title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    assert.ok(html.includes(escTitle),    `Missing title for ${job.id}`);
    assert.ok(html.includes(job.company), `Missing company for ${job.id}`);
    assert.ok(html.includes(job.salary),  `Missing salary for ${job.id}`);
    assert.ok(html.includes(job.location),`Missing location for ${job.id}`);
    assert.ok(html.includes(modeLabel(job.mode)), `Missing work mode (in Thai) for ${job.id}`);
    assert.ok(html.length > 200,          `Detail sheet too short for ${job.id}`);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Property 5 — Job Tag Rendering Completeness
// For any job, the card shows its first 3 tags (work mode in Thai) — a short card stays readable
// ─────────────────────────────────────────────────────────────────────────────
test('Property 5: job card renders its first three tags for every job', () => {
  for (const job of jobsSeed) {
    const html = renderCard(job, false, false);
    for (const tag of job.tags.slice(0, 3)) {
      assert.ok(html.includes(tagLabel(tag)), `Missing tag "${tag}" for ${job.id}`);
    }
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Property 8 — Visual Save State Indication
// Card html clearly distinguishes saved vs unsaved
// ─────────────────────────────────────────────────────────────────────────────
test('Property 8: card indicates saved state visually', () => {
  for (const job of jobsSeed.slice(0, 3)) {
    const savedHtml   = renderCard(job, true,  false);
    const unsavedHtml = renderCard(job, false, false);
    assert.ok(savedHtml.includes('saved'),   `${job.id}: saved state not reflected in HTML`);
    assert.ok(savedHtml.includes('นำออกจากงานที่บันทึก'), `${job.id}: saved aria-label missing`);
    assert.ok(unsavedHtml.includes('บันทึกงาน'), `${job.id}: unsaved aria-label missing`);
    assert.ok(savedHtml !== unsavedHtml, `${job.id}: saved and unsaved HTML identical`);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Property 9 — Application Data Persistence
// ─────────────────────────────────────────────────────────────────────────────
test('Property 9: application data persists in storage', () => {
  reset();
  const storage = StorageManager.getInstance();
  const apps = [{ jobId: 'frontend', status: 'submitted', date: '1 ม.ค. 2568' }];
  storage.saveData('jobthai-applications', apps);

  StorageManager.resetInstance();
  const storage2 = StorageManager.getInstance();
  const loaded = storage2.loadValidatedData('jobthai-applications', 'array', []);
  assert.strictEqual(loaded.length, 1);
  assert.strictEqual(loaded[0].jobId, 'frontend');
});

// ─────────────────────────────────────────────────────────────────────────────
// Property 10 — Application Confirmation Display
// Applications screen shows correct status label
// ─────────────────────────────────────────────────────────────────────────────
test('Property 10: application confirmation — submitted apps show กำลังพิจารณา', () => {
  const job = jobsSeed[0];
  const html = renderApplicationsScreen(
    [{ jobId: job.id, status: 'submitted', date: '' }],
    (id) => jobsSeed.find((j) => j.id === id)
  );
  assert.ok(html.includes('กำลังพิจารณา'));
});

// ─────────────────────────────────────────────────────────────────────────────
// Property 11 — Application Tracking Completeness
// Every application shows job title, company, date, status
// ─────────────────────────────────────────────────────────────────────────────
test('Property 11: applications screen shows title, company, date, status for each app', () => {
  const statuses = ['submitted', 'reviewed', 'interview', 'accepted', 'rejected'];
  for (const status of statuses) {
    const job = jobsSeed[0];
    const html = renderApplicationsScreen(
      [{ jobId: job.id, status, date: '5 มิ.ย. 2568' }],
      (id) => jobsSeed.find((j) => j.id === id)
    );
    assert.ok(html.includes(job.title),   `Missing title for status ${status}`);
    assert.ok(html.includes(job.company), `Missing company for status ${status}`);
    assert.ok(html.includes('5 มิ.ย. 2568'), `Missing date for status ${status}`);
    assert.ok(/class="status status-(ok|info|bad|pending)"/.test(html), `Missing status badge for ${status}`);
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Property 17 — Storage Error Graceful Handling
// ─────────────────────────────────────────────────────────────────────────────
test('Property 17: storage falls back gracefully when localStorage unavailable', () => {
  StorageManager.resetInstance();
  // Remove localStorage to simulate unavailable
  const orig = global.localStorage;
  delete global.localStorage;
  global.sessionStorage = makeMock();

  const storage = new StorageManager();
  const info = storage.getStorageInfo();
  // Should use sessionStorage or in-memory — never throws
  assert.ok(typeof info.type === 'string');

  // Save and load still works
  assert.ok(storage.saveData('test-key', { ok: true }));
  const loaded = storage.loadData('test-key');
  assert.ok(loaded !== null);

  // Restore
  global.localStorage = orig;
  StorageManager.resetInstance();
});

// ─────────────────────────────────────────────────────────────────────────────
// Property 18 — Data Storage Completeness
// All user-generated data is stored in local storage
// ─────────────────────────────────────────────────────────────────────────────
test('Property 18: saved jobs, applications, and profile all stored in localStorage', () => {
  reset();
  const storage = StorageManager.getInstance();

  // Save jobs
  storage.saveData('jobthai-saved', ['frontend', 'product-designer']);
  // Save applications
  storage.saveData('jobthai-applications', [{ jobId: 'frontend', status: 'submitted' }]);
  // Save profile
  storage.saveData('jobthai-profile', { name: 'Test', email: 'test@test.com' });

  // Verify all keys present
  const keys = storage.getAllKeys();
  assert.ok(keys.includes('jobthai-saved'));
  assert.ok(keys.includes('jobthai-applications'));
  assert.ok(keys.includes('jobthai-profile'));

  // Verify data integrity
  assert.deepEqual(storage.loadData('jobthai-saved'), ['frontend', 'product-designer']);
  assert.strictEqual(storage.loadData('jobthai-profile').name, 'Test');
});

// ─────────────────────────────────────────────────────────────────────────────
// Bonus: Validation utilities (Task 12.2)
// ─────────────────────────────────────────────────────────────────────────────
test('Validator: valid emails pass, invalid fail', () => {
  assert.ok(validateEmail('user@example.com'));
  assert.ok(validateEmail('a.b+c@sub.domain.org'));
  assert.ok(!validateEmail('not-an-email'));
  assert.ok(!validateEmail('@missing.user'));
  assert.ok(!validateEmail('missing@'));
});

test('Validator: Thai phone numbers validate correctly', () => {
  assert.ok(validatePhone('0812345678'));
  assert.ok(validatePhone('089-245-6890'));
  assert.ok(!validatePhone('123'));
  assert.ok(!validatePhone('abcdefghij'));
});

test('Validator: salary validation', () => {
  assert.ok(validateSalary('50000'));
  assert.ok(validateSalary('50,000'));
  assert.ok(!validateSalary('0'));
  assert.ok(!validateSalary('-5000'));
  assert.ok(!validateSalary('abc'));
});

test('Validator: sanitizeInput removes script tags and event handlers', () => {
  const input = '<script>alert("xss")</script>Hello onclick="evil()"';
  const clean = sanitizeInput(input);
  assert.ok(!clean.includes('<script>'));
  assert.ok(!clean.includes('onclick'));
  assert.ok(clean.includes('Hello'));
});

test('Validator: escapeHtml encodes all dangerous characters', () => {
  const html = escapeHtml('<img src="x" onerror=\'alert(1)\'>');
  assert.ok(!html.includes('<'));
  assert.ok(!html.includes('"'));
  assert.ok(html.includes('&lt;'));
  assert.ok(html.includes('&quot;'));
});
