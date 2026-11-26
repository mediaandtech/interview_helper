import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CALIB_TARGETS_FULL, VALIDATION_TARGETS,
  fitScreenGazeModel, predictScreenGaze, classifyScreenZone, evaluateScreenValidation,
} from '../js/analysis/gaze-screen-model.js';
import { computeCalibration, computeBasicCalibration, runPreciseCalibration, frameFeature } from '../js/analysis/calibration.js';
import { saveGazeProfile, loadGazeProfile, clearGazeProfile, realignCalibration } from '../js/analysis/gaze-profile.js';
import { analyzeGaze } from '../js/analysis/gaze-logic.js';
import { buildReview } from '../js/analysis/review.js';

// 실제 상단 웹캠 노트북의 물리적 기하학 모델:
// lens(0.5, -0.05)는 화면 상단 up(0.5, 0.10)보다 위에 위치함 (기존 버그 재현 조건!)
function syntheticFaceForPos(pos, { yaw = 0, pitch = 0, irisOffset = { x: 0, y: 0 }, noise = 0, closedLeft = false, size = 0.16 } = {}) {
  // 화면 좌표(0~1) → 눈동자 홍채 위치 (고개 회전 시 VOR 보상 반영: 고개가 +yaw 돌면 같은 곳을 볼 때 눈동자는 반대로 이동)
  const effectiveX = pos.x - yaw / 40;
  const effectiveY = pos.y + pitch / 28;
  const ix = (effectiveX - 0.5) * 0.24 + irisOffset.x + noise;
  const iy = (effectiveY - 0.5) * 0.16 + irisOffset.y + noise;
  const blend = {
    left: Math.max(0, -(effectiveX - 0.5) * 1.1),
    right: Math.max(0, (effectiveX - 0.5) * 1.1),
    up: Math.max(0, -(effectiveY - 0.5) * 1.0),
    down: Math.max(0, (effectiveY - 0.5) * 1.2),
    blink: 0,
  };
  const mkEye = (closed) => ({
    state: closed ? 'closed' : 'ok',
    aperture: closed ? 0.03 : 0.3,
    width: 0.06,
    iris: closed ? null : { x: ix, y: iy },
    blend: closed ? { ...blend, blink: 0.95 } : blend,
  });
  return {
    yaw, pitch, size,
    eye: blend,
    eyes: { L: mkEye(closedLeft), R: mkEye(false) },
  };
}

function collectFullLaptopCalibration(opts = {}) {
  const byTarget = {};
  for (const t of CALIB_TARGETS_FULL) {
    byTarget[t.id] = Array.from({ length: 18 }, (_, i) => {
      const n = ((i % 5) - 2) * 0.0012;
      return frameFeature({ fresh: true, quality: { reason: null }, face: syntheticFaceForPos(t.pos, { ...opts, noise: n }) });
    });
  }
  return computeCalibration(byTarget);
}

test('real top-mounted laptop geometry: lens above screen top (up) succeeds without false weak failure', () => {
  const calib = collectFullLaptopCalibration();
  assert.equal(calib.quality, 'ok', `unexpected weak: ${JSON.stringify(calib.weak)}`);
  assert.ok(calib.screenModel?.usable, '2D screen model should be usable');
  assert.equal(calib.screenModel.targetCount, 10);
  assert.ok(calib.screenModel.trainError < 0.06, `trainError too high: ${calib.screenModel.trainError}`);
});

test('personalized 2D model maps eye movement distance to lens, center, corners, and off-screen zones', () => {
  const calib = collectFullLaptopCalibration();
  const cases = [
    [{ x: 0.5, y: -0.05 }, 'lens'],
    [{ x: 0.5, y: 0.5 }, 'center'],
    [{ x: 0.12, y: 0.15 }, 'top-left'],
    [{ x: 0.88, y: 0.15 }, 'top-right'],
    [{ x: 0.12, y: 0.85 }, 'bottom-left'],
    [{ x: 0.88, y: 0.85 }, 'bottom-right'],
    [{ x: -0.25, y: 0.5 }, 'off-left'],
    [{ x: 0.5, y: 1.3 }, 'off-down'],
  ];
  for (const [pos, expectedZone] of cases) {
    const face = syntheticFaceForPos(pos);
    const pred = predictScreenGaze(face, calib);
    assert.ok(pred, `missing prediction for ${expectedZone}`);
    assert.equal(pred.zone, expectedZone, `pos=${JSON.stringify(pos)} got ${pred.zone} (${pred.x.toFixed(2)}, ${pred.y.toFixed(2)})`);
    assert.ok(Math.hypot(pred.x - pos.x, pred.y - pos.y) < 0.12, `coord error too large for ${expectedZone}`);
  }
  // 눈동자 이동 거리: 렌즈 기준에서 멀수록 irisDist 증가
  const dLens = predictScreenGaze(syntheticFaceForPos({ x: 0.5, y: -0.05 }), calib).irisDist;
  const dCorner = predictScreenGaze(syntheticFaceForPos({ x: 0.92, y: 0.9 }), calib).irisDist;
  assert.ok(dCorner > dLens + 0.12, `expected corner irisDist (${dCorner}) >> lens (${dLens})`);
});

test('head-pose compensation keeps predicted screen gaze steady under moderate head rotation', () => {
  const calib = collectFullLaptopCalibration();
  // 고개를 오른쪽 +10° 돌리되 눈은 화면 정중앙(0.5, 0.5)을 계속 응시
  const faceHeadTurnedLookingCenter = syntheticFaceForPos({ x: 0.5, y: 0.5 }, { yaw: 10 });
  const predCenter = predictScreenGaze(faceHeadTurnedLookingCenter, calib);
  assert.equal(predCenter.zone, 'center', `expected center under head turn, got ${predCenter.zone} (x=${predCenter.x.toFixed(2)})`);
  assert.ok(Math.abs(predCenter.x - 0.5) < 0.08);
  assert.equal(predCenter.headCompensated, true);

  // 고개를 오른쪽 +10° 돌리고 눈도 그 방향(우측 화면 0.85, 0.5)을 봄
  const faceLookingRight = syntheticFaceForPos({ x: 0.85, y: 0.5 }, { yaw: 10 });
  const predRight = predictScreenGaze(faceLookingRight, calib);
  assert.equal(predRight.zone, 'mid-right');
});

test('monocular fallback predicts screen zone when one eye is occluded', () => {
  const calib = collectFullLaptopCalibration();
  const pred = predictScreenGaze(syntheticFaceForPos({ x: 0.12, y: 0.85 }, { closedLeft: true }), calib);
  assert.ok(pred);
  assert.equal(pred.source, 'R');
  assert.equal(pred.zone, 'bottom-left');
});

test('runPreciseCalibration with 10 targets + 3 hold-out validation targets computes low error', async () => {
  let now = 0;
  let current = null;
  const targetMap = Object.fromEntries([...CALIB_TARGETS_FULL, ...VALIDATION_TARGETS].map((t) => [t.id, t]));
  const res = await runPreciseCalibration({
    targets: CALIB_TARGETS_FULL,
    validationTargets: VALIDATION_TARGETS,
    nextFrame: async () => (now += 1000 / 30),
    readFrame: () => {
      const t = targetMap[current];
      return { fresh: true, quality: { reason: null }, face: syntheticFaceForPos(t.pos, { noise: ((now % 7) - 3) * 0.0005 }) };
    },
    onUpdate: (u) => { if (u.state === 'start') current = u.target.id; },
  });
  assert.equal(res.cancelled, false);
  assert.equal(res.calib.quality, 'ok');
  assert.ok(res.calib.validation, 'validation summary missing');
  assert.equal(res.calib.validation.perTarget.length, 3);
  assert.ok(res.calib.validation.meanError < 0.08, `validation meanError too high: ${res.calib.validation.meanError}`);
  assert.ok(res.calib.validation.zoneMatchPct >= 95, `validation zoneMatchPct too low: ${res.calib.validation.zoneMatchPct}`);
  assert.equal(res.calib.validation.level, 'high');
});

test('constant/collapsed iris samples produce unusable screenModel', () => {
  const byTarget = {};
  for (const t of CALIB_TARGETS_FULL) {
    byTarget[t.id] = Array.from({ length: 18 }, () =>
      frameFeature({ fresh: true, quality: { reason: null }, face: syntheticFaceForPos({ x: 0.5, y: -0.05 }) }));
  }
  const calib = computeCalibration(byTarget);
  assert.ok(!calib.screenModel?.usable);
});

test('analyzeGaze and buildReview aggregate screen zone distribution and iris distance', () => {
  const calib = collectFullLaptopCalibration();
  const frames = [];
  for (let i = 0; i < 30; i++) {
    const pos = i < 15 ? { x: 0.5, y: -0.05 } : { x: 0.5, y: 0.88 };
    const g = analyzeGaze(syntheticFaceForPos(pos), calib);
    frames.push({ t: i * 0.1, frontal: g.frontal, dir: g.dir, gazeReason: g.reason, head: g.head, eye: g.eye, screen: g.screen, irisDist: g.irisDist });
  }
  const review = buildReview([{ t: 0, gazeFrames: frames, speaking: false }], { rateMin: 260, rateMax: 320 }, 3);
  assert.ok(review.gazeZones.length >= 2);
  const zones = Object.fromEntries(review.gazeZones.map((z) => [z.zone, z]));
  assert.ok(zones.lens && zones['bottom-center'], `got zones: ${JSON.stringify(review.gazeZones)}`);
  assert.ok(review.avgIrisDist > 0);
});

test('local gaze profile save/load/clear and fast posture offset realignment', () => {
  const mem = new Map();
  const storage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, v),
    removeItem: (k) => mem.delete(k),
  };
  const savedCalib = collectFullLaptopCalibration();
  assert.equal(saveGazeProfile(savedCalib, storage), true);
  const loaded = loadGazeProfile(storage);
  assert.equal(loaded.calib.kind, 'precise');
  assert.ok(loaded.calib.screenModel.usable);

  // 다음날 자세가 살짝 바뀜 (고개 +6°, 홍채 기준 +0.05 이동) → 자동 재정렬 성공
  const shift = { yaw: 6, pitch: -4, irisOffset: { x: 0.05, y: -0.03 } };
  const basicFeatures = Array.from({ length: 18 }, () =>
    frameFeature({ fresh: true, quality: { reason: null }, face: syntheticFaceForPos({ x: 0.5, y: -0.05 }, shift) }));
  const currentBasic = computeBasicCalibration(basicFeatures);
  const aligned = realignCalibration(loaded.calib, currentBasic);
  assert.ok(aligned && aligned.realigned);
  // 재정렬된 모델로 새 자세에서 화면 우하단을 정확히 인식
  const pred = predictScreenGaze(syntheticFaceForPos({ x: 0.88, y: 0.88 }, shift), aligned);
  assert.equal(pred.zone, 'bottom-right');

  // 지나치게 다른 자세(고개 +25°) → 재정렬 거부 (재보정 유도)
  assert.equal(realignCalibration(loaded.calib, { ...currentBasic, yaw0: 25 }), null);

  clearGazeProfile(storage);
  assert.equal(loadGazeProfile(storage), null);
});

test('classifyScreenZone distinguishes off-screen directions clearly', () => {
  assert.equal(classifyScreenZone(-0.2, 0.5).zone, 'off-left');
  assert.equal(classifyScreenZone(1.2, 0.5).zone, 'off-right');
  assert.equal(classifyScreenZone(0.5, 1.2).zone, 'off-down');
  assert.equal(classifyScreenZone(0.5, -0.35).zone, 'off-up');
});
