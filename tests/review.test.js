import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReview, rangeShare, rangeLevel, nearestSample, observedSegments, intervalCategory, intervalKind, parseImportedReview } from '../js/analysis/review.js';
import { analyzeGaze } from '../js/analysis/gaze-logic.js';
import { escapeHtml } from '../js/util/html.js';
const settings = { rateMin:260, rateMax:320 };

test('no sensor data produces missing observations and no evaluation', () => {
  const r=buildReview([{t:59.9,frontal:null,rate:null,speaking:false}],settings,60);
  assert.equal(r.frontalPct,null); assert.equal(r.avgRate,null); assert.equal(r.pitchSt,null);
  assert.equal(r.durationSec,60);
  for (const key of ['score','headline','tips']) assert.equal(key in r,false);
});
test('silence splits isolated low-volume segments instead of spanning a minute', () => {
  const samples=Array.from({length:600},(_,i)=>({t:i/10,speaking:i<10||i>=590,deltaDb:-9}));
  const r=buildReview(samples,settings,60);
  assert.equal(r.intervals.length,2);
  assert.ok(r.intervals.every(x=>Math.abs(x.dur-1)<1e-8));
});
test('missing sampling time and missing rate break observation intervals', () => {
  assert.equal(observedSegments([{t:0},{t:10}],()=> 'outside').length,2);
  const r=buildReview([{t:0,rate:500},{t:.1,rate:null},{t:10,rate:500}],settings,11);
  assert.equal(r.intervals.length,0);
});
test('face detection loss is excluded from frontal ratio', () => {
  const r=buildReview([{t:0,frontal:true},{t:.1,frontal:false},{t:.2,frontal:null,faceMissing:true}],settings,1);
  assert.equal(r.frontalPct,50); assert.equal(r.faceCoverageSec,.2);
});
test('nearest sample uses timestamp rather than nominal 10Hz index', () => {
  const samples=[{t:1},{t:2},{t:20}];
  assert.equal(nearestSample(samples,19).t,20);
  assert.equal(nearestSample(samples,-1).t,1);
  assert.equal(nearestSample(samples,100).t,20);
  assert.equal(nearestSample([],1),null);
});
test('zero length countdown cancellation remains a valid empty review', () => {
  const r=buildReview([],settings,0);
  assert.equal(r.durationSec,0); assert.deepEqual(r.intervals,[]);
});
test('user-selected head reference range changes classification', () => {
  const face={yaw:20,pitch:0,eye:{}};
  assert.equal(analyzeGaze(face,{}).frontal,false);
  assert.equal(analyzeGaze(face,{gazeLimits:{yawDeg:25,pitchDeg:12}}).frontal,true);
});
test('questions and self-authored notes are escaped before template rendering', () => {
  assert.equal(escapeHtml('<img src="x" onerror=alert(1)>'), '&lt;img src=&quot;x&quot; onerror=alert(1)&gt;');
});
test('volume spread is weighted std of spoken deltaDb', () => {
  const alt=Array.from({length:20},(_,i)=>({t:i/10,speaking:true,deltaDb:i<10?-3:3}));
  assert.ok(Math.abs(buildReview(alt,settings,2).volumeStdDb-3)<1e-6);
  const flat=Array.from({length:10},(_,i)=>({t:i/10,speaking:true,deltaDb:-2}));
  assert.equal(buildReview(flat,settings,1).volumeStdDb,0);
});
test('volume spread is null without speech', () => {
  const r=buildReview([{t:0,speaking:false,deltaDb:-5},{t:.1,speaking:false,deltaDb:4}],settings,.2);
  assert.equal(r.volumeStdDb,null);
});
test('intervalCategory classifies gaze, rate, and volume labels', () => {
  assert.equal(intervalCategory('정면 참고 범위 밖'), 'gaze');
  assert.equal(intervalCategory('얼굴 검출 안 됨'), 'gaze');
  assert.equal(intervalCategory('속도 참고 범위 위'), 'rate');
  assert.equal(intervalCategory('기준 대비 음량 낮음'), 'volume');
});
test('parseImportedReview validates and restores exported review JSON', () => {
  assert.equal(parseImportedReview('not-json').ok, false);
  assert.equal(parseImportedReview('{}').ok, false);
  const exported = JSON.stringify({
    id: 'abc-1',
    date: '2026-11-30',
    settings: { question: '지원 동기', durationSec: 90, rateMin: 250, rateMax: 310 },
    samples: [{ t: 0, frontal: true, rate: 280, speaking: true, deltaDb: 1 }, { t: 0.5, frontal: false, rate: 340, speaking: true, deltaDb: 2 }],
    review: { durationSec: 2 },
    reflection: '다음엔 천천히',
    markers: [{ t: 0.5, text: '여기 확인' }],
  });
  const res = parseImportedReview(exported);
  assert.equal(res.ok, true);
  assert.equal(res.session.settings.question, '지원 동기');
  assert.equal(res.session.reflection, '다음엔 천천히');
  assert.equal(res.session.markers.length, 1);
  assert.equal(res.session.review.durationSec, 2);
  assert.equal(res.session.imported, true);
});

test('parseImportedReview coerces malformed sample, gaze-frame and calib fields instead of crashing later', () => {
  const res = parseImportedReview(JSON.stringify({
    settings: { question: 'q', calib: { kind: 5, validation: {}, screenModel: 'x' } },
    samples: [
      { t: 0, gazeFrames: [null, { t: 'x' }, { t: 0.1, frontal: 'yes', dir: 3, irisDist: 'abc', head: 'left', screen: { zone: 5 } }] },
      { t: 0.2, rate: '300', deltaDb: 'loud', hz: {}, speaking: 'true', frontal: 1 },
    ],
  }));
  assert.equal(res.ok, true);
  const [first, second] = res.session.samples;
  assert.equal(first.gazeFrames.length, 1);
  const frame = first.gazeFrames[0];
  assert.equal(frame.frontal, null);
  assert.equal(frame.dir, null);
  assert.equal(frame.irisDist, null);
  assert.equal(frame.head, null);
  assert.equal(frame.screen, null);
  assert.equal(second.rate, 300);
  assert.equal(second.deltaDb, null);
  assert.equal(second.hz, null);
  assert.equal(second.speaking, false);
  assert.equal(second.frontal, null);
  const calib = res.session.settings.calib;
  assert.equal(calib.validation, undefined);
  assert.equal(calib.screenModel, undefined);
  assert.equal(calib.kind, undefined);
});

test('parseImportedReview returns an error instead of throwing on unexpected data', () => {
  const hostile = { settings: {}, samples: [{ get t() { throw new Error('boom'); } }] };
  const res = parseImportedReview(hostile);
  assert.equal(res.ok, false);
  assert.match(res.error, /불러오지 못했습니다/);
});

test('a well-formed export round-trips through import with the same review summary', () => {
  const frame = (t, frontal, zone) => ({ t, frontal, dir: frontal ? 'front' : 'left', head: { dir: 'front', ok: true }, eye: { dir: frontal ? 'front' : 'left', ok: frontal, source: 'both' },
    screen: zone ? { zone, zoneLabel: zone, x: 0.2, y: 0.3, isLens: false, irisDist: 0.1, cell: { col: -1, row: -1 } } : null, irisDist: 0.12,
    blend: { dir: 'front', frontal: true }, iris: { dir: frontal ? 'front' : 'left', frontal } });
  const samples = Array.from({ length: 30 }, (_, i) => ({
    t: i * 0.1, frontal: i % 3 !== 0, dir: 'front', speaking: i % 4 !== 0, db: -30, deltaDb: (i % 5) - 2, hz: 150 + i, rate: 250 + i * 3,
    gazeFrames: [frame(i * 0.1, i % 3 !== 0, i % 2 ? 'top-left' : 'center'), frame(i * 0.1 + 0.05, true, 'center')],
  }));
  const settings = { question: 'q', durationSec: 60, rateMin: 260, rateMax: 320, calib: { kind: 'precise', validation: { meanError: 0.05, zoneMatchPct: 80 }, screenModel: { usable: true, targetCount: 10 } } };
  const original = buildReview(samples, settings, 3);
  const res = parseImportedReview(JSON.stringify({ id: 'x', settings, samples, review: { durationSec: 3 } }));
  assert.equal(res.ok, true);
  const r = res.session.review;
  for (const k of ['frontalPct', 'avgRate', 'avgDeltaDb', 'volumeStdDb', 'pitchSt', 'avgIrisDist', 'gazeUnknownSec']) assert.deepEqual(r[k], original[k], k);
  assert.deepEqual(r.gazeZones, original.gazeZones);
  assert.deepEqual(r.intervals, original.intervals);
  assert.equal(res.session.settings.calib.validation.zoneMatchPct, 80);
  assert.equal(res.session.settings.calib.screenModel.targetCount, 10);
});

test('each import gets its own session id so re-importing an exported file never collides', () => {
  const json = JSON.stringify({ id: 'session-1', settings: {}, samples: [{ t: 0 }] });
  const a = parseImportedReview(json).session, b = parseImportedReview(json).session;
  assert.notEqual(a.id, 'session-1');
  assert.notEqual(a.id, b.id);
  assert.equal(a.sourceId, 'session-1');
});

test('import keeps demo/test flags from the exported file', () => {
  const res = parseImportedReview(JSON.stringify({ settings: {}, samples: [{ t: 0 }], demo: true, testMode: true }));
  assert.equal(res.session.demo, true);
  assert.equal(res.session.testMode, true);
  const real = parseImportedReview(JSON.stringify({ settings: {}, samples: [{ t: 0 }] }));
  assert.equal(real.session.demo, false);
  assert.equal(real.session.testMode, false);
});

test('rangeShare splits measured time below, inside and above the reference range', () => {
  const sl = [{ rate: 280, weight: 2 }, { rate: 310, weight: 5 }, { rate: 350, weight: 1 }, { rate: 400, weight: 3 }];
  assert.deepEqual(rangeShare(sl, 'rate', 300, 330, 30),
    { totalSec: 11, inSec: 5, slightBelowSec: 2, farBelowSec: 0, slightAboveSec: 1, farAboveSec: 3, belowSec: 2, aboveSec: 4 });
});

test('rangeLevel splits outside the range into slight and far', () => {
  assert.equal(rangeLevel(330, 300, 330, 30), 'in');
  assert.equal(rangeLevel(360, 300, 330, 30), 'slightAbove');
  assert.equal(rangeLevel(361, 300, 330, 30), 'farAbove');
  assert.equal(rangeLevel(269, 300, 330, 30), 'farBelow');
});

test('buildReview computes pitchCoverageSec, pitchRefHz, interval kinds and inRangeIntervals', () => {
  const samples = [
    ...Array.from({ length: 15 }, (_, i) => ({ t: i * 0.1, frontal: true, speaking: true, deltaDb: 0, rate: 290, hz: 180 + i * 2 })),
    ...Array.from({ length: 15 }, (_, i) => ({ t: (15 + i) * 0.1, frontal: null, gazeReason: 'eyes-closed', speaking: false, deltaDb: null, rate: null, hz: null })),
    ...Array.from({ length: 15 }, (_, i) => ({ t: (30 + i) * 0.1, frontal: false, speaking: true, deltaDb: 12, rate: 380, hz: 220 })),
  ];
  const r = buildReview(samples, { rateMin: 260, rateMax: 320, volMin: -4, volMax: 6 }, 4.5);
  assert.ok(r.pitchCoverageSec > 2.5);
  assert.ok(r.pitchRefHz >= 190 && r.pitchRefHz <= 220);
  assert.ok(r.intervals.some((x) => x.kind === 'outOfRange' && x.label === '정면 참고 범위 밖'));
  assert.ok(r.intervals.some((x) => x.kind === 'unmeasured' && x.label === '눈 감김'));
  assert.equal(intervalKind({ label: '눈 감김', kind: 'unmeasured' }), 'unmeasured');
  assert.equal(intervalKind('정면 참고 범위 밖'), 'outOfRange');
  assert.equal(intervalKind('정면 참고 범위 안'), 'inRange');
  assert.ok(r.inRangeIntervals.some((x) => x.label === '정면 참고 범위 안' && x.kind === 'inRange'));
  assert.ok(r.inRangeIntervals.some((x) => x.label === '속도 참고 범위 안' && x.kind === 'inRange'));
  assert.ok(r.inRangeIntervals.some((x) => x.label === '음량 참고 범위 안' && x.kind === 'inRange'));
});

test('parseImportedReview restores nextFocus and defaults cleanly when absent', () => {
  const withFocus = parseImportedReview(JSON.stringify({ settings: {}, samples: [{ t: 0 }], nextFocus: '첫 문장 천천히' }));
  assert.equal(withFocus.ok, true);
  assert.equal(withFocus.session.nextFocus, '첫 문장 천천히');
  const legacy = parseImportedReview(JSON.stringify({ settings: {}, samples: [{ t: 0 }] }));
  assert.equal(legacy.ok, true);
  assert.equal(legacy.session.nextFocus, '');
});
