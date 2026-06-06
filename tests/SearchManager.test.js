/**
 * SearchManager tests — uses node:test (no external dependencies)
 *
 * Test data is sourced from src/data/jobs.js (the offline fallback seed).
 * We provide minimal localStorage / sessionStorage globals so that
 * StorageManager (imported transitively) can initialise without a browser.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

// ---------------------------------------------------------------------------
// Provide lightweight in-memory storage globals before any module that reads
// them is imported.
// ---------------------------------------------------------------------------
function makeMockStorage() {
  const store = new Map();
  return {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: k => store.delete(k),
    clear: () => store.clear(),
    key: i => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
}

global.localStorage   = makeMockStorage();
global.sessionStorage = makeMockStorage();

// ---------------------------------------------------------------------------
// Now it is safe to import modules that depend on StorageManager.
// ---------------------------------------------------------------------------
import { jobsSeed } from '../src/data/jobs.js';
import { SearchManager } from '../src/managers/SearchManager.js';
import { StorageManager } from '../src/managers/StorageManager.js';

// ---------------------------------------------------------------------------
// Helper — create a fresh SearchManager with all filters reset to "ทั้งหมด"
// so each test starts from a clean state.
// ---------------------------------------------------------------------------
function newManager() {
  // Reset the StorageManager singleton so each test gets a clean storage.
  StorageManager.resetInstance();
  global.localStorage   = makeMockStorage();
  global.sessionStorage = makeMockStorage();

  const sm = new SearchManager();
  // Override the persisted default location to "ทั้งหมด" so location filter
  // does not restrict results unless a test explicitly sets it.
  sm.filters.location = 'ทั้งหมด';
  sm.searchTerm = '';
  return sm;
}

// ---------------------------------------------------------------------------
// 1. Empty search term returns all jobs
// ---------------------------------------------------------------------------
test('empty search term returns all jobs', () => {
  const sm = newManager();
  sm.setSearchTerm('');
  const results = sm.searchJobs(jobsSeed);
  assert.strictEqual(results.length, jobsSeed.length);
});

// ---------------------------------------------------------------------------
// 2. Search by job title — partial, case-insensitive
// ---------------------------------------------------------------------------
test('search by job title — partial match, case-insensitive', () => {
  const sm = newManager();
  sm.setSearchTerm('frontend');   // lower-case; job has "Frontend Developer"
  const results = sm.searchJobs(jobsSeed);
  assert.ok(results.length >= 1, 'should find at least one result');
  assert.ok(
    results.every(j =>
      j.title.toLowerCase().includes('frontend') ||
      j.company.toLowerCase().includes('frontend') ||
      j.location.toLowerCase().includes('frontend')
    ),
    'every result must contain the term in title, company, or location'
  );
});

// ---------------------------------------------------------------------------
// 3. Search by company name
// ---------------------------------------------------------------------------
test('search by company name returns matching jobs', () => {
  const sm = newManager();
  sm.setSearchTerm('GreenCart');
  const results = sm.searchJobs(jobsSeed);
  assert.ok(results.length >= 1);
  assert.ok(results.some(j => j.company === 'GreenCart'));
});

// ---------------------------------------------------------------------------
// 4. Category filter — exact match
// ---------------------------------------------------------------------------
test('category filter returns only jobs in that category', () => {
  const sm = newManager();
  sm.setCategoryFilter('เทคโนโลยี');
  const results = sm.searchJobs(jobsSeed);
  assert.ok(results.length >= 1);
  assert.ok(results.every(j => j.category === 'เทคโนโลยี'));
});

// ---------------------------------------------------------------------------
// 5. Work mode filter
// ---------------------------------------------------------------------------
test('work mode filter returns only jobs with that mode', () => {
  const sm = newManager();
  sm.setModeFilter('Remote');
  const results = sm.searchJobs(jobsSeed);
  assert.ok(results.length >= 1);
  assert.ok(results.every(j => j.mode === 'Remote'));
});

// ---------------------------------------------------------------------------
// 6. Salary threshold filters
// ---------------------------------------------------------------------------
test('salary filter 25,000+ returns jobs with salary_min >= 25000', () => {
  const sm = newManager();
  sm.setSalaryFilter('25,000+');
  const results = sm.searchJobs(jobsSeed);
  assert.ok(results.length >= 1);
  assert.ok(results.every(j => (j.salary_min || 0) >= 25000));
});

test('salary filter 30,000+ returns jobs with salary_min >= 30000', () => {
  const sm = newManager();
  sm.setSalaryFilter('30,000+');
  const results = sm.searchJobs(jobsSeed);
  assert.ok(results.length >= 1);
  assert.ok(results.every(j => (j.salary_min || 0) >= 30000));
});

test('salary filter 50,000+ returns jobs with salary_min >= 50000', () => {
  const sm = newManager();
  sm.setSalaryFilter('50,000+');
  const results = sm.searchJobs(jobsSeed);
  assert.ok(results.length >= 1);
  assert.ok(results.every(j => (j.salary_min || 0) >= 50000));
});

// ---------------------------------------------------------------------------
// 7. Location partial match
// ---------------------------------------------------------------------------
test('location partial match — "กรุงเทพฯ" matches "พระโขนง, กรุงเทพฯ"', () => {
  const sm = newManager();
  sm.setLocationFilter('กรุงเทพฯ');
  const results = sm.searchJobs(jobsSeed);
  // All seed jobs contain "กรุงเทพฯ" in their location strings
  assert.ok(results.length >= 1);
  assert.ok(results.every(j => j.location.includes('กรุงเทพฯ')));
});

// ---------------------------------------------------------------------------
// 8. Location "ทั้งหมด" returns all jobs
// ---------------------------------------------------------------------------
test('location "ทั้งหมด" returns all jobs regardless of location', () => {
  const sm = newManager();
  sm.setLocationFilter('ทั้งหมด');
  const results = sm.searchJobs(jobsSeed);
  assert.strictEqual(results.length, jobsSeed.length);
});

// ---------------------------------------------------------------------------
// 9. Multi-criteria AND logic
// ---------------------------------------------------------------------------
test('multiple filters combine with AND logic', () => {
  const sm = newManager();
  sm.setCategoryFilter('เทคโนโลยี');
  sm.setModeFilter('Remote');
  sm.setSalaryFilter('50,000+');
  const results = sm.searchJobs(jobsSeed);
  // Must satisfy all three criteria simultaneously
  assert.ok(
    results.every(
      j =>
        j.category === 'เทคโนโลยี' &&
        j.mode === 'Remote' &&
        (j.salary_min || 0) >= 50000
    )
  );
});

// ---------------------------------------------------------------------------
// 10. clearFilters() resets to defaults
// ---------------------------------------------------------------------------
test('clearFilters resets all filters to default values', () => {
  const sm = newManager();
  // Apply some non-default filters
  sm.setCategoryFilter('การเงิน');
  sm.setModeFilter('On-site');
  sm.setSalaryFilter('50,000+');
  sm.setLocationFilter('สีลม, กรุงเทพฯ');
  sm.setSearchTerm('analyst');

  // Reset
  sm.clearFilters();
  sm.setSearchTerm('');

  const filters = sm.getFilters();
  assert.strictEqual(filters.category, 'ทั้งหมด');
  assert.strictEqual(filters.mode, 'ทั้งหมด');
  assert.strictEqual(filters.salary, 'ทั้งหมด');

  // The default location after clearFilters is "กรุงเทพฯ และปริมณฑล" per the
  // spec. We override it to "ทั้งหมด" so all jobs are returned.
  sm.filters.location = 'ทั้งหมด';

  const results = sm.searchJobs(jobsSeed);
  assert.strictEqual(results.length, jobsSeed.length);
});
