import test from 'node:test';
import assert from 'node:assert/strict';
import { poseOf } from '../js/ui/webcam-sketch.js';
import { createTestGaze } from '../js/sensors/demo.js';

const near = (a, b) => Math.abs(a - b) < 1e-9;

test('virtual faces use the pose attached to their landmarks', () => {
  const gaze = createTestGaze(() => 0);
  const d = gaze.detect(0);
  gaze.stop();
  assert.equal(poseOf({ landmarks: d.landmarks }), d.landmarks.pose);
});

test('real camera frames use the judged head angle and eye direction', () => {
  const landmarks = [{ x: 0.5, y: 0.5 }];
  const right = poseOf({ landmarks, head: { yaw: 30, pitch: 0 }, eye: { dir: 'front' } });
  assert.ok(near(right.head.x, 0.5)); // sin 30°
  assert.ok(near(right.head.y, 0));
  assert.deepEqual(right.eye, { x: 0, y: 0 });

  const down = poseOf({ landmarks, head: { yaw: 0, pitch: -30 }, eye: { dir: 'left' } });
  assert.ok(near(down.head.y, 0.5)); // 고개 숙임 → 아래(+)
  assert.ok(down.eye.x < 0 && down.eye.y === 0); // 눈 왼쪽 → 왼쪽(-)
});

test('without a face or a head angle nothing is drawn', () => {
  assert.equal(poseOf({ landmarks: null, head: { yaw: 0, pitch: 0 } }), null);
  assert.equal(poseOf({ landmarks: [{}], head: { ok: false, dir: 'left' } }), null);
});

test('continuous eye vector moves the gaze circle before the direction threshold', () => {
  const landmarks = [{ x: 0.5, y: 0.5 }];
  const slightUp = poseOf({ landmarks, head: { yaw: 0, pitch: 0 }, eye: { dir: 'front', vec: { x: 0, y: -0.5 } } });
  assert.ok(slightUp.eye.y < 0 && slightUp.eye.x === 0); // 임계값 전에도 위쪽으로
  const far = poseOf({ landmarks, head: { yaw: 0, pitch: 0 }, eye: { dir: 'right', vec: { x: 9, y: 0 } } });
  assert.ok(near(far.eye.x, 1.3 * 0.7)); // 너무 멀리는 가지 않음
});
