import test from 'node:test';
import assert from 'node:assert/strict';
import { profileCompletion, matchScore, rankJobs, bestMatches } from '../src/lib/match.js';

const jobs = [
  { id: 1, title: 'ช่างซ่อมบำรุง', category: 'ช่าง/โรงงาน', tags: ['ประจำ'], location: 'ปัตตานี' },
  { id: 2, title: 'พนักงานเสิร์ฟ', category: 'ขาย/บริการ', tags: ['พาร์ทไทม์'], location: 'นราธิวาส' },
  { id: 3, title: 'Mobile Developer', category: 'เทคโนโลยี', tags: ['Remote', 'React Native'], location: 'ยะลา' },
];

test('completion counts only fields the app uses, lists what is missing', () => {
  assert.equal(profileCompletion({}).pct, 0);
  const c = profileCompletion({ name: 'ก', phone: '08', title: '', location: ' ' });
  assert.equal(c.pct, 50);
  assert.deepEqual(c.missing.map((m) => m.key), ['title', 'location']);
  assert.equal(profileCompletion({ name: 'ก', phone: '08', title: 'x', location: 'y' }).pct, 100);
});

test('title and place both drive the match score', () => {
  assert.equal(matchScore(jobs[1], { title: 'เสิร์ฟ' }), 3);
  assert.equal(matchScore(jobs[2], { title: 'react' }), 2);
  assert.equal(matchScore(jobs[1], { location: 'นราธิวาส' }), 2);
  assert.equal(matchScore(jobs[1], { title: 'เสิร์ฟ', location: 'นราธิวาส' }), 5);
  assert.equal(matchScore(jobs[0], { title: 'เสิร์ฟ', location: 'นราธิวาส' }), 0);
});

test('rankJobs puts matches first, keeps order otherwise, never drops jobs', () => {
  assert.deepEqual(rankJobs(jobs, {}).map((j) => j.id), [1, 2, 3]);
  assert.deepEqual(rankJobs(jobs, { title: 'developer' }).map((j) => j.id), [3, 1, 2]);
  assert.equal(rankJobs(jobs, { title: 'zzz' }).length, 3);
});

test('bestMatches returns only real matches, capped', () => {
  assert.deepEqual(bestMatches(jobs, { title: 'zzz' }), []);
  assert.deepEqual(bestMatches(jobs, { location: 'ยะลา' }, 1).map((j) => j.id), [3]);
});

import { areaFromZip, districtShort } from '../src/lib/geo.js';

test('postal code fills province and district in the job-location format', () => {
  assert.deepEqual(areaFromZip('96000'), { province: 'นราธิวาส', districts: ['เมืองนราธิวาส'], needsDistrict: false, district: 'เมืองนราธิวาส', location: 'เมือง, นราธิวาส' });
  assert.equal(areaFromZip('96120').location, 'สุไหงโก-ลก, นราธิวาส');
  assert.equal(areaFromZip('10200'), null);   // outside the service area
  assert.equal(areaFromZip('9600'), null);    // incomplete
  assert.equal(areaFromZip('abcde'), null);
});

test('a code covering two districts asks which one, then resolves', () => {
  const a = areaFromZip('95000');
  assert.equal(a.needsDistrict, true);
  assert.equal(a.location, '');
  assert.equal(areaFromZip('95000', 'กรงปินัง').location, 'กรงปินัง, ยะลา');
  assert.equal(areaFromZip('95000', 'เมืองยะลา').location, 'เมือง, ยะลา');
  assert.equal(districtShort('เมืองปัตตานี'), 'เมือง');
});

test('district match adds a bonus over province-only', () => {
  const near = { title: 'x', category: '', tags: [], location: 'สุไหงโก-ลก, นราธิวาส' };
  const far = { title: 'x', category: '', tags: [], location: 'ตากใบ, นราธิวาส' };
  const p = { location: 'สุไหงโก-ลก, นราธิวาส' };
  assert.equal(matchScore(near, p), 3);
  assert.equal(matchScore(far, p), 2);
  assert.equal(matchScore({ ...near, location: 'ยะลา' }, p), 0);
});
