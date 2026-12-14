import test from 'node:test';
import assert from 'node:assert/strict';
import { planRetention } from '../js/util/retention.js';
import { STORAGE } from '../js/config.js';

const make = (n, withMedia = () => true) => Array.from({ length: n }, (_, i) => ({ id: `s${i + 1}`, media: { blob: withMedia(i) ? {} : null } }));
const ids = (list) => list.map((s) => s.id);

test('default limits keep many records but only a few recordings', () => {
  assert.equal(STORAGE.maxSessions, 200);
  assert.equal(STORAGE.maxRecordings, 20);
});

test('under both limits nothing is removed', () => {
  const r = planRetention(make(5), { maxSessions: 20, maxRecordings: 5 });
  assert.deepEqual(ids(r.keep), ['s1', 's2', 's3', 's4', 's5']);
  assert.deepEqual(r.drop, []);
  assert.deepEqual(r.strip, []);
});

test('a sixth recording strips only the oldest recording and keeps its record', () => {
  const r = planRetention(make(6), { maxSessions: 20, maxRecordings: 5 });
  assert.equal(r.keep.length, 6);
  assert.deepEqual(ids(r.strip), ['s1']);
  assert.deepEqual(r.drop, []);
});

test('records without a recording do not count toward the recording limit', () => {
  const r = planRetention(make(8, (i) => i % 2 === 1), { maxSessions: 20, maxRecordings: 5 });
  assert.deepEqual(r.strip, []); // 녹화 있는 기록은 4개뿐
});

test('over the record limit the oldest records are dropped, then recordings are counted among the rest', () => {
  const r = planRetention(make(22), { maxSessions: 20, maxRecordings: 5 });
  assert.deepEqual(ids(r.drop), ['s1', 's2']);
  assert.equal(r.keep.length, 20);
  assert.equal(r.keep[0].id, 's3');
  assert.deepEqual(ids(r.strip), Array.from({ length: 15 }, (_, i) => `s${i + 3}`));
});
