import test from 'node:test';
import assert from 'node:assert/strict';
import { toRecord, fromRecord, loadSessions, saveSession } from '../js/util/session-db.js';

const blob = { size: 10, type: 'video/webm' };
const session = () => ({
  id: 's1', date: '2026. 12. 14.', savedAt: 5, demo: false, testMode: true,
  settings: { question: '지원 동기', script: '원고 전문', durationSec: 60 },
  samples: [{ t: 0 }], review: { durationSec: 3 }, reflection: '메모', nextFocus: '속도 조절 확인', markers: [{ t: 1, text: '표시' }],
  media: { blob, message: '' }, url: 'blob:x',
});

test('toRecord keeps measurements, notes and the recording but drops the script and the page-only url', () => {
  const r = toRecord(session());
  assert.equal(r.settings.script, undefined);
  assert.equal(r.settings.question, '지원 동기');
  assert.equal(r.url, undefined);
  assert.equal(r.media.blob, blob);
  assert.deepEqual(r.markers, [{ t: 1, text: '표시' }]);
  assert.equal(r.reflection, '메모');
  assert.equal(r.nextFocus, '속도 조절 확인');
  assert.equal(r.savedAt, 5);
  assert.equal(r.testMode, true);
});

test('toRecord without media explains why the recording is missing', () => {
  const r = toRecord(session(), { withoutMedia: true });
  assert.equal(r.media.blob, null);
  assert.match(r.media.message, /저장 공간/);
});

test('fromRecord rebuilds a playable session', () => {
  const s = fromRecord(toRecord(session()), () => 'blob:new');
  assert.equal(s.url, 'blob:new');
  assert.equal(s.demo, false);
  assert.equal(s.nextFocus, '속도 조절 확인');
  const legacy = fromRecord({ id: 'old', date: 'd', settings: {}, samples: [], review: {} }, () => 'never');
  assert.equal(legacy.nextFocus, '');
  const noMedia = fromRecord(toRecord({ ...session(), media: { blob: null, message: '녹화하지 않은 기록입니다.' } }), () => 'never');
  assert.equal(noMedia.url, null);
  assert.equal(noMedia.media.message, '녹화하지 않은 기록입니다.');
});

test('without IndexedDB the store quietly does nothing', async () => {
  assert.deepEqual(await loadSessions(), []);
  assert.equal(await saveSession(session()), 'unavailable');
});
