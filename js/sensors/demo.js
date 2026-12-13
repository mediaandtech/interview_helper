// 데모 모드: 실제 센서와 같은 모양의 가상 데이터를 만듭니다.
// 카메라·마이크 없이도 정면/이탈, 작음/큼, 느림/빠름, 단조, 쉬는 중을 모두 보여 줄 수 있습니다.
import { isSpeaking } from '../analysis/audio-math.js';
import { CALIB } from '../config.js';

/** 시나리오(반복). sec 동안 해당 상태를 보여 줍니다. */
export const DEMO_SCENES = [
  { name: 'normal',    sec: 8, label: '정상 답변' },
  { name: 'lookDown',  sec: 6, label: '원고 보기(고개 숙임)', pitch: -22 },
  { name: 'quiet',     sec: 7, label: '목소리 작아짐', level: -11 },
  { name: 'fast',      sec: 12, label: '말이 빨라짐', rate: 6.8 },
  { name: 'eyesRight', sec: 5, label: '눈만 옆으로', eye: { right: 0.85 } },
  { name: 'monotone',  sec: 7, label: '억양 단조', pitchVar: 0.25 },
  { name: 'pause',     sec: 4, label: '잠시 쉼', silent: true },
  { name: 'headLeft',  sec: 5, label: '고개 돌림', yaw: -24 },
  { name: 'loud',      sec: 6, label: '목소리 커짐', level: 11 },
  { name: 'slow',      sec: 12, label: '말이 느려짐', rate: 3.6 },
];
const TOTAL = DEMO_SCENES.reduce((a, s) => a + s.sec, 0);
const BASE = { rate: 5, level: 0, pitchVar: 2.5, yaw: 0, pitch: 0, eye: {}, silent: false };

/** 데모용 보정값 */
export const DEMO_CALIB = { baseDb: -25, baseHz: 180, yaw0: 0, pitch0: 0, eye0: { down: 0, up: 0, left: 0, right: 0 } };

/** 시각(초) → 장면 */
export function demoScene(tSec) {
  let t = ((tSec % TOTAL) + TOTAL) % TOTAL;
  for (const s of DEMO_SCENES) {
    if (t < s.sec) return { ...BASE, ...s, at: t };
    t -= s.sec;
  }
  return { ...BASE, ...DEMO_SCENES[0], at: 0 };
}

function clockSec(clock, originMs) { return (clock() - originMs) / 1000; }

/**
 * 마이크 대신 쓰는 가상 오디오. startAudio()와 같은 모양 + reset(originMs)
 * @param {() => number} clock  ms 단위 현재 시각
 */
export function createDemoAudio(clock = () => performance.now(), originMs = 0) {
  let origin = originMs;
  return {
    demo: true,
    stream: null,
    reset(ms) { origin = ms; },
    read(baseDb) {
      const t = clockSec(clock, origin);
      const sc = demoScene(t);
      const base = baseDb ?? DEMO_CALIB.baseDb;
      if (sc.silent || t < 0) return { db: -70, speaking: false, hz: null };
      // 음절마다 한 번 솟는 음량 포락선(평균은 base + level)
      const env = 7 * Math.abs(Math.sin(Math.PI * sc.rate * t)) - 4.5;
      const db = base + sc.level + env;
      const speaking = isSpeaking(db, base);
      const st = sc.pitchVar * Math.sin(1.3 * t) + sc.pitchVar * 0.4 * Math.sin(3.1 * t);
      return { db, speaking, hz: speaking ? DEMO_CALIB.baseHz * 2 ** (st / 12) : null };
    },
    stop() {},
  };
}

// ---- 가상 얼굴 점 ----
function faceShape() {
  const pts = [];
  const ring = (cx, cy, rx, ry, n, z) => {
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a), z]); }
  };
  ring(0, 0, 1, 1.25, 40, 0);          // 얼굴 윤곽
  ring(-0.38, 0.3, 0.2, 0.09, 14, 0.25); // 눈(화면 왼쪽)
  ring(0.38, 0.3, 0.2, 0.09, 14, 0.25);  // 눈(화면 오른쪽)
  ring(0, -0.55, 0.32, 0.1, 16, 0.25);   // 입
  for (let i = 0; i < 6; i++) pts.push([0, 0.25 - i * 0.12, 0.3 + i * 0.05]); // 콧등
  return pts;
}
const SHAPE = faceShape();
const NOSE_TIP = [0, -0.3, 0.6];
const IRIS = { 468: [-0.38, 0.3, 0.28], 473: [0.38, 0.3, 0.28] };

function project([u, v, z], yaw, pitch) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const x1 = u * cy + z * sy;
  const z1 = -u * sy + z * cy;
  const y1 = v * cp + z1 * sp;
  // 화면에서 좌우 반전되어 그려지므로 이미지 좌표는 반대로
  return { x: 0.5 - x1 * 0.13, y: 0.48 - y1 * 0.16 };
}

/**
 * 화면(좌우 반전된 미리보기) 기준 방향. 가상 얼굴은 점 대신 방향 표시판으로 그리므로(webcam-sketch)
 * landmarks 배열에 붙여 함께 넘깁니다. x·y는 오른쪽·아래가 +.
 *   head: 고개가 향한 쪽(sin 각도), eye: 눈동자가 움직인 쪽(-1~1)
 */
function demoPose(yaw, pitch, eye) {
  const r = Math.PI / 180;
  return {
    head: { x: Math.sin(yaw * r), y: -Math.sin(pitch * r) },
    eye: { x: (eye.right || 0) - (eye.left || 0), y: (eye.down || 0) - (eye.up || 0) },
  };
}

/**
 * 카메라 대신 쓰는 가상 얼굴. initGaze()와 같은 모양 + reset(originMs)
 */
export function createDemoGaze(clock = () => performance.now(), originMs = 0) {
  let origin = originMs;
  return {
    demo: true,
    video: null,
    reset(ms) { origin = ms; },
    detect() {
      const t = clockSec(clock, origin);
      const sc = demoScene(Math.max(0, t));
      const yaw = sc.yaw + 4 * Math.sin(0.6 * t);
      const pitch = sc.pitch + 3 * Math.sin(0.9 * t);
      const eye = { down: 0.05, up: 0, left: 0, right: 0, ...sc.eye };
      const yr = (yaw * Math.PI) / 180, pr = (pitch * Math.PI) / 180;
      const lm = new Array(478);
      for (let i = 0; i < 478; i++) lm[i] = project(SHAPE[i % SHAPE.length], yr, pr);
      lm[1] = project(NOSE_TIP, yr, pr);
      const shift = [(eye.right - eye.left) * 0.09, (eye.up - eye.down) * 0.05, 0];
      for (const [i, p] of Object.entries(IRIS)) lm[i] = project([p[0] + shift[0], p[1] + shift[1], p[2]], yr, pr);
      lm.pose = demoPose(yaw, pitch, eye);
      return { t: clock(), fresh: true, ageMs: 0, face: { yaw, pitch, eye }, landmarks: lm, quality: { reason: null, eyes: { L: 'ok', R: 'ok' } } };
    },
    setBase() {},
    stop() {},
  };
}

/**
 * 테스트 모드용 가상 오디오.
 * - 보정(calibration): 초반 CALIB.faceSec 초(정면·소음 측정 구간)는 조용한 실내 소음(-55 dB),
 *   이후(문장 읽기 구간)는 또렷한 목소리(-25 dB, 180 Hz)를 출력해 calibrateVoice 를 통과합니다.
 * - 연습 시작(reset 호출 후): DEMO_SCENES 시나리오를 재생합니다.
 */
export function createTestAudio(clock = () => performance.now()) {
  let practiceOrigin = null;
  let calibOrigin = clock();
  const demoAudio = createDemoAudio(clock, 0);
  return {
    demo: true,
    testMode: true,
    stream: null,
    beginCalibration(ms = clock()) {
      practiceOrigin = null;
      calibOrigin = ms;
    },
    reset(ms) {
      practiceOrigin = ms;
      demoAudio.reset(ms);
    },
    read(baseDb) {
      if (practiceOrigin != null) return demoAudio.read(baseDb);
      const elapsedSec = (clock() - calibOrigin) / 1000;
      if (elapsedSec < CALIB.faceSec + 0.05) {
        return { db: -55 + Math.sin(elapsedSec * 7), speaking: false, hz: null };
      }
      const base = baseDb ?? DEMO_CALIB.baseDb;
      const db = base + 1.5 * Math.sin(2 * Math.PI * 3.5 * elapsedSec);
      return { db, speaking: true, hz: DEMO_CALIB.baseHz * (1 + 0.03 * Math.sin(2 * elapsedSec)) };
    },
    stop() {},
  };
}

const TEST_CALIB_TARGETS = {
  lens: [0.5, -0.05], center: [0.5, 0.5],
  'top-left': [0.08, 0.1], up: [0.5, 0.1], 'top-right': [0.92, 0.1],
  left: [0.06, 0.5], right: [0.94, 0.5],
  'bottom-left': [0.08, 0.9], down: [0.5, 0.9], 'bottom-right': [0.92, 0.9],
  'val-tl': [0.26, 0.28], 'val-tr': [0.74, 0.28], 'val-bc': [0.5, 0.76],
};

/**
 * 테스트 모드용 가상 카메라·시선 센서.
 * - 준비 2단계: 정면 렌즈 응시(기본 보정 통과)
 * - 10지점 정밀 보정(.precise-dialog): 현재 목표 지점을 안정적으로 응시
 * - 준비 3단계 검증: 마우스 커서 위치에 따라 실시간 시선 이동
 * - 모니터링(reset 호출 후): DEMO_SCENES 시나리오 + 완전한 눈/홍채 데이터 제공
 */
export function createTestGaze(clock = () => performance.now()) {
  let practiceOrigin = null;
  let lastFrameIndex = -1;
  let pointer = null;
  const onPointerMove = (e) => {
    const w = Math.max(1, window.innerWidth || 1);
    const h = Math.max(1, window.innerHeight || 1);
    pointer = [Math.max(0, Math.min(1, e.clientX / w)), Math.max(-0.08, Math.min(1, e.clientY / h))];
  };
  if (typeof window !== 'undefined') window.addEventListener('pointermove', onPointerMove, { passive: true });

  function buildFrame(now, yaw, pitch, targetPos, extraEye = null) {
    const ix = (targetPos[0] - 0.5) * 0.24;
    const iy = (targetPos[1] - 0.5) * 0.16;
    const blend = extraEye
      ? { down: 0, up: 0, left: 0, right: 0, blink: 0, ...extraEye }
      : {
          left: Math.max(0, -(targetPos[0] - 0.5) * 1.2),
          right: Math.max(0, (targetPos[0] - 0.5) * 1.2),
          up: Math.max(0, -(targetPos[1] - 0.5) * 1.1),
          down: Math.max(0, (targetPos[1] - 0.5) * 1.3),
          blink: 0,
        };
    const eyeObj = () => ({ state: 'ok', aperture: 0.3, width: 0.06, iris: { x: ix, y: iy }, blend });
    const yr = (yaw * Math.PI) / 180, pr = (pitch * Math.PI) / 180;
    const lm = new Array(478);
    for (let i = 0; i < 478; i++) lm[i] = project(SHAPE[i % SHAPE.length], yr, pr);
    lm[1] = project(NOSE_TIP, yr, pr);
    const shift = [(blend.right - blend.left) * 0.09, (blend.up - blend.down) * 0.05, 0];
    for (const [i, p] of Object.entries(IRIS)) lm[i] = project([p[0] + shift[0], p[1] + shift[1], p[2]], yr, pr);
    lm.pose = demoPose(yaw, pitch, blend);
    const frameIndex = Math.floor(now / 33);
    const fresh = frameIndex !== lastFrameIndex;
    lastFrameIndex = frameIndex;
    return {
      t: now,
      fresh,
      ageMs: 0,
      face: { yaw, pitch, size: 0.16, eye: blend, eyes: { L: eyeObj(), R: eyeObj() } },
      landmarks: lm,
      quality: { reason: null, eyes: { L: 'ok', R: 'ok' } },
    };
  }

  return {
    demo: true,
    testMode: true,
    video: null,
    reset(ms) { practiceOrigin = ms; },
    setBase() {},
    detect(now = clock()) {
      const dialogTarget = typeof document !== 'undefined' ? document.querySelector('.precise-dialog')?.dataset.target : null;
      if (dialogTarget && TEST_CALIB_TARGETS[dialogTarget]) {
        return buildFrame(now, 0, 0, TEST_CALIB_TARGETS[dialogTarget]);
      }
      if (practiceOrigin != null) {
        const t = Math.max(0, (now - practiceOrigin) / 1000);
        const sc = demoScene(t);
        const yaw = sc.yaw + 3 * Math.sin(0.6 * t);
        const pitch = sc.pitch + 2 * Math.sin(0.9 * t);
        const target = sc.eye?.right ? [0.85, 0.5] : sc.pitch < -10 ? [0.5, 0.85] : sc.yaw < -10 ? [0.15, 0.5] : [0.5, -0.02];
        return buildFrame(now, yaw, pitch, target, { down: 0.05, ...sc.eye });
      }
      const inStep3 = typeof document !== 'undefined' && document.querySelector('.setup')?.dataset.wizardStep === '3';
      if (inStep3 && pointer) return buildFrame(now, 0, 0, pointer);
      return buildFrame(now, 0, 0, TEST_CALIB_TARGETS.lens);
    },
    stop() {
      if (typeof window !== 'undefined') window.removeEventListener('pointermove', onPointerMove);
    },
  };
}
