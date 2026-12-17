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
