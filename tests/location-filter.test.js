/**
 * Location-based search tests — Validates: Requirements 8.1, 8.2, 8.3
 *
 * Uses node:test (no external dependencies).
 * Test data is sourced from src/data/jobs.js (the offline fallback seed).
 * Minimal localStorage / sessionStorage globals are provided so that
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
// Helper — create a fresh SearchManager with a clean slate each test.
// ---------------------------------------------------------------------------
function newManager() {
  StorageManager.resetInstance();
  global.localStorage   = makeMockStorage();
  global.sessionStorage = makeMockStorage();
  return new SearchManager();
}

// ---------------------------------------------------------------------------
// Test 1 — Req 8.3: "กรุงเทพฯ" partial match
//
// state.location "กรุงเทพฯ และปริมณฑล" is stripped to "กรุงเทพฯ" before
// filtering (see filteredJobs() in main.js).  SearchManager.matchesLocation()
// performs the same partial contains check, so we pass "กรุงเทพฯ" directly.
// All seed jobs have "กรุงเทพฯ" in their location strings.
// ---------------------------------------------------------------------------
test('กรุงเทพฯ partial match returns jobs whose location contains กรุงเทพฯ', () => {
  const sm = newManager();
  sm.setLocationFilter('กรุงเทพฯ');

  const results = sm.searchJobs(jobsSeed);

  assert.ok(results.length >= 1, 'should return at least one job');
  assert.ok(
    results.every(j => j.location.includes('กรุงเทพฯ')),
    'every returned job must contain "กรุงเทพฯ" in its location'
  );
});

// ---------------------------------------------------------------------------
// Test 2 — Req 8.3: "ทั้งหมด" bypasses location filter (returns all jobs)
// ---------------------------------------------------------------------------
test('ทั้งหมด location returns all jobs regardless of their location', () => {
  const sm = newManager();
  sm.setLocationFilter('ทั้งหมด');

  const results = sm.searchJobs(jobsSeed);

  assert.strictEqual(
    results.length,
    jobsSeed.length,
    '"ทั้งหมด" should return every job in the seed'
  );
});

// ---------------------------------------------------------------------------
// Test 3 — Req 8.3: Unknown location returns 0 results
//
// "ลำปาง" does not appear in any seed job location, so the result must be
// an empty array.
// ---------------------------------------------------------------------------
test('unknown location ลำปาง returns 0 results', () => {
  const sm = newManager();
  sm.setLocationFilter('ลำปาง');

  const results = sm.searchJobs(jobsSeed);

  assert.strictEqual(
    results.length,
    0,
    'no seed job should match location "ลำปาง"'
  );
});
