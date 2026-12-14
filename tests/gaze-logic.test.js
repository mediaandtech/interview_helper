import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headAnglesFromMatrix, analyzeGaze, gazeGrid } from '../js/analysis/gaze-logic.js';

const I = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
const ry = (a) => { const c = Math.cos(a), s = Math.sin(a); return [c,0,-s,0, 0,1,0,0, s,0,c,0, 0,0,0,1]; };
const rx = (a) => { const c = Math.cos(a), s = Math.sin(a); return [1,0,0,0, 0,c,s,0, 0,-s,c,0, 0,0,0,1]; };
const rad = (d) => d * Math.PI / 180;
const eye0 = { down: 0.1, up: 0, left: 0, right: 0 };
const calib = { yaw0: 0, pitch0: 0, eye0 };

test('head angles', () => {
  assert.deepEqual(headAnglesFromMatrix(I), { yaw: 0, pitch: 0 });
  assert.ok(Math.abs(headAnglesFromMatrix(ry(rad(20)), { yaw: false, pitch: false }).yaw - 20) < 0.01);
  assert.ok(Math.abs(headAnglesFromMatrix(rx(rad(10)), { yaw: false, pitch: false }).pitch - 10) < 0.01);
});

test('analyzeGaze separates head and eyes', () => {
  const head = analyzeGaze({ yaw: 20, pitch: 0, eye: eye0 }, calib);
  assert.equal(head.frontal, false); assert.equal(head.head.ok, false); assert.equal(head.head.dir, 'right'); assert.equal(head.dir, 'right');
  const eyes = analyzeGaze({ yaw: 0, pitch: 0, eye: { ...eye0, down: 0.8 } }, calib);
  assert.equal(eyes.head.ok, true); assert.equal(eyes.eye.ok, false); assert.equal(eyes.eye.dir, 'down'); assert.equal(eyes.dir, 'down');
  const none = analyzeGaze(null, calib);
  assert.deepEqual([none.frontal, none.reason, none.dir, none.head.ok, none.eye.ok], [null, 'no-face', 'none', false, false]);
});

test('gazeGrid maps to a 3x3 cell', () => {
  assert.deepEqual(gazeGrid({ yaw: 0, pitch: 0, eye: eye0 }, calib), { col: 0, row: 0 });
  assert.deepEqual(gazeGrid({ yaw: -20, pitch: -15, eye: eye0 }, calib), { col: -1, row: 1 });
  assert.deepEqual(gazeGrid({ yaw: 0, pitch: 0, eye: { ...eye0, up: 0.9 } }, calib), { col: 0, row: -1 });
  assert.equal(gazeGrid(null, calib), null);
});

test('analyzeGaze reports a continuous eye vector (threshold = 1, screen right/down positive)', () => {
  const g = analyzeGaze({ yaw: 0, pitch: 0, eye: { ...eye0, down: 0.35, right: 0.5 } }, calib);
  assert.ok(Math.abs(g.eye.vec.x - 1) < 1e-9 && Math.abs(g.eye.vec.y - 0.5) < 1e-9, JSON.stringify(g.eye.vec));
});

test('looking up uses its own lower threshold (MediaPipe eyeLookUp stays small)', () => {
  assert.equal(analyzeGaze({ yaw: 0, pitch: 0, eye: { ...eye0, up: 0.15 } }, calib).eye.dir, 'up');
  assert.equal(analyzeGaze({ yaw: 0, pitch: 0, eye: { ...eye0, up: 0.07 } }, calib).eye.dir, 'front');
  assert.equal(analyzeGaze({ yaw: 0, pitch: 0, eye: { ...eye0, down: 0.25 } }, calib).eye.dir, 'front'); // 아래는 그대로 0.5(기준 0.1 대비 +0.15)
});

test('head angles from the MediaPipe matrix are flipped by default (verified against nose position on video)', () => {
  assert.ok(headAnglesFromMatrix(ry(rad(20))).yaw < -19);
  assert.ok(headAnglesFromMatrix(rx(rad(10))).pitch < -9);
});

test('before front calibration the lowered up threshold is not used (resting eyeLookUp ~0.12 is not "up")', () => {
  assert.equal(analyzeGaze({ yaw: 0, pitch: 0, eye: { down: 0, up: 0.13, left: 0, right: 0 } }, null).eye.dir, 'front');
  assert.equal(analyzeGaze({ yaw: 0, pitch: 0, eye: { down: 0, up: 0.13, left: 0, right: 0 } }, { yaw0: 0, pitch0: 0, eye0: { down: 0, up: 0, left: 0, right: 0 } }).eye.dir, 'up');
});

test('head out of range but eyes turned back to the camera counts as frontal (head + eye)', () => {
  // 턱을 18° 당기고(범위 12°) 눈을 위로: 고개 +1.5, 눈 위 0.18/0.12 = -1.5 → 합 0
  const chinDown = analyzeGaze({ yaw: 0, pitch: -18, eye: { ...eye0, up: 0.18 } }, calib);
  assert.equal(chinDown.frontal, true); assert.equal(chinDown.compensated, true);
  // 고개만 숙이고 눈은 그대로면 정면 아님
  assert.equal(analyzeGaze({ yaw: 0, pitch: -18, eye: eye0 }, calib).frontal, false);
  // 고개를 오른쪽 24°(1.6) + 눈 왼쪽 0.9/0.5(-1.8) → 카메라를 봄
  assert.equal(analyzeGaze({ yaw: 24, pitch: 0, eye: { ...eye0, left: 0.9 } }, calib).frontal, true);
  // 허용 각도의 2배를 넘게 돌리면 눈으로 보정해도 예전처럼 충돌(판정 불가)
  assert.equal(analyzeGaze({ yaw: 40, pitch: 0, eye: { ...eye0, left: 1.4 } }, calib).reason, 'conflict');
});
