import { practiceView } from './views.js';
// ② 실시간 연습 화면
// 센서 읽기(매 프레임) → 계산·기록(10Hz) → 화면 갱신(10Hz, 바뀐 것만) 순서로 분리되어 있습니다.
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
import { escapeHtml } from '../util/html.js';
import { demoScene } from '../sensors/demo.js';
import { createWebcamSketch } from './webcam-sketch.js';
import { createSparkline } from './sparkline-sketch.js';
import { createGauge, createProgress, metricCard, badge, button, showToast } from './components.js';
import { debugLine } from './app.js';

const DIR_WORD = { left: '왼쪽', right: '오른쪽', up: '위쪽', down: '아래쪽', front: '정면', none: '—' };
const TICK_MS = 1000 / UI.sampleHz;
const GAZE_MIN_MS = 1000 / 30;
const WAIT = '측정 대기';

let app, root, raf, s, keyHandler;

function template(settings) { return practiceView(settings); }

/** 하단 컨트롤 독: 시점 표시 · 측정값 토글 · 다시 시작 · (데모) 실제 카메라 · 끝내기 */
function topActions(settings, demo) {
  return `${button({ label: '시점 표시 (M)', id: 'mark-moment', variant: 'outline', attrs: 'title="말하는 중 다시 볼 시점을 조용히 표시합니다 (단축키 M)"' })}
    ${button({ label: settings.focusMode ? '측정값 보기' : '측정값 숨기기', id: 'toggle-metrics', variant: 'outline' })}
    ${button({ label: '다시 시작', id: 'restart-answer', variant: 'ghost', attrs: 'title="보정 상태를 유지한 채 처음부터 다시 시작합니다"' })}
    ${demo ? button({ label: '실제 카메라로 전환', id: 'real-camera', variant: 'ghost' }) : ''}
    ${button({ label: '모니터링 끝내기 (Esc)', id: 'end-answer', variant: 'destructive' })}`;
}

const $ = (id) => root.querySelector(`#${id}`);
const setStatus = (el, st) => { if (el.dataset.status !== st) el.dataset.status = st; };
const setText = (el, txt) => { if (el.textContent !== txt) el.textContent = txt; };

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
    pipeline:createGazePipeline(settings.calib,settings.eyeMethod??'blendshape'),
    drift:createDriftWatch(settings.calib), gazeFrames:[], lastObservation:null, gazeSec:0, frontalSec:0, recalib:null,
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
    ui: {},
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
    const processed=s.pipeline.update(d,now);
    if(processed) {
      const g=processed.stable;
      s.gazeView={...g, grid:gazeGrid(processed.frame?.face,calib),faceMissing:g.reason==='no-face'};
      s.recalib=s.drift.update(d.face,now/1000);
      if(s.phase==='live') {
        const relative=(now-s.startMs)/1000;
        if(s.lastObservation) {
          const weight=Math.min(MAX_HOLD_SEC,Math.max(0,relative-s.lastObservation.t));
          if(s.lastObservation.frontal!=null) {s.gazeSec+=weight;if(s.lastObservation.frontal)s.frontalSec+=weight;}
        }
        const observation={t:relative,frontal:g.frontal,dir:g.dir,gazeReason:g.reason,head:g.head,eye:g.eye,
          screen:g.screen??null,irisDist:g.irisDist??null,
          raw:processed.raw,blend:processed.blend,iris:processed.iris,
          faceRaw:d.face?{yaw:d.face.yaw,pitch:d.face.pitch,eye:d.face.eye,eyes:d.face.eyes,size:d.face.size}:null,
          recalib:s.recalib};
        s.gazeFrames.push(observation); s.lastObservation=observation;
        s.gazeOut={...g,status:'idle',cumulative:s.gazeSec?s.frontalSec/s.gazeSec:null};
      }
    }
  }
}

/** 10Hz: 샘플 만들기 + 기록 + 화면 갱신 */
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
  const rate = audio ? s.rate.rate(tt, speakingSec) : null;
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
    gazeReason:g.reason??null, head:g.head??null, eye:g.eye??null, raw:s.gazeFrames.at(-1)?.raw??null,
    gazeFrames:s.gazeFrames.splice(0), recalib:s.recalib,
    speaking, db, deltaDb, hz: speaking ? hz : null, rate,
  });

  render({ tt, rate, volDelta, speaking, st });
  debugLine({ t: tt, db: db ?? 0, deltaDb: deltaDb ?? 0, speaking: String(speaking), hz: hz ?? 0,
    rate: rate ?? 0, gaze: `${g.status} ${g.dir}`, cum: g.cumulative ?? 0, st: st ?? 0 });
}

function render({ tt, rate, volDelta, speaking, st }) {
  const settings = s.settings;
  const rateWord = rate == null ? WAIT : rate < settings.rateMin ? '참고 범위 아래' : rate > settings.rateMax ? '참고 범위 위' : '참고 범위 안';
  setText($('l-rate'), rateWord);
  setText($('v-rate'), rate == null ? '—' : String(Math.round(rate)));
  setText($('n-rate'), '음량 변화 기반 추정');
  s.ui.rate.update(rate, 'idle');
  setText($('l-vol'), !app.sensors.audio ? WAIT : volDelta == null ? '발화 미검출' : '기준 대비 변화');
  setText($('v-vol'), volDelta == null ? '기준 대비 —' : `${volDelta >= 0 ? '+' : ''}${volDelta.toFixed(1)} dB`);
  s.ui.vol.update(volDelta, 'idle');
  setText($('l-pitch'), st == null ? WAIT : '발화 중 검출한 음높이 변화');
  setText($('v-pitch'), st == null ? '—' : `${st.toFixed(1)} 반음`);
  const diff = settings.durationSec - tt;
  setText($('t-time'), diff < 0 ? '설정 시간 이후' : '남은 시간');
  setText($('v-time'), `${diff < 0 ? '+' : ''}${formatClock(Math.abs(diff))}`);
  s.ui.time.update(timeProgress(tt, settings.durationSec), 'idle');
  for (const id of ['p-rate','p-vol','p-pitch','p-time']) setStatus($(id),'idle');
  renderGaze();
  if (app.sensors.audio?.demo) setText($('demo-scene'), demoScene(tt).label);
}

function renderGaze() {
  const pill = $('pill'), cam = $('cam');
  const g = s.gazeOut, v = s.gazeView;
  if (!app.sensors.gaze) {
    setStatus(pill, 'idle'); setStatus(cam, 'idle');
    setText($('pill-text'), '시선 측정 대기');
    return;
  }
  setStatus(pill, 'idle');
  setStatus(cam, 'idle');
  let text = '정면';
  if(g.reason) text=GAZE_REASON_TEXT[g.reason]??'측정 불확실';
  else if(g.pending) text='방향 전환 확인 중';
  else if (v?.faceMissing) text = '얼굴이 보이지 않아요';
  else if (!g.frontal && DIR_WORD[g.dir] && g.dir !== 'front') text = `${DIR_WORD[g.dir]}을 보고 있어요`;
  setText($('pill-text'), text);

  const cum = $('pill-cum');
  setText(cum, g.cumulative == null ? '누적 —' : `유효 시간 중 ${Math.round(g.cumulative * 100)}%`);
  setStatus(cum, 'idle');

  if (v) {
    const part = (el, label, ok, dir) => {
      el.dataset.ok = String(ok);
      const html = `${label} <b>${v.faceMissing ? '—' : ok ? '정면' : (DIR_WORD[dir]??({closed:'감김',uncertain:'불확실'}[dir]??'—'))}</b>`;
      if (el.innerHTML !== html) el.innerHTML = html;
    };
    part($('part-head'), '고개', v.head.ok || v.faceMissing, v.head.dir);
    part($('part-eye'), '눈', v.eye.ok || v.faceMissing, v.eye.dir);
    const detail = $('gaze-quality');
    const source = { L: '왼쪽 눈만 사용 중', R: '오른쪽 눈만 사용 중', none: '사용 가능한 눈 없음' }[g.eye?.source] ?? (app.debug ? ({ both: '양쪽 눈', avg: '눈 평균' }[g.eye?.source] ?? '') : '');
    const methodNote = g.eye?.method === 'iris' ? '홍채 방식(실험)' : '';
    const distNote = app.debug && g.irisDist != null ? `눈 이동 ${g.irisDist.toFixed(2)}` : '';
    const recalibNote = s.recalib ? '카메라와의 거리가 달라졌습니다. 다음 모니터링 전 재보정하세요.' : '';
    const parts = [source, methodNote, distNote, recalibNote].filter(Boolean);
    detail.textContent = parts.join(' · ');
    detail.hidden = !parts.length;
    const mapBox = $('mini-gaze-map');
    if (mapBox && !mapBox.hidden) {
      const sc = g.screen ?? v.screen;
      const lensEl = $('mini-lens');
      const dot = $('mini-gaze-dot');
      const zoneEl = $('mini-gaze-zone');
      mapBox.querySelectorAll('.mini-cell').forEach((c) => { c.dataset.active = 'false'; });
      if (sc && !v.faceMissing) {
        lensEl.dataset.active = String(!!sc.isLens);
        if (!sc.isLens && sc.cell) {
          const active = mapBox.querySelector(`.mini-cell[data-cell="${sc.cell.col},${sc.cell.row}"]`);
          if (active) active.dataset.active = 'true';
        }
        dot.hidden = false;
        dot.style.left = `${Math.max(4, Math.min(96, sc.x * 100))}%`;
        dot.style.top = `${Math.max(4, Math.min(96, sc.y * 100))}%`;
        setText(zoneEl, app.debug ? `${sc.zoneLabel} · 이동 ${sc.irisDist.toFixed(2)}` : sc.zoneLabel);
      } else {
        lensEl.dataset.active = 'false';
        dot.hidden = true;
        setText(zoneEl, '시선 영역 대기');
      }
    }
    const ang = $('angles');
    ang.hidden = !app.debug || v.faceMissing;
    if (app.debug && !v.faceMissing) {
      const sgn = (n) => `${n >= 0 ? '+' : '−'}${Math.abs(Math.round(n))}°`;
      setText(ang, `고개 좌우 ${sgn(v.head.yaw)} · 위아래 ${sgn(v.head.pitch)}`);
    }
  }
}

function loop(now) {
  raf = requestAnimationFrame(loop); // 먼저 예약: 한 프레임에서 오류가 나도 화면이 멈추지 않게
  try { step(now); } catch (err) { console.warn('[practice] frame skipped:', err); }
}

function step(now) {
  readSensors(now);
  if (s.phase === 'countdown') {
    const left = Math.ceil((s.countdownEnd - now) / 1000);
    setText($('countdown'), left > 0 ? String(left) : '');
    if (left <= 0) {
      s.phase = 'live';
      s.startMs = now;
      s.lastTick = now;
      $('countdown').remove();
      s.frames = []; // 카운트다운 동안 모인 소리는 버림
      s.pipeline.reset(); s.lastObservation=null;
      s.recording = startRecording(app.sensors, s.settings.recordAnswer);
      const isRec = /^녹(화|음) 중/.test(s.recording.message);
      setText($('record-state'), isRec ? s.recording.message : '');
      const rec = document.getElementById('rec-badge');
      if (rec) rec.hidden = !isRec;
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
  setText($('record-state'), '기록을 정리하는 중…');
  const media = await (session.recording?.stop() ?? Promise.resolve({ blob: null, message: '녹화가 시작되지 않았습니다.' }));
  if (s !== session) return;
  const isTest = !!app.sensors.audio?.testMode || !!app.sensors.gaze?.testMode;
  const demo = (!!app.sensors.audio?.demo || !!app.sensors.gaze?.demo) && !isTest;
  for (const sensor of Object.values(app.sensors)) sensor?.stop?.();
  app.sensors = { audio: null, gaze: null };
  if(session.gazeFrames.length) session.recorder.push({t:total,frontal:session.gazeOut.frontal,gazeFrames:session.gazeFrames.splice(0)});
  app.go('report', { samples: session.recorder.samples(), durationSec: total, media, demo, testMode: isTest, markers: session.liveMarkers });
}

export function enter(appRef) {
  app = appRef;
  root = document.getElementById('screen-practice');
  root.innerHTML = template(app.settings);
  s = newState(app.settings);
  const isDemo = !!(app.sensors.audio?.demo || app.sensors.gaze?.demo);
  const top = document.getElementById('topbar-right');
  top.innerHTML = topActions(app.settings, isDemo);
  const toggle = top.querySelector('#toggle-metrics');
  toggle.setAttribute('aria-pressed', String(!app.settings.focusMode));
  const toggleMetrics = () => {
    const hidden = root.querySelector('.practice').classList.toggle('focus-mode');
    toggle.setAttribute('aria-pressed', String(!hidden));
    toggle.textContent = hidden ? '측정값 보기' : '측정값 숨기기';
    window.dispatchEvent(new Event('resize'));
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  };
  toggle.addEventListener('click', toggleMetrics);
  $('close-metrics')?.addEventListener('click', toggleMetrics);
  const promptToggle = $('toggle-prompt');
  promptToggle?.addEventListener('click', () => {
    const box = $('lens-prompt');
    if (!box) return;
    const collapsed = box.classList.toggle('is-collapsed');
    promptToggle.textContent = collapsed ? '메모 보기' : '숨김';
    promptToggle.setAttribute('aria-label', collapsed ? '키워드 메모 보기' : '키워드 메모 숨기기');
  });

  // 테스트·가상 센서는 연습 시작(카운트다운 끝) 시각에 맞춰 시나리오를 처음부터
  for (const sensor of [app.sensors.audio, app.sensors.gaze]) if (sensor?.demo) sensor.reset(s.countdownEnd);
  if (app.sensors.audio?.demo || app.sensors.gaze?.demo) {
    const badgeEl = $('demo-badge');
    badgeEl.hidden = false;
    if (badgeEl.firstChild) badgeEl.firstChild.textContent = 'TEST';
  }

  const r = rateGaugeRange(app.settings);
  s.ui.rate = createGauge($('g-rate'), { ...r, lo: app.settings.rateMin, hi: app.settings.rateMax, left: '느림', right: '빠름' });
  s.ui.vol = createGauge($('g-vol'), { min: -UI.volumeGaugeDb, max: UI.volumeGaugeDb,
    lo: AUDIO.okRangeDb[0], hi: AUDIO.okRangeDb[1], left: '작음', right: '큼' });
  s.ui.time = createProgress($('pb-time'));

  const markBtn = top.querySelector('#mark-moment');
  const markMoment = () => {
    if (!s || s.phase !== 'live') {
      showToast('카운트다운이 끝난 뒤 시점을 표시할 수 있습니다.', 1800);
      return;
    }
    const at = Math.max(0, t());
    s.liveMarkers.push({ t: at, text: '답변 중 표시한 시점' });
    if (markBtn) markBtn.textContent = `시점 표시 (${s.liveMarkers.length})`;
    showToast(`${formatClock(at)} 시점을 표시했습니다.`, 1800);
  };
  markBtn?.addEventListener('click', markMoment);

  top.querySelector('#restart-answer')?.addEventListener('click', () => {
    if (!s || s.phase === 'done') return;
    const keepFocus = root.querySelector('.practice')?.classList.contains('focus-mode') ?? false;
    app.settings = { ...app.settings, focusMode: keepFocus };
    app.go('practice');
    showToast('처음부터 다시 시작합니다.', 1800);
  });

  top.querySelector('#end-answer').addEventListener('click', finish);
  // 데모 중에는 실제 카메라로 바로 넘어갈 수 있게
  top.querySelector('#real-camera')?.addEventListener('click', () => {
    app.demo = false;
    app.testMode = false;
    app.sensors = { audio: null, gaze: null };
    const url = new URL(location.href); url.searchParams.delete('demo'); url.searchParams.delete('test'); history.replaceState(null, '', url);
    if (s) s.phase = 'done';
    app.go('setup');
  });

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
    }
  };
  window.addEventListener('keydown', keyHandler);

  s.sketches.push(createWebcamSketch($('cam'), () => ({
    video: app.sensors.gaze?.video ?? null,
    landmarks: s.landmarks,
    status: 'idle', neutral: true, hideOverlay: root.querySelector('.practice').classList.contains('focus-mode'),
    head: s.gazeView?.head, eye: s.gazeView?.eye,
    grid: app.debug ? (s.gazeView?.grid ?? null) : undefined,
    demo: !!app.sensors.gaze?.demo,
  })));
  s.sketches.push(createSparkline($('spark'), () => ({
    points: s.hzHist, now: s.phase === 'live' ? t() : 0, windowSec: PITCH.windowSec,
    refHz: s.settings.calib.baseHz,
  })));

  raf = requestAnimationFrame(loop);
}

export function leave() {
  cancelAnimationFrame(raf);
  window.removeEventListener('keydown', keyHandler);
  s?.recording?.stop();
  s?.sketches.forEach((sk) => sk.remove());
  root.innerHTML = '';
  s = null;
}
