// ② 실시간 연습 컨트롤러
// 센서 읽기(매 프레임) → 계산·기록(10Hz) → 표시 스냅샷(10Hz) 순서로 분리되어 있습니다.
// 측정 루프·녹화·센서·p5 는 이 컨트롤러가 소유하고, 화면(Preact)은 10Hz 스냅샷만 구독합니다.
import { h } from 'preact';
import { UI, PITCH, RATE, AUDIO } from '../config.js';
import { formatClock } from '../util/time.js';
import { rateGaugeRange } from '../util/gauge.js';
import { timeProgress } from '../analysis/classify.js';
import { semitoneStd, summarizeFrames } from '../analysis/audio-math.js';
import { createSyllableEstimator } from '../analysis/syllables.js';
import { createRateTracker } from '../analysis/rate.js';
import { GAZE_REASON_TEXT, gazeGrid } from '../analysis/gaze-logic.js';
import { createGazePipeline } from '../analysis/gaze-pipeline.js';
import { createDriftWatch } from '../analysis/calibration.js';
import { MAX_HOLD_SEC } from '../analysis/gaze-timeline.js';
import { createRecorder } from '../recorder.js';
import { startRecording } from '../media-recorder.js';
import { demoScene } from '../sensors/demo.js';
import { splitScript, createScriptFollower } from '../analysis/script-follow.js';
import { createSpeechListener } from '../sensors/speech.js';
import { createWebcamSketch } from './webcam-sketch.js';
import { createSparkline } from './sparkline-sketch.js';
import { showToast } from './toast.js';
import { debugLine } from './app.js';
import { createStore } from './preact/store.js';
import { mountScreen } from './preact/bridges/mount.js';
import { PracticeScreen } from './preact/screens/Practice.jsx';

const DIR_WORD = { left: '왼쪽', right: '오른쪽', up: '위쪽', down: '아래쪽', front: '정면', none: '—' };
const TICK_MS = 1000 / UI.sampleHz;
const GAZE_MIN_MS = 1000 / 30;
const WAIT = '측정 대기';

let app, root, raf, s, keyHandler, visibilityHandler, ui, live, unmount;
let script = null; // 원고 자막: { lines, follower, listener }

/** 원고 자막 줄 이동(목소리 또는 키보드) */
function setScriptIndex(index) {
  if (!script || !ui) return;
  if (ui.get().scriptIndex !== index) ui.set({ scriptIndex: index });
}

function stopScript() {
  script?.listener?.stop();
}

function newState(settings) {
  return {
    settings,
    phase: 'countdown',
    startMs: 0,
    countdownEnd: performance.now() + UI.countdownSec * 1000,
    lastTick: 0,
    lastGaze: 0,
    estimator: createSyllableEstimator(),
    rate: createRateTracker(),
    gazeOut: { status: 'idle', ratio: null, cumulative: null, dir: 'none', frontal: null },
    pipeline: createGazePipeline(settings.calib, settings.eyeMethod ?? 'blendshape'),
    drift: createDriftWatch(settings.calib), gazeFrames: [], lastObservation: null, gazeSec: 0, frontalSec: 0, recalib: null,
    gazeView: null,      // { head, eye, grid, faceMissing }
    landmarks: null,
    recorder: createRecorder(),
    frames: [],
    hzHist: [],          // 최근 10초 { t, hz }
    speakHist: [],       // 최근 10초 { t, speaking }
    volHist: [],         // 최근 1초 말한 샘플의 기준 대비 dB
    liveMarkers: [],     // 모니터링 중 사용자가 표시한 시점
    recording: null,
    sketches: [],
  };
}

function t() { return (performance.now() - s.startMs) / 1000; }

/** 매 프레임: 센서 읽기만 */
function readSensors(now) {
  const { audio, gaze } = app.sensors;
  const { calib } = s.settings;
  if (audio) {
    const r = audio.read(calib.baseDb);
    if (r.db != null) s.frames.push(r);
    if (r.db != null && s.phase === 'live' && s.estimator.push(r.db, now, r.speaking)) s.rate.addEstimated(t());
  }
  if (gaze && now - s.lastGaze >= GAZE_MIN_MS) {
    s.lastGaze = now;
    const d = gaze.detect(now);
    s.landmarks = d.landmarks;
    const processed = s.pipeline.update(d, now);
    if (processed) {
      const g = processed.stable;
      s.gazeView = { ...g, grid: gazeGrid(processed.frame?.face, calib), faceMissing: g.reason === 'no-face' };
      s.recalib = s.drift.update(d.face, now / 1000);
      if (s.phase === 'live') {
        const relative = (now - s.startMs) / 1000;
        if (s.lastObservation) {
          const weight = Math.min(MAX_HOLD_SEC, Math.max(0, relative - s.lastObservation.t));
          if (s.lastObservation.frontal != null) { s.gazeSec += weight; if (s.lastObservation.frontal) s.frontalSec += weight; }
        }
        const observation = {
          t: relative, frontal: g.frontal, dir: g.dir, gazeReason: g.reason, head: g.head, eye: g.eye,
          screen: g.screen ?? null, irisDist: g.irisDist ?? null,
          raw: processed.raw, blend: processed.blend, iris: processed.iris,
          faceRaw: d.face ? { yaw: d.face.yaw, pitch: d.face.pitch, eye: d.face.eye, eyes: d.face.eyes, size: d.face.size } : null,
          recalib: s.recalib,
        };
        s.gazeFrames.push(observation); s.lastObservation = observation;
        s.gazeOut = { ...g, status: 'idle', cumulative: s.gazeSec ? s.frontalSec / s.gazeSec : null };
      }
    }
  }
}

/** 10Hz: 샘플 만들기 + 기록 + 표시 스냅샷 */
function tick() {
  const tt = t();
  const { settings } = s;
  const { audio, gaze } = app.sensors;
  const baseDb = settings.calib.baseDb;

  const { speaking, db, hz } = summarizeFrames(s.frames);
  s.frames = [];

  s.speakHist.push({ t: tt, speaking });
  while (s.speakHist.length && s.speakHist[0].t < tt - RATE.windowSec) s.speakHist.shift();
  if (hz && speaking) s.hzHist.push({ t: tt, hz });
  while (s.hzHist.length && s.hzHist[0].t < tt - PITCH.windowSec) s.hzHist.shift();

  const speakingSec = s.speakHist.filter((x) => x.speaking).length / UI.sampleHz;
  const rawRate = audio ? s.rate.rate(tt, speakingSec) : null;
  // 준비 확인 때 잰 보정 배율로 음절 추정값을 실제 음절 눈금에 맞춥니다.
  const rate = rawRate == null ? null : rawRate * (settings.rateScale ?? 1);
  const deltaDb = audio && baseDb != null && db != null ? db - baseDb : null;

  // 크기: 최근 1초 동안 말한 샘플의 평균 (침묵은 빼고)
  s.volHist.push({ t: tt, d: speaking ? deltaDb : null });
  while (s.volHist.length && s.volHist[0].t <= tt - 1) s.volHist.shift();
  const said = s.volHist.filter((x) => x.d != null);
  const volDelta = said.length ? said.reduce((a, x) => a + x.d, 0) / said.length : null;
  const st = semitoneStd(s.hzHist.map((x) => x.hz));

  const g = s.gazeOut;

  s.recorder.push({
    t: tt,
    frontal: gaze ? g.frontal : null,
    dir: gaze ? (g.frontal ? 'front' : g.dir) : 'none',
    faceMissing: !!gaze && !!s.gazeView?.faceMissing,
    gazeReason: g.reason ?? null, head: g.head ?? null, eye: g.eye ?? null, raw: s.gazeFrames.at(-1)?.raw ?? null,
    gazeFrames: s.gazeFrames.splice(0), recalib: s.recalib,
    speaking, db, deltaDb, hz: speaking ? hz : null, rate,
  });

  live.set(snapshot({ tt, rate, volDelta, st }));
  debugLine({ t: tt, db: db ?? 0, deltaDb: deltaDb ?? 0, speaking: String(speaking), hz: hz ?? 0,
    rate: rate ?? 0, gaze: `${g.status} ${g.dir}`, cum: g.cumulative ?? 0, st: st ?? 0 });
}

/** 표시 스냅샷: 기존 화면 문구·규칙과 동일. 값은 보간 없이 그대로 전달합니다. */
export function metricsSnapshot({ tt, rate, volDelta, st }, settings, hasAudio) {
  const diff = settings.durationSec - tt;
  return {
    rate: {
      value: rate,
      num: rate == null ? '—' : String(Math.round(rate)),
      word: rate == null ? WAIT : rate < settings.rateMin ? '참고 범위 아래' : rate > settings.rateMax ? '참고 범위 위' : '참고 범위 안',
    },
    vol: {
      value: volDelta,
      num: volDelta == null ? '기준 대비 —' : `${volDelta >= 0 ? '+' : ''}${volDelta.toFixed(1)} dB`,
      word: !hasAudio ? WAIT : volDelta == null ? '발화 미검출' : '기준 대비 변화',
    },
    pitch: { num: st == null ? '—' : `${st.toFixed(1)} 반음`, word: st == null ? WAIT : '발화 중 검출한 음높이 변화' },
    time: { label: diff < 0 ? '설정 시간 이후' : '남은 시간', value: `${diff < 0 ? '+' : ''}${formatClock(Math.abs(diff))}`, progress: timeProgress(tt, settings.durationSec) },
  };
}

function gazeSnapshot() {
  if (!app.sensors.gaze) return { pillText: '시선 측정 대기', cum: '누적 —', parts: null };
  const g = s.gazeOut, v = s.gazeView;
  let pillText = '정면';
  if (g.reason) pillText = GAZE_REASON_TEXT[g.reason] ?? '측정 불확실';
  else if (g.pending) pillText = '방향 전환 확인 중';
  else if (v?.faceMissing) pillText = '얼굴이 보이지 않아요';
  else if (!g.frontal && DIR_WORD[g.dir] && g.dir !== 'front') pillText = `${DIR_WORD[g.dir]}을 보고 있어요`;
  const out = { pillText, cum: g.cumulative == null ? '누적 —' : `유효 시간 중 ${Math.round(g.cumulative * 100)}%`, parts: null };
  if (!v) return out;
  const word = (ok, dir) => (v.faceMissing ? '—' : ok ? '정면' : (DIR_WORD[dir] ?? ({ closed: '감김', uncertain: '불확실' }[dir] ?? '—')));
  const source = { L: '왼쪽 눈만 사용 중', R: '오른쪽 눈만 사용 중', none: '사용 가능한 눈 없음' }[g.eye?.source] ?? (app.debug ? ({ both: '양쪽 눈', avg: '눈 평균' }[g.eye?.source] ?? '') : '');
  const detail = [
    source,
    g.eye?.method === 'iris' ? '홍채 방식(실험)' : '',
    app.debug && g.irisDist != null ? `눈 이동 ${g.irisDist.toFixed(2)}` : '',
    s.recalib ? '카메라와의 거리가 달라졌습니다. 다음 모니터링 전 재보정하세요.' : '',
  ].filter(Boolean).join(' · ');
  const sc = g.screen ?? v.screen;
  const screen = sc && !v.faceMissing ? sc : null;
  const sgn = (n) => `${n >= 0 ? '+' : '−'}${Math.abs(Math.round(n))}°`;
  return {
    ...out,
    parts: {
      head: { ok: v.head.ok || v.faceMissing, text: word(v.head.ok, v.head.dir) },
      eye: { ok: v.eye.ok || v.faceMissing, text: word(v.eye.ok, v.eye.dir) },
    },
    detail,
    screen,
    zoneText: screen ? (app.debug ? `${screen.zoneLabel} · 이동 ${screen.irisDist.toFixed(2)}` : screen.zoneLabel) : '시선 영역 대기',
    angles: app.debug && !v.faceMissing ? `고개 좌우 ${sgn(v.head.yaw)} · 위아래 ${sgn(v.head.pitch)}` : null,
  };
}

function snapshot(values) {
  return {
    ...metricsSnapshot(values, s.settings, !!app.sensors.audio),
    gaze: gazeSnapshot(),
    demoScene: app.sensors.audio?.demo ? demoScene(values.tt).label : '',
  };
}

function loop(now) {
  raf = requestAnimationFrame(loop); // 먼저 예약: 한 프레임에서 오류가 나도 화면이 멈추지 않게
  try { step(now); } catch (err) { console.warn('[practice] frame skipped:', err); }
}

function step(now) {
  readSensors(now);
  if (s.phase === 'countdown') {
    const left = Math.ceil((s.countdownEnd - now) / 1000);
    ui.set({ countdown: left > 0 ? String(left) : '' });
    if (left <= 0) {
      s.phase = 'live';
      s.startMs = now;
      s.lastTick = now;
      s.frames = []; // 카운트다운 동안 모인 소리는 버림
      s.pipeline.reset(); s.lastObservation = null;
      s.recording = startRecording(app.sensors, s.settings.recordAnswer);
      const isRec = /^녹(화|음) 중/.test(s.recording.message);
      // 녹화를 켰는데 시작하지 못하면 이유를 알리고 측정은 계속합니다. 녹화를 끈 경우에는 아무 문구도 띄우지 않습니다.
      ui.set({ phase: 'live', recordState: isRec || s.settings.recordAnswer ? s.recording.message : '', recording: isRec });
    }
  } else if (now - s.lastTick >= TICK_MS) {
    s.lastTick += TICK_MS * Math.floor((now - s.lastTick) / TICK_MS);
    tick();
  }
}

async function finish() {
  if (!s || s.phase === 'done') return;
  const session = s;
  const total = s.phase === 'live' ? t() : 0;
  session.phase = 'done';
  cancelAnimationFrame(raf);
  stopScript();
  ui.set({ phase: 'done', recordState: '기록을 정리하는 중…' });
  const media = await (session.recording?.stop() ?? Promise.resolve({ blob: null, message: '녹화가 시작되지 않았습니다.' }));
  if (s !== session) return;
  const isTest = !!app.sensors.audio?.testMode || !!app.sensors.gaze?.testMode;
  const demo = (!!app.sensors.audio?.demo || !!app.sensors.gaze?.demo) && !isTest;
  for (const sensor of Object.values(app.sensors)) sensor?.stop?.();
  app.sensors = { audio: null, gaze: null };
  if (session.gazeFrames.length) session.recorder.push({ t: total, frontal: session.gazeOut.frontal, gazeFrames: session.gazeFrames.splice(0) });
  app.go('report', { samples: session.recorder.samples(), durationSec: total, media, demo, testMode: isTest, markers: session.liveMarkers });
}

function resizeSketches() {
  // Preact 커밋(마이크로태스크) 뒤와 다음 프레임에 캔버스 크기를 다시 맞춥니다.
  queueMicrotask(() => window.dispatchEvent(new Event('resize')));
  requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
}

function markMoment() {
  if (!s || s.phase !== 'live') {
    showToast('카운트다운이 끝난 뒤 시점을 표시할 수 있습니다.', 1800);
    return;
  }
  const at = Math.max(0, t());
  s.liveMarkers.push({ t: at, text: '답변 중 표시한 시점' });
  ui.set({ markCount: s.liveMarkers.filter((m) => !m.auto).length });
  showToast(`${formatClock(at)} 시점을 표시했습니다.`, 1800);
}

const actions = {
  toggleMetrics() { ui.set({ focusMode: !ui.get().focusMode }); resizeSketches(); },
  markMoment,
  finish,
  restart() {
    if (!s || s.phase === 'done') return;
    app.settings = { ...app.settings, focusMode: ui.get().focusMode };
    app.go('practice');
    showToast('처음부터 다시 시작합니다.', 1800);
  },
  realCamera() {
    app.demo = false;
    app.testMode = false;
    app.sensors = { audio: null, gaze: null };
    const url = new URL(location.href); url.searchParams.delete('demo'); url.searchParams.delete('test'); history.replaceState(null, '', url);
    if (s) s.phase = 'done';
    app.go('setup');
  },
};

export function enter(appRef) {
  app = appRef;
  root = document.getElementById('screen-practice');
  const settings = app.settings;
  s = newState(settings);
  const isDemo = !!(app.sensors.audio?.demo || app.sensors.gaze?.demo);
  ui = createStore({
    phase: 'countdown', countdown: String(UI.countdownSec), recordState: '3초 카운트다운 후 시작', recording: false,
    focusMode: !!settings.focusMode, markCount: 0,
    scriptIndex: 0, scriptStatus: '', scriptError: false,
  });
  live = createStore({
    ...metricsSnapshot({ tt: 0, rate: null, volDelta: null, st: null }, settings, !!app.sensors.audio),
    gaze: { pillText: '측정 대기', cum: '누적 —', parts: null },
    demoScene: '',
  });
  const scriptLines = splitScript(settings.script);
  script = scriptLines.length ? { lines: scriptLines, follower: createScriptFollower(scriptLines), listener: null } : null;
  const isTest = !!app.sensors.audio?.testMode || !!app.sensors.gaze?.testMode;
  const isDemoSensors = !!(app.sensors.audio?.demo || app.sensors.gaze?.demo);
  // 테스트·데모 모드는 카메라·마이크 없이 흐름만 확인하므로 실제 마이크와 외부 음성 인식을 켜지 않습니다.
  const voiceFollow = !!settings.scriptFollow && !isTest && !isDemoSensors;
  if (script && voiceFollow) {
    const mine = script;
    mine.listener = createSpeechListener({
      // 준비 화면에서 고른 마이크(측정·녹음과 같은 마이크)로 인식합니다.
      getTrack: () => app.sensors.audio?.stream?.getAudioTracks?.()[0],
      onText: (text) => { if (script === mine && mine.follower.hear(text)) setScriptIndex(mine.follower.index); },
      onStatus: ({ state, text }) => { if (script === mine && ui) ui.set({ scriptStatus: state === 'off' ? '' : text, scriptError: state === 'error' }); },
    });
  } else if (script && settings.scriptFollow) {
    ui.set({ scriptStatus: '테스트 모드에서는 음성 인식을 켜지 않습니다' });
  }
  const rateRange = rateGaugeRange(settings);
  unmount = mountScreen(root, h(PracticeScreen, {
    settings, ui, live, actions, isDemo, scriptLines,
    gauges: {
      rate: { ...rateRange, lo: settings.rateMin, hi: settings.rateMax, left: '느림', right: '빠름' },
      vol: { min: -UI.volumeGaugeDb, max: UI.volumeGaugeDb, lo: settings.volMin ?? AUDIO.okRangeDb[0], hi: settings.volMax ?? AUDIO.okRangeDb[1], left: '작음', right: '큼' },
    },
    showMiniMap: !!settings.calib?.screenModel?.usable,
  }));

  // 테스트·가상 센서는 연습 시작(카운트다운 끝) 시각에 맞춰 시나리오를 처음부터
  for (const sensor of [app.sensors.audio, app.sensors.gaze]) if (sensor?.demo) sensor.reset(s.countdownEnd);

  let escArmedUntil = 0;
  keyHandler = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      const now = performance.now();
      if (s?.phase === 'live' && now > escArmedUntil) {
        escArmedUntil = now + 3000;
        showToast('한 번 더 Esc를 누르면 모니터링을 끝냅니다.', 3000);
        return;
      }
      finish();
    } else if ((e.key === 'm' || e.key === 'M') && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      markMoment();
    } else if (script && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target?.closest?.('input, textarea, select')) {
      // 원고 자막: →/PageDown 다음 줄, ←/PageUp 이전 줄 (발표용 리모컨도 PageDown/PageUp 을 보냅니다)
      const delta = e.key === 'ArrowRight' || e.key === 'PageDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'PageUp' ? -1 : 0;
      if (delta) { e.preventDefault(); setScriptIndex(script.follower.step(delta)); }
    }
  };
  window.addEventListener('keydown', keyHandler);
  // 탭이 가려지면 브라우저가 화면 갱신을 멈춰 측정도 멈춥니다(녹화·시간은 계속). 그 구간을 리포트에 남깁니다.
  visibilityHandler = () => {
    if (!s || s.phase !== 'live') return;
    if (document.hidden) { s.hiddenAt = t(); return; }
    if (s.hiddenAt == null) return;
    const from = s.hiddenAt, sec = t() - from;
    s.hiddenAt = null;
    if (sec < 1) return;
    s.liveMarkers.push({ t: Math.max(0, from), text: `다른 탭·창에 있어 측정이 멈춘 구간 (${Math.round(sec)}초)`, auto: true });
    showToast(`다른 탭에 있던 ${Math.round(sec)}초 동안 측정이 멈췄습니다. 리포트 메모에 표시해 둡니다.`, 3200);
  };
  document.addEventListener('visibilitychange', visibilityHandler);

  s.sketches.push(createWebcamSketch(root.querySelector('#cam-canvas'), () => ({
    video: app.sensors.gaze?.video ?? null,
    landmarks: s.landmarks,
    // 집중 모드는 얼굴 위 점을 숨기고 카메라 화면만 보여 줍니다. 카메라 영상이 없는 테스트·데모 모드는
    // 점으로 그린 가상 얼굴이 화면의 전부라 숨기면 검은 화면만 남으므로 그대로 보여 줍니다.
    status: 'idle', neutral: true, hideOverlay: !!ui?.get().focusMode && !!app.sensors.gaze?.video,
    head: s.gazeView?.head, eye: s.gazeView?.eye,
    grid: app.debug ? (s.gazeView?.grid ?? null) : undefined,
    demo: !!app.sensors.gaze?.demo,
  })));
  s.sketches.push(createSparkline(root.querySelector('#spark'), () => ({
    points: s.hzHist, now: s.phase === 'live' ? t() : 0, windowSec: PITCH.windowSec,
    refHz: s.settings.calib.baseHz,
  })));

  script?.listener?.start();
  raf = requestAnimationFrame(loop);
}

export function leave() {
  cancelAnimationFrame(raf);
  window.removeEventListener('keydown', keyHandler);
  document.removeEventListener('visibilitychange', visibilityHandler);
  stopScript(); script = null;
  s?.recording?.stop();
  s?.sketches.forEach((sk) => sk.remove());
  unmount?.(); unmount = null;
  s = null; ui = null; live = null;
}
