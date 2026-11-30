// ④ 시선 인식 점검 컨트롤러: 보정에 사용하지 않은 별도 표본으로 두 계산 방식을 직접 비교합니다.
// 카메라·루프·표본은 이 컨트롤러가 소유하고, 화면(Preact GazeTestScreen)은 저장소를 구독합니다.
import { h } from 'preact';
import { CALIB } from '../config.js';
import { createDemoGaze, createTestGaze } from '../sensors/demo.js';
import { GAZE_REASON_TEXT } from '../analysis/gaze-logic.js';
import { createGazePipeline } from '../analysis/gaze-pipeline.js';
import { frameFeature, computeBasicCalibration } from '../analysis/calibration.js';
import { GAZE_TEST_STEPS, frameLabel, evaluateObservationStep } from '../analysis/gaze-test.js';
import { createWebcamSketch } from './webcam-sketch.js';
import { createStore } from './preact/store.js';
import { mountScreen } from './preact/bridges/mount.js';
import { GazeTestScreen, GazeTestActions } from './preact/screens/GazeTest.jsx';

const PREP_MS = 2000, MEASURE_MS = 3000, FRAME_MS = 1000 / 30;
const INTRO = { count: '별도 표본 점검', title: '시선 인식 점검', say: '렌즈·네 방향·눈 감김·가림을 차례로 확인해 기본 방식과 홍채 방식을 비교합니다. 점수나 통과 판정은 제공하지 않습니다.' };
let app, root, raf, sketch, st, store, unmountMain, unmountActions, generation = 0;

function next(i, now) {
  st.i = i; st.phase = 'prep'; st.phaseStart = now; st.frames = [];
  const step = GAZE_TEST_STEPS[i];
  store.set({ count: `${i + 1} / ${GAZE_TEST_STEPS.length}`, title: step.title, say: step.say, skipHidden: false });
}

function finishStep(now, skipped = false) {
  const step = GAZE_TEST_STEPS[st.i];
  st.results.push({ ...evaluateObservationStep(st.frames, step, MEASURE_MS / 1000), skipped });
  if (st.i + 1 < GAZE_TEST_STEPS.length) next(st.i + 1, now); else finish();
}

function finish() {
  st.phase = 'done';
  store.set({
    skipHidden: true, title: '관찰 결과', say: '안내한 동작과 기록을 대조해 사용할 계산 방식을 직접 선택하세요.',
    phaseText: '확인용 표본 수집 완료', startHidden: false, startLabel: '다시 점검', progress: 1,
    results: st.results.slice(), irisAvailable: Object.keys(st.calib?.iris0 ?? {}).length > 0, selected: '',
  });
}

function chooseMethod(method) {
  app.settings = { ...app.settings, eyeMethod: method };
  store.set({ selected: `다음 모니터링의 계산 방식: ${method === 'iris' ? '홍채 방식(실험)' : '기본 방식'}. 시작 전 준비 확인을 다시 진행하세요.` });
}

function exportResults() {
  const blob = new Blob([JSON.stringify({ calibration: st.calib, method: app.settings?.eyeMethod ?? 'blendshape', results: st.results, observations: st.recorded }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'gaze-check.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showObservation(processed) {
  const g = processed.stable, raw = processed.raw;
  st.view = g; st.raw = raw;
  const source = { both: '양쪽 눈', L: '왼쪽 눈만', R: '오른쪽 눈만', avg: '평균 신호', none: '사용 가능한 눈 없음' };
  const face = processed.frame?.face;
  store.set({
    now: frameLabel(g),
    raw: `원시: ${frameLabel(raw)}${g.pending ? ' · 방향 전환 확인 중' : ''}`,
    source: `${source[g.eye.source] ?? '—'} · ${g.eye.method === 'iris' ? '홍채 방식(실험)' : '기본 방식'}${g.reason ? ' · ' + (GAZE_REASON_TEXT[g.reason] ?? g.reason) : ''}`,
    values: face ? `고개 좌우 ${face.yaw.toFixed(1)}° · 위아래 ${face.pitch.toFixed(1)}°\n` + ['L', 'R'].map((side) => {
      const e = face.eyes?.[side]; return `${side === 'L' ? '왼쪽' : '오른쪽'} 눈: ${e?.state ?? '정보 없음'} · 홍채 ${e?.iris ? e.iris.x.toFixed(3) + ', ' + e.iris.y.toFixed(3) : '—'}`;
    }).join('\n') : '유효한 얼굴 표본 없음',
  });
}

function step(now) {
  if (!st.gaze || now - st.lastFrame < FRAME_MS) return;
  st.lastFrame = now; const d = st.gaze.detect(now); st.landmarks = d.landmarks;
  if (st.phase === 'calib') {
    const feature = frameFeature(d); if (!feature.issue) st.calibFrames.push(feature);
    const elapsed = now - st.phaseStart; store.set({ progress: elapsed / (CALIB.faceSec * 1000) });
    if (elapsed >= CALIB.faceSec * 1000) {
      const basic = computeBasicCalibration(st.calibFrames);
      if (!basic) { st.phase = 'idle'; store.set({ title: '정면 기준 표본 부족', say: '눈을 뜬 상태로 렌즈를 보고 다시 시작하세요.', startHidden: false }); return; }
      st.calib = st.existingCalib ?? basic; st.gaze.setBase?.(st.calib); st.pipeline = createGazePipeline(st.calib, app.settings?.eyeMethod ?? 'blendshape'); next(0, now);
    }
    return;
  }
  const processed = st.pipeline?.update(d, now);
  if (processed) showObservation(processed);
  const elapsed = now - st.phaseStart;
  if (st.phase === 'prep') {
    store.set({ phaseText: '자세 준비 중', progress: elapsed / PREP_MS });
    if (elapsed >= PREP_MS) { st.phase = 'measure'; st.phaseStart = now; st.frames = []; }
  } else if (st.phase === 'measure') {
    store.set({ phaseText: '확인 표본 수집 중', progress: elapsed / MEASURE_MS });
    if (processed) {
      const observation = { ...processed.stable, t: elapsed / 1000, blend: processed.blend, iris: processed.iris, raw: processed.raw };
      st.frames.push(observation); st.recorded.push({ step: GAZE_TEST_STEPS[st.i].id, ...observation });
    }
    if (elapsed >= MEASURE_MS) finishStep(now);
  }
}

function loop(now) { raf = requestAnimationFrame(loop); try { step(now); } catch (err) { console.warn('[gazetest] frame skipped:', err); } }

async function begin() {
  const token = generation;
  store.set({ startHidden: true, results: null, selected: '' });
  st.results = []; st.recorded = []; st.calibFrames = []; st.existingCalib = app.settings?.calib?.yaw0 != null ? structuredClone(app.settings.calib) : null;
  try {
    if (!st.gaze) {
      const gaze = app.testMode ? createTestGaze() : app.demo ? createDemoGaze() : await app.services.initGaze({ deviceId: app.settings?.camDeviceId || undefined }); // 준비에서 고른 카메라와 같은 장치로 점검
      if (token !== generation) { gaze.stop(); return; }
      st.gaze = gaze;
    }
    st.gaze.setBase?.(null); st.phase = 'calib'; st.phaseStart = performance.now();
    store.set({
      title: '렌즈 기준 확인',
      say: st.existingCalib ? '렌즈를 보고 잠시 기다리세요. 설정에서 만든 보정값으로 별도 표본을 확인합니다.' : '렌즈를 보고 기본 정면 기준을 잡습니다. 이후 별도 확인 표본을 수집합니다.',
    });
  } catch {
    if (token !== generation) return;
    st.phase = 'idle';
    store.set({ startHidden: false, title: '카메라를 열지 못했습니다', say: '카메라 권한과 연결 상태를 확인한 뒤 다시 시도하세요.' });
  }
}

function skip() { if (['prep', 'measure'].includes(st.phase)) finishStep(performance.now(), true); }

function exit() {
  const url = new URL(location.href); url.searchParams.delete('gazetest'); history.replaceState(null, '', url);
  app.go('setup');
}

export function enter(appRef) {
  generation++; app = appRef; root = document.getElementById('screen-gazetest');
  st = { gaze: null, calib: null, phase: 'idle', lastFrame: 0, landmarks: null, view: null, results: [], recorded: [] };
  store = createStore({
    ...INTRO, phaseText: '', now: '—', raw: '원시 방향: —', source: '', values: '표본을 기다리고 있습니다.',
    progress: 0, startHidden: false, startLabel: '시선 점검 시작', skipHidden: true,
    results: null, irisAvailable: false, selected: '',
  });
  const actions = { begin, skip, exit, chooseMethod, exportResults };
  unmountMain = mountScreen(root, h(GazeTestScreen, { store, actions }));
  unmountActions = mountScreen(document.getElementById('topbar-right'), h(GazeTestActions, { actions }));
  sketch = createWebcamSketch(root.querySelector('#gt-cam-canvas'), () => ({ video: st.gaze?.video ?? null, landmarks: st.landmarks, status: 'idle', neutral: true, head: st.view?.head, eye: st.view?.eye, demo: !!st.gaze?.demo }));
  raf = requestAnimationFrame(loop);
}

export function leave() {
  generation++; cancelAnimationFrame(raf); st?.gaze?.stop?.(); app.sensors.gaze = null; sketch?.remove(); sketch = null;
  unmountActions?.(); unmountActions = null;
  unmountMain?.(); unmountMain = null;
  store = null; root = null;
}
