import { setupView } from './views.js';
// ① 3단계 스텝별 연습 준비: 1. 연습 설정 → 2. 장치 확인 → 3. 시선 개인화 & 시작
import { PRESETS, CALIB, GAZE } from '../config.js';
import { calibrateVoice } from '../analysis/audio-math.js';
import { startAudio } from '../sensors/audio.js';
import { initGaze } from '../sensors/gaze.js';
import { createWebcamSketch } from './webcam-sketch.js';
import { createDemoAudio, createDemoGaze, createTestAudio, createTestGaze, DEMO_CALIB } from '../sensors/demo.js';
import { frameFeature, computeBasicCalibration, calibrationCompatible } from '../analysis/calibration.js';
import { predictScreenGaze } from '../analysis/gaze-screen-model.js';
import { saveGazeProfile, loadGazeProfile, clearGazeProfile, realignCalibration } from '../analysis/gaze-profile.js';
import { showPreciseCalibration } from './precise-calibration.js';
import { parseImportedReview } from '../analysis/review.js';
import { debugLine } from './app.js';
import { button, iconButton, icon, bindTabs, bindDialogs, confirmDialog, showToast } from './components.js';

const MSG = {
  denied: '주소창 왼쪽 자물쇠 아이콘에서 카메라/마이크를 허용한 뒤 다시 시도해 주세요.',
  nodevice: '장치를 찾을 수 없어요. 연결 상태를 확인해 주세요.',
  busy: '다른 앱(Zoom, FaceTime 등)이나 다른 탭이 사용 중이에요. 그 앱을 닫고 다시 측정해 주세요.',
  model: '얼굴 인식 모델을 불러오지 못했어요. 페이지를 새로고침해 주세요.',
  error: '장치를 여는 중 문제가 생겼어요. 다시 시도해 주세요.',
  noFace: '얼굴이 화면 가운데 오도록 앉아 주세요.',
  noVoice: '목소리가 잘 들리지 않았어요. 조금 더 크게 다시 읽어 주세요.',
};

let root, sketch, raf, app, state;
let generation = 0;
let cancelFrames = null;
let preciseController = null;
const openingSensors = new Set();

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const sleepFrames = (ms, onFrame) => new Promise((resolve) => {
  const t0 = performance.now();
  cancelFrames = () => { cancelAnimationFrame(raf); resolve(false); };
  const tick = (now) => {
    try { onFrame(now, (now - t0) / ms); } catch (err) { console.warn('[setup] frame skipped:', err); }
    if (now - t0 >= ms) { cancelFrames = null; resolve(true); } else raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
});

function template() { return setupView(state); }

/** 상단 바 오른쪽: 세부 기준(단일 통합) · 테스트 모드 토글 · 로컬 안내 아이콘 */
function topActions() {
  const on = !!app?.testMode;
  return `<button type="button" class="btn" id="open-settings" data-open-settings data-variant="ghost" data-size="sm">${icon('settings', 'sm')}<span>세부 기준</span></button>
    ${button({
      label: on ? '테스트 모드 ON' : '테스트 모드',
      id: 'test-mode-toggle',
      variant: 'outline',
      size: 'sm',
      attrs: `aria-pressed="${on}" data-active="${on}" title="카메라·마이크 없이 준비→개인화→모니터링→리포트 전체 흐름을 테스트합니다"`,
    })}
    ${iconButton({ iconName: 'info', label: '로컬 처리 및 보관 안내', id: 'open-privacy', size: 'md' })}`;
}

function readForm() {
  const num = (sel, fallback) => {
    const el = root.querySelector(sel);
    if (!el || el.value === '') return fallback;
    const v = Number(el.value);
    return Number.isFinite(v) ? v : fallback;
  };
  const p = PRESETS[state.presetKey] ?? PRESETS.interview;
  const m = num('#dur-m', 2);
  const durationSec = Math.min(30 * 60, Math.max(60, m * 60));
  let rateMin = num('#rate-min', p.rateMin), rateMax = num('#rate-max', p.rateMax);
  if (rateMin > rateMax) [rateMin, rateMax] = [rateMax, rateMin];
  const gazeLimits = { yawDeg: Math.min(90, Math.max(1, num('#gaze-yaw', GAZE.yawDeg))), pitchDeg: Math.min(90, Math.max(1, num('#gaze-pitch', GAZE.pitchDeg))) };
  rateMin = Math.max(1, Math.min(1000, rateMin)); rateMax = Math.max(rateMin, Math.min(1000, rateMax));
  return {
    presetKey: state.presetKey, durationSec, rateMin, rateMax, gazeLimits,
    eyeMethod: root.querySelector('#eye-method').value,
    question: root.querySelector('#question').value.trim(),
    promptNotes: (root.querySelector('#prompt-notes')?.value ?? '').trim(),
    recordAnswer: root.querySelector('#record-answer').checked,
    focusMode: root.querySelector('#focus-mode').checked,
  };
}

function syncDurationChips(minutes) {
  root.querySelectorAll('.segmented[data-name="duration-preset"] [role=tab]').forEach((t) => {
    const selected = t.dataset.value === String(minutes);
    t.setAttribute('aria-selected', String(selected));
    t.tabIndex = selected ? 0 : -1;
  });
}

function setStep(name, cls, hint = '') {
  const li = root.querySelector(`li[data-step="${name}"]`);
  li.className = cls;
  li.querySelector('.mark').textContent = cls === 'done' ? '✓' : cls === 'fail' ? '!' : name === 'face' ? '1' : '2';
  const hintEl = li.querySelector('.hint');
  if (cls === 'fail') hintEl.setAttribute('role', 'alert');
  else hintEl.removeAttribute('role');
  hintEl.textContent = hint;
}

function setChip(id, chipState, label) {
  const el = root.querySelector(`#${id}`);
  if (!el) return;
  el.dataset.state = chipState;
  const span = el.querySelector('span');
  if (span) span.textContent = label;
}

function setProgress(f) { root.querySelector('.progress > span').style.width = `${Math.round(f * 100)}%`; }

function isReady() {
  const { audio, gaze } = app.sensors;
  const faceOk = !gaze || state.calib.yaw0 != null;
  const voiceOk = !audio || state.calib.baseDb != null;
  return state.tried && faceOk && voiceOk && !state.running;
}

function setWizardStep(stepNum) {
  const n = Math.max(1, Math.min(3, stepNum));
  if (n === 3 && !isReady()) return;
  state.wizardStep = n;
  const container = root.querySelector('.setup');
  container.dataset.wizardStep = String(n);
  root.querySelectorAll('[data-panel]').forEach((el) => { el.hidden = Number(el.dataset.panel) !== n; });
  root.querySelectorAll('[data-step-jump]').forEach((btn) => {
    const k = Number(btn.dataset.stepJump);
    btn.setAttribute('aria-current', k === n ? 'step' : 'false');
    btn.dataset.done = String(k < n || (k === 2 && isReady()));
    btn.disabled = (k === 3 && !isReady()) || state.running;
  });
  if (n === 2) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  syncProfileUi();
}

function updateMiniVerify(screen) {
  const box = root?.querySelector('#setup-gaze-verify');
  if (!box || box.hidden) return;
  const lensEl = box.querySelector('#setup-mini-lens');
  const dot = box.querySelector('#setup-gaze-dot');
  const zoneEl = box.querySelector('#setup-gaze-zone');
  box.querySelectorAll('.mini-cell').forEach((c) => { c.dataset.active = 'false'; });
  if (!screen) {
    lensEl.dataset.active = 'false';
    dot.hidden = true;
    zoneEl.textContent = '시선 표본 대기 중';
    return;
  }
  lensEl.dataset.active = String(!!screen.isLens);
  if (!screen.isLens && screen.cell) {
    const active = box.querySelector(`.mini-cell[data-cell="${screen.cell.col},${screen.cell.row}"]`);
    if (active) active.dataset.active = 'true';
  }
  dot.hidden = false;
  dot.style.left = `${Math.max(4, Math.min(96, screen.x * 100))}%`;
  dot.style.top = `${Math.max(4, Math.min(96, screen.y * 100))}%`;
  zoneEl.textContent = `${screen.zoneLabel} · 눈 이동 ${screen.irisDist.toFixed(2)}`;
}

function syncProfileUi() {
  if (!root) return;
  const verify = root.querySelector('#setup-gaze-verify');
  const gaze = app.sensors.gaze;
  if (verify) verify.hidden = !(state.calib.screenModel?.usable && gaze && (!gaze.demo || gaze.testMode));
  const clearBtn = root.querySelector('#clear-profile');
  if (clearBtn) clearBtn.hidden = !loadGazeProfile();
  const clearPrecise = root.querySelector('#precise-clear');
  if (clearPrecise) clearPrecise.hidden = state.calib.kind !== 'precise';
}

function syncTestModeUi() {
  const on = !!app?.testMode;
  const toggle = document.getElementById('test-mode-toggle');
  if (toggle) {
    toggle.textContent = on ? '테스트 모드 ON' : '테스트 모드';
    toggle.setAttribute('aria-pressed', String(on));
    toggle.dataset.active = String(on);
  }
  const quick1 = root?.querySelector('#test-quick-start');
  if (quick1) quick1.hidden = !on;
  const foot1 = root?.querySelector('#step-1-foot');
  if (foot1) foot1.classList.toggle('wizard-foot-end', !on);
  const quick2 = root?.querySelector('#test-quick-start-2');
  if (quick2) quick2.hidden = !on || state.running || isReady();
  const calibBtn = root?.querySelector('#calib-run');
  if (calibBtn && !state.running && !state.tried) {
    calibBtn.textContent = on ? '가상 카메라 · 마이크 확인' : '카메라 · 마이크 확인';
  }
}

function updateMicMeter(db) {
  const box = root?.querySelector('#mic-meter');
  const fill = root?.querySelector('#mic-meter-fill');
  if (!box || !fill) return;
  const active = !!app.sensors.audio && db != null && Number.isFinite(db);
  box.hidden = !active;
  if (!active) return;
  // -60 dBFS ~ -12 dBFS 범위를 4% ~ 100%로 정규화
  const pct = Math.max(4, Math.min(100, Math.round(((db + 60) / 48) * 100)));
  fill.style.width = `${pct}%`;
}

async function refreshDeviceList() {
  if (!root || app?.testMode || !navigator.mediaDevices?.enumerateDevices) return;
  try {
    const list = await navigator.mediaDevices.enumerateDevices();
    if (!root) return;
    const cams = list.filter((d) => d.kind === 'videoinput');
    const mics = list.filter((d) => d.kind === 'audioinput');
    const fillSelect = (selId, wrapId, items, currentId, fallbackLabel) => {
      const sel = root.querySelector(`#${selId}`);
      const wrap = root.querySelector(`#${wrapId}`);
      if (!sel || !wrap) return false;
      if (items.length < 2) { wrap.hidden = true; return false; }
      sel.replaceChildren();
      items.forEach((d, idx) => {
        const opt = document.createElement('option');
        opt.value = d.deviceId;
        opt.textContent = d.label || `${fallbackLabel} ${idx + 1}`;
        sel.append(opt);
      });
      if (currentId && items.some((d) => d.deviceId === currentId)) sel.value = currentId;
      wrap.hidden = false;
      return true;
    };
    const hasCam = fillSelect('select-cam', 'wrap-select-cam', cams, state.camDeviceId, '카메라');
    const hasMic = fillSelect('select-mic', 'wrap-select-mic', mics, state.micDeviceId, '마이크');
    const box = root.querySelector('#device-selects');
    if (box) box.hidden = !(hasCam || hasMic);
  } catch { /* enumerateDevices blocked or unavailable */ }
}

function updateStart() {
  const btn = root.querySelector('#start');
  const start2Btn = root.querySelector('#start-from-step2');
  const calibBtn = root.querySelector('#calib-run');
  const next2Btn = root.querySelector('#step-next-2');
  const overlay = root.querySelector('#calib-overlay');
  const { audio, gaze } = app.sensors;
  root.querySelector('#precise-run').disabled = !gaze || state.calib.yaw0 == null || state.running || (gaze.demo && !gaze.testMode);
  root.querySelector('#precise-clear').disabled = !state.basicCalib || state.running || state.calib.kind !== 'precise';
  const faceOk = !gaze || state.calib.yaw0 != null;
  const voiceOk = !audio || state.calib.baseDb != null;
  const tried = state.tried;
  const ready = isReady();
  btn.disabled = !ready;
  root.querySelector('#setup-preview').dataset.ready = String(!!gaze);
  if (!audio) updateMicMeter(null);

  const camPrefix = gaze?.testMode ? '가상 카메라' : '카메라';
  const micPrefix = audio?.testMode ? '가상 마이크' : '마이크';
  if (state.running) {
    setChip('chip-cam', gaze ? 'active' : 'idle', gaze ? `${camPrefix} 확인 중…` : `${camPrefix} 연결 중…`);
    setChip('chip-mic', audio ? 'active' : 'idle', audio ? `${micPrefix} 확인 중…` : `${micPrefix} 연결 중…`);
  } else if (!tried) {
    setChip('chip-cam', 'idle', app?.testMode ? '가상 카메라' : '카메라');
    setChip('chip-mic', 'idle', app?.testMode ? '가상 마이크' : '마이크');
  } else {
    setChip('chip-cam', gaze ? (faceOk ? 'ok' : 'warn') : 'off', gaze ? (faceOk ? (state.calib.kind === 'precise' ? '시선 개인화됨' : `${camPrefix} 준비됨`) : '정면 인식 실패') : '카메라 없음');
    setChip('chip-mic', audio ? (voiceOk ? 'ok' : 'warn') : 'off', audio ? (voiceOk ? `${micPrefix} ${state.calib.baseDb.toFixed(0)} dB` : '목소리 미감지') : '마이크 없음');
  }

  if (overlay) {
    overlay.dataset.phase = state.running ? 'running' : !tried ? 'idle' : ready ? 'done' : 'issue';
  }
  if (next2Btn) next2Btn.hidden = !ready;
  if (start2Btn) start2Btn.hidden = !ready;
  if (ready) calibBtn.setAttribute('data-variant', 'outline');
  else calibBtn.removeAttribute('data-variant');

  root.querySelectorAll('[data-step-jump]').forEach((b) => {
    const k = Number(b.dataset.stepJump);
    b.disabled = (k === 3 && !ready) || state.running;
    b.dataset.done = String(k < state.wizardStep || (k === 2 && ready));
  });

  root.querySelector('#start-hint').textContent = state.running
    ? '장치를 확인하고 있습니다.'
    : !ready
      ? '먼저 2단계에서 카메라 · 마이크 확인을 마쳐 주세요.'
      : app?.testMode
        ? '테스트 모드 준비가 끝났습니다. 시작하면 가상 데이터로 3초 후 측정을 시작합니다.'
        : '준비가 끝났습니다. 시작하면 3초 후 측정을 시작합니다.';

  syncTestModeUi();
  if (!tried) {
    btn.textContent = '모니터링 시작';
    if (start2Btn) start2Btn.textContent = '모니터링 시작';
    syncProfileUi();
    return;
  }
  const missing = [!gaze && '카메라', !audio && '마이크'].filter(Boolean);
  const startLabel = missing.length ? `${missing.join('·')} 없이 모니터링 시작` : app?.testMode ? '테스트 모드로 모니터링 시작' : '모니터링 시작';
  btn.textContent = startLabel;
  if (start2Btn) start2Btn.textContent = startLabel;
  syncProfileUi();
}

function stopDemoSensors() {
  if (app.sensors.audio?.demo) app.sensors.audio = null;
  if (app.sensors.gaze?.demo) app.sensors.gaze = null;
}

function startQuickTest() {
  generation++;
  cancelFrames?.(); cancelFrames = null;
  for (const sensor of openingSensors) sensor.stop?.();
  openingSensors.clear();
  for (const k of ['audio', 'gaze']) if (app.sensors[k] && !app.sensors[k].demo) app.sensors[k].stop();
  app.testMode = true;
  app.sensors = { audio: createDemoAudio(), gaze: createDemoGaze() };
  const form = readForm();
  app.settings = { ...form, calib: { ...DEMO_CALIB, gazeLimits: form.gazeLimits } };
  app.go('practice');
}

async function openSensors(token) {
  if (app.testMode) {
    for (const k of ['audio', 'gaze']) {
      if (app.sensors[k] && !app.sensors[k].testMode) { app.sensors[k].stop?.(); app.sensors[k] = null; }
    }
    app.sensors.audio ??= createTestAudio();
    app.sensors.gaze ??= createTestGaze();
    app.sensors.audio.beginCalibration?.();
    return { audioErr: null, gazeErr: null };
  }
  stopDemoSensors();
  const acquire = async (existing, create) => {
    const sensor = existing ?? await create();
    if (token !== generation) { sensor.stop?.(); throw 'cancelled'; }
    openingSensors.add(sensor);
    return sensor;
  };
  const [a, g] = await Promise.allSettled([
    acquire(app.sensors.audio, () => startAudio({ deviceId: state.micDeviceId })),
    acquire(app.sensors.gaze, () => initGaze({ deviceId: state.camDeviceId })),
  ]);
  for (const r of [a, g]) if (r.status === 'fulfilled') openingSensors.delete(r.value);
  if (token !== generation) {
    for (const r of [a, g]) if (r.status === 'fulfilled') r.value.stop();
    return null;
  }
  app.sensors.audio = a.status === 'fulfilled' ? a.value : null;
  app.sensors.gaze = g.status === 'fulfilled' ? g.value : null;
  refreshDeviceList();
  return { audioErr: a.status === 'rejected' ? a.reason : null, gazeErr: g.status === 'rejected' ? g.reason : null };
}

async function runCalibration() {
  const btn = root.querySelector('#calib-run');
  state.running = true; btn.disabled = true; btn.setAttribute('aria-busy', 'true'); updateStart();
  btn.textContent = '장치 켜는 중…';
  const token = generation;
  const voice = { baseDb: state.calib.baseDb, baseHz: state.calib.baseHz };
  state.calib = { yaw0: null, pitch0: 0, eye0: null, ...voice };
  state.basicCalib = null;
  root.querySelector('#precise-status').textContent = '기본 보정 기준을 다시 측정 중입니다.';
  const opened = await openSensors(token);
  if (!opened || token !== generation || !root) return;
  const { audioErr, gazeErr } = opened;
  const { audio, gaze } = app.sensors;

  gaze?.setBase?.(null);
  const noise = [];
  if (gaze) {
    setStep('face', 'active', '');
    btn.textContent = '정면 측정 중…';
    const features = [];
    await sleepFrames(CALIB.faceSec * 1000, (now, f) => {
      setProgress(f * 0.33);
      const d = gaze.detect(now);
      state.landmarks = d.landmarks;
      if (audio) { const db = audio.read(null).db; if (db != null) { noise.push(db); updateMicMeter(db); } }
      const feature = frameFeature(d); if (!feature.issue) features.push(feature);
    });
    if (token !== generation) return;
    const basic = computeBasicCalibration(features);
    if (basic) {
      Object.assign(state.calib, basic);
      state.basicCalib = structuredClone(state.calib);
      gaze.setBase?.(state.calib);
      setStep('face', 'done', '정면 위치를 기록했어요.');
    } else {
      Object.assign(state.calib, { yaw0: null });
      setStep('face', 'fail', MSG.noFace);
    }
  } else {
    setStep('face', 'fail', MSG[gazeErr] ?? MSG.error);
    if (audio) {
      btn.textContent = '주변 소음 측정 중…';
      await sleepFrames(CALIB.faceSec * 1000, (now, f) => { setProgress(f * 0.33); noise.push(audio.read(null).db); });
    }
  }

  if (token !== generation) return;
  if (audio) {
    setStep('voice', 'active', '');
    btn.textContent = '문장을 읽어 주세요…';
    const frames = [];
    await sleepFrames(CALIB.readSec * 1000, (now, f) => {
      setProgress(0.33 + f * 0.67);
      if (gaze) state.landmarks = gaze.detect(now).landmarks;
      const r = audio.read(null);
      updateMicMeter(r.db);
      debugLine({ db: r.db, speaking: String(r.speaking), hz: r.hz ?? 0 });
      frames.push({ db: r.db, hz: r.hz });
    });
    if (token !== generation) return;
    const v = calibrateVoice(frames, noise.length ? median(noise) : null);
    if (v) {
      state.calib.baseDb = v.baseDb;
      state.calib.baseHz = v.baseHz;
      setStep('voice', 'done', `기준 음량 ${state.calib.baseDb.toFixed(0)} dB`);
    } else {
      state.calib.baseDb = null;
      setStep('voice', 'fail', MSG.noVoice);
    }
  } else {
    setStep('voice', 'fail', MSG[audioErr] ?? MSG.error);
  }

  setProgress(1);
  state.tried = true; state.running = false;
  if (state.calib.yaw0 != null) state.basicCalib = structuredClone(state.calib);
  const reused = calibrationCompatible(state.calib, state.savedPrecise);
  const aligned = !reused && state.calib.yaw0 != null ? realignCalibration(state.savedPrecise, state.calib) : null;
  if (reused) {
    state.calib = { ...state.savedPrecise, baseDb: state.calib.baseDb, baseHz: state.calib.baseHz };
    gaze?.setBase?.(state.calib);
  } else if (aligned) {
    state.calib = { ...aligned, baseDb: state.calib.baseDb, baseHz: state.calib.baseHz };
    gaze?.setBase?.(state.calib);
  }
  btn.disabled = false; btn.removeAttribute('aria-busy'); btn.textContent = '다시 측정';
  if (state.calib.yaw0 != null) {
    const valNote = state.calib.validation ? ` (검증 오차 ${(state.calib.validation.meanError * 100).toFixed(1)}% · 적중 ${state.calib.validation.zoneMatchPct.toFixed(0)}%)` : '';
    root.querySelector('#precise-status').textContent = reused
      ? `이전 개인화 보정을 유지했습니다.${valNote}`
      : aligned
        ? `저장된 개인화 프로필을 현재 자세에 맞춰 자동 정렬·유지했습니다 (고개 ${aligned.realignShift.yaw >= 0 ? '+' : ''}${aligned.realignShift.yaw.toFixed(1)}°, 홍채 ${aligned.realignShift.iris.toFixed(3)} 보정).`
        : '기본 정면 기준을 기록했습니다. 원하면 10지점 시선 개인화 보정을 진행하거나 바로 모니터링을 시작하세요.';
  }
  updateStart();
}

async function runPrecise() {
  if (state.running || !app.sensors.gaze) return;
  const settingsModal = root.querySelector('#setup-settings-modal');
  if (settingsModal?.open) settingsModal.close();
  const token = generation;
  state.running = true; root.querySelector('#calib-run').disabled = true; updateStart();
  const controller = new AbortController();
  preciseController = controller;
  const oldBase = state.calib;
  app.sensors.gaze.setBase?.(null);
  try {
    const result = await showPreciseCalibration(app.sensors.gaze, { signal: controller.signal, onFrame: (d) => { state.landmarks = d.landmarks; } });
    if (token !== generation) return;
    const status = root.querySelector('#precise-status');
    const usablePartial = result.calib?.quality === 'partial' && result.calib?.screenModel?.usable;
    if (result.cancelled) status.textContent = '정밀 보정을 취소했습니다. 이전 기준을 유지합니다.';
    else if (result.calib.quality !== 'ok' && !usablePartial) {
      status.textContent = `보정 표본 또는 방향 구분이 부족합니다 (${(result.calib.missing ?? result.calib.weak).join(', ')}). 이전 기준을 유지합니다. 다시 시도할 수 있습니다.`;
    } else {
      const voice = { baseDb: state.calib.baseDb, baseHz: state.calib.baseHz };
      state.calib = { ...result.calib, ...voice }; state.savedPrecise = structuredClone(state.calib);
      if (root.querySelector('#save-profile')?.checked) saveGazeProfile(state.calib);
      const val = state.calib.validation;
      const valSummary = val ? ` · 검증 오차 ${(val.meanError * 100).toFixed(1)}% · 영역 적중 ${val.zoneMatchPct.toFixed(0)}%` : '';
      const modelSummary = state.calib.screenModel?.usable ? `${state.calib.screenModel.targetCount}지점 개인화 화면 모델 적용` : '개인별 정밀 보정 완료';
      status.textContent = `${modelSummary}${valSummary}. 아래 미니 맵에서 눈동자를 움직여 정확도를 바로 확인해 보세요.`;
    }
  } catch (err) {
    console.warn('[setup] precise calibration failed:', err);
    if (token === generation) root.querySelector('#precise-status').textContent = '정밀 보정을 마치지 못했습니다. 이전 기준으로 다시 시도할 수 있습니다.';
  } finally {
    if (token === generation) {
      app.sensors.gaze?.setBase?.(state.calib ?? oldBase); state.running = false;
      root.querySelector('#calib-run').disabled = false; updateStart();
    }
    if (preciseController === controller) preciseController = null;
  }
}

export function enter(appRef, payload = {}) {
  generation++;
  app = appRef;
  root = document.getElementById('screen-setup');
  const storedProfile = loadGazeProfile();
  const initialStep = payload?.step === 2 ? 2 : 1;
  const recentQuestions = [...new Set([
    ...(app.reviewSessions ?? []).map((s) => s.settings?.question?.trim()).filter(Boolean),
    ...(app.settings?.question?.trim() ? [app.settings.question.trim()] : []),
  ])];
  state = {
    wizardStep: initialStep,
    presetKey: app.settings?.presetKey ?? 'interview',
    durationSec: app.settings?.durationSec ?? 120,
    camDeviceId: app.settings?.camDeviceId ?? '',
    micDeviceId: app.settings?.micDeviceId ?? '',
    promptNotes: app.settings?.promptNotes ?? '',
    recentQuestions,
    calib: { yaw0: null, pitch0: 0, eye0: null, baseDb: null, baseHz: null },
    tried: false, running: false, landmarks: null,
    savedPrecise: app.settings?.calib?.kind === 'precise'
      ? structuredClone(app.settings.calib)
      : storedProfile?.calib ? structuredClone(storedProfile.calib) : null,
  };
  root.innerHTML = template();
  document.getElementById('topbar-right').innerHTML = topActions();
  bindTabs(root);
  bindDialogs(root);

  const topRight = document.getElementById('topbar-right');
  [...root.querySelectorAll('[data-open-settings]'), ...topRight.querySelectorAll('[data-open-settings]')].forEach((b) => {
    b.onclick = () => root.querySelector('#setup-settings-modal').showModal();
  });
  topRight.querySelector('#open-privacy').onclick = () => root.querySelector('#privacy-modal').showModal();
  topRight.querySelector('#test-mode-toggle').addEventListener('click', () => {
    app.testMode = !app.testMode;
    if (state.running) {
      generation++;
      cancelFrames?.(); cancelFrames = null;
      for (const sensor of openingSensors) sensor.stop?.();
      openingSensors.clear();
      state.running = false;
      const calibBtn = root.querySelector('#calib-run');
      if (calibBtn) { calibBtn.disabled = false; calibBtn.removeAttribute('aria-busy'); }
    }
    for (const k of ['audio', 'gaze']) { app.sensors[k]?.stop?.(); app.sensors[k] = null; }
    state.tried = false;
    state.landmarks = null;
    state.calib = { yaw0: null, pitch0: 0, eye0: null, baseDb: null, baseHz: null };
    state.basicCalib = null;
    if (state.wizardStep === 3) setWizardStep(2);
    updateStart();
  });
  root.querySelector('#test-quick-start')?.addEventListener('click', startQuickTest);
  root.querySelector('#test-quick-start-2')?.addEventListener('click', startQuickTest);

  const saveCheck = root.querySelector('#save-profile');
  if (saveCheck) {
    saveCheck.checked = !!storedProfile;
    saveCheck.addEventListener('change', () => {
      if (saveCheck.checked) {
        if (state.calib.kind === 'precise') {
          saveGazeProfile(state.calib);
          showToast('개인화 프로필을 이 브라우저에 저장했습니다.');
        }
      } else {
        clearGazeProfile();
        showToast('저장된 개인화 프로필을 해제했습니다.');
      }
      syncProfileUi();
    });
  }
  const clearProfileBtn = root.querySelector('#clear-profile');
  if (clearProfileBtn) {
    clearProfileBtn.onclick = async () => {
      const ok = await confirmDialog({
        title: '저장된 시선 프로필을 삭제할까요?',
        message: '브라우저에 저장된 10지점 개인화 프로필이 삭제됩니다.',
        confirmLabel: '프로필 삭제',
        variant: 'destructive',
      });
      if (!ok || !root) return;
      clearGazeProfile();
      if (saveCheck) saveCheck.checked = false;
      root.querySelector('#precise-status').textContent = '브라우저에 저장된 개인화 프로필을 삭제했습니다.';
      showToast('개인화 프로필을 삭제했습니다.');
      syncProfileUi();
    };
  }

  const preset = PRESETS[state.presetKey] ?? PRESETS.interview;
  root.querySelector('#rate-min').value = app.settings?.rateMin ?? preset.rateMin;
  root.querySelector('#rate-max').value = app.settings?.rateMax ?? preset.rateMax;
  root.querySelector('#eye-method').value = app.settings?.eyeMethod ?? 'blendshape';
  root.querySelector('#precise-run').onclick = runPrecise;
  root.querySelector('#precise-clear').onclick = () => {
    state.calib = structuredClone(state.basicCalib);
    state.savedPrecise = null;
    app.sensors.gaze?.setBase?.(state.calib);
    root.querySelector('#precise-status').textContent = '기본 보정 기준으로 돌아왔습니다.';
    updateStart();
  };
  root.querySelector('#question').value = app.settings?.question ?? '';
  const promptEl = root.querySelector('#prompt-notes');
  if (promptEl) promptEl.value = app.settings?.promptNotes ?? '';
  const setupImportBtn = root.querySelector('#import-json-setup');
  const setupImportFile = root.querySelector('#setup-import-file');
  setupImportBtn?.addEventListener('click', () => setupImportFile?.click());
  setupImportFile?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text().catch(() => null);
    const parsed = parseImportedReview(text);
    if (!parsed.ok) { showToast(parsed.error, 3200); return; }
    app.go('report', { importedSession: parsed.session });
  });
  root.querySelector('#record-answer').checked = app.settings?.recordAnswer ?? false;
  root.querySelector('#focus-mode').checked = app.settings?.focusMode ?? false;
  root.querySelector('#gaze-yaw').value = app.settings?.gazeLimits?.yawDeg ?? GAZE.yawDeg;
  root.querySelector('#gaze-pitch').value = app.settings?.gazeLimits?.pitchDeg ?? GAZE.pitchDeg;
  const durMin = Math.max(1, Math.round((app.settings?.durationSec ?? 120) / 60));
  const durInput = root.querySelector('#dur-m');
  durInput.value = durMin;
  syncDurationChips(durMin);

  root.querySelector('.segmented[data-name="duration-preset"]')?.addEventListener('change', (e) => {
    durInput.value = e.detail.value;
    syncDurationChips(e.detail.value);
  });
  durInput.addEventListener('input', () => syncDurationChips(durInput.value));
  root.querySelector('#calib-run').addEventListener('click', runCalibration);

  // 스텝 전환 버튼 및 상단 스테퍼 연결
  root.querySelector('#step-next-1').onclick = () => setWizardStep(2);
  root.querySelector('#step-back-2').onclick = () => setWizardStep(1);
  root.querySelector('#step-next-2').onclick = () => setWizardStep(3);
  root.querySelector('#step-back-3').onclick = () => setWizardStep(2);
  root.querySelectorAll('[data-step-jump]').forEach((b) => {
    b.onclick = () => setWizardStep(Number(b.dataset.stepJump));
  });

  // 좌측 레일로 시선 점검·리포트 이동 시 현재 입력값과 보정값을 보존
  app.onNavigate = (dest) => {
    if (!root) return;
    const form = readForm();
    if (dest === 'gazetest') {
      app.settings = { ...form, calib: state.calib.yaw0 != null ? { ...structuredClone(state.calib), gazeLimits: form.gazeLimits } : null };
    } else if (dest === 'report') {
      app.settings = { ...app.settings, ...form };
    }
  };

  if (app.demo && !app.demoAutoStarted) { app.demoAutoStarted = true; startQuickTest(); return; }

  const startMonitoring = () => {
    if (!isReady()) return;
    const c = state.calib;
    const form = readForm();
    app.settings = {
      ...form,
      camDeviceId: state.camDeviceId,
      micDeviceId: state.micDeviceId,
      calib: {
        ...c, gazeLimits: form.gazeLimits, eyeMethod: form.eyeMethod,
        baseDb: app.sensors.audio ? c.baseDb : null, baseHz: c.baseHz,
        yaw0: c.yaw0 ?? 0, pitch0: c.pitch0 ?? 0, eye0: c.eye0 ?? { down: 0, up: 0, left: 0, right: 0 },
      },
    };
    app.go('practice');
  };
  root.querySelector('#start').addEventListener('click', startMonitoring);
  root.querySelector('#start-from-step2')?.addEventListener('click', startMonitoring);

  const onDeviceChange = (kind, deviceId) => {
    if (state.running) return;
    if (kind === 'cam') {
      state.camDeviceId = deviceId;
      app.sensors.gaze?.stop?.();
      app.sensors.gaze = null;
      state.calib.yaw0 = null;
    } else {
      state.micDeviceId = deviceId;
      app.sensors.audio?.stop?.();
      app.sensors.audio = null;
      state.calib.baseDb = null;
    }
    state.tried = false;
    state.landmarks = null;
    updateStart();
    runCalibration();
  };
  root.querySelector('#select-cam')?.addEventListener('change', (e) => onDeviceChange('cam', e.target.value));
  root.querySelector('#select-mic')?.addEventListener('change', (e) => onDeviceChange('mic', e.target.value));
  refreshDeviceList();

  setWizardStep(initialStep);
  updateStart();

  sketch = createWebcamSketch(root.querySelector('#setup-preview'), () => {
    const g = app.sensors.gaze;
    const a = app.sensors.audio;
    if (!state.running) {
      if (a && state.wizardStep === 2) updateMicMeter(a.read(null).db);
      if (g) {
        const d = g.detect(performance.now());
        state.landmarks = d.landmarks;
        if (state.wizardStep === 3 && state.calib.screenModel?.usable) {
          updateMiniVerify(d.face ? predictScreenGaze(d.face, state.calib) : null);
        }
      }
    }
    return {
      video: g?.video ?? null,
      landmarks: state.landmarks,
      status: 'idle',
      neutral: true,
      dir: 'front',
      demo: !!g?.demo,
      demoHint: g?.testMode ? '테스트 모드 · 가상 카메라로 동작 중입니다' : undefined,
    };
  });
}

export function leave(next) {
  generation++;
  app.onNavigate = null;
  preciseController?.abort();
  cancelFrames?.(); cancelFrames = null;
  for (const sensor of openingSensors) sensor.stop?.();
  openingSensors.clear();
  if (next !== 'practice') {
    for (const sensor of Object.values(app.sensors)) sensor?.stop?.();
    app.sensors = { audio: null, gaze: null };
  }
  cancelAnimationFrame(raf);
  sketch?.remove(); sketch = null;
  root.innerHTML = ''; root = null;
}
