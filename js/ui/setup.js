// ① 3단계 연습 준비 컨트롤러: 1. 연습 설정 → 2. 장치 확인 → 3. 시선 개인화 & 시작
// 장치·보정·세대(generation) 처리는 이 컨트롤러가 소유하고, 화면은 Preact(SetupScreen)가 저장소를 구독해 그립니다.
import { PRESETS, CALIB, GAZE, SCRIPT } from '../config.js';
import { calibrateVoice } from '../analysis/audio-math.js';
import { personalRateRange } from '../analysis/rate.js';
import { createWebcamSketch } from './webcam-sketch.js';
import { createDemoAudio, createDemoGaze, createTestAudio, createTestGaze, DEMO_CALIB } from '../sensors/demo.js';
import { frameFeature, computeBasicCalibration, calibrationCompatible } from '../analysis/calibration.js';
import { predictScreenGaze } from '../analysis/gaze-screen-model.js';
import { analyzeGaze } from '../analysis/gaze-logic.js';
import { saveGazeProfile, loadGazeProfile, clearGazeProfile, realignCalibration } from '../analysis/gaze-profile.js';
import { showPreciseCalibration } from './precise-calibration.js';
import { parseImportedReview } from '../analysis/review.js';
import { debugLine } from './app.js';
import { showToast } from './toast.js';
import { loadSavedScript, saveScript } from '../util/script-store.js';
import { confirmDialog } from './preact/components/Dialog.jsx';
import { h } from 'preact';
import { createStore } from './preact/store.js';
import { mountScreen } from './preact/bridges/mount.js';
import { SetupScreen, SetupActions } from './preact/screens/Setup.jsx';

export const MSG = {
  denied: '주소창 왼쪽 자물쇠 아이콘에서 카메라/마이크를 허용한 뒤 다시 시도해 주세요.',
  nodevice: '장치를 찾을 수 없어요. 연결 상태를 확인해 주세요.',
  busy: '다른 앱(Zoom, FaceTime 등)이나 다른 탭이 사용 중이에요. 그 앱을 닫고 다시 측정해 주세요.',
  model: '얼굴 인식 모델을 불러오지 못했어요. 페이지를 새로고침해 주세요.',
  error: '장치를 여는 중 문제가 생겼어요. 다시 시도해 주세요.',
  noFace: '얼굴이 화면 가운데 오도록 앉아 주세요.',
  noVoice: '목소리가 잘 들리지 않았어요. 조금 더 크게 다시 읽어 주세요.',
};

const EMPTY_CALIB = () => ({ yaw0: null, pitch0: 0, eye0: null, baseDb: null, baseHz: null });
const IDLE_STEPS = () => ({ face: { state: '', hint: '' }, voice: { state: '', hint: '' } });

let app, store, live, unmountMain, unmountActions, sketch, raf;
let ctl = null;            // 화면 수명 동안의 비반응 상태(보정값·랜드마크 등)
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

/** 센서 존재·보정값 등 비반응 상태가 바뀌었음을 화면에 알립니다. */
function refresh(patch = {}) {
  if (!store) return;
  store.set({ ...patch, rev: store.get().rev + 1 });
}

export function isReady() {
  const { audio, gaze } = app.sensors;
  const faceOk = !gaze || ctl.calib.yaw0 != null;
  const voiceOk = !audio || ctl.calib.baseDb != null;
  return ctl.tried && faceOk && voiceOk && !ctl.running;
}

/** 사용자가 정하거나 고른 범위는 준비 확인이 덮어쓰지 않습니다. */
const rangeLocked = () => ['custom', 'default', 'loaded'].includes(store.get().rangeSource);

/** 불러올 수 있는 이전 기록 설정(최신순, 데모 제외) */
function pastSettingsList() {
  return (app.reviewSessions ?? []).filter((x) => !x.demo && x.settings).slice().reverse()
    .map((x) => ({ id: String(x.id), label: `${x.settings.question || '제목 없는 연습'} · ${x.date}${x.testMode ? ' (테스트)' : ''}` }));
}

/** 저장된 설정 → 입력칸 값(원고·녹화 여부 제외 항목 포함) */
function formFromSettings(s, preset) {
  return {
    question: s?.question ?? '',
    durMin: String(Math.max(1, Math.round((s?.durationSec ?? 120) / 60))),
    rateMin: String(s?.rateMin ?? preset.rateMin),
    rateMax: String(s?.rateMax ?? preset.rateMax),
    volMin: String(s?.volMin ?? preset.volMin),
    volMax: String(s?.volMax ?? preset.volMax),
    gazeYaw: String(s?.gazeLimits?.yawDeg ?? GAZE.yawDeg),
    gazePitch: String(s?.gazeLimits?.pitchDeg ?? GAZE.pitchDeg),
    eyeMethod: s?.eyeMethod ?? 'blendshape',
    recordAnswer: s?.recordAnswer ?? false,
    focusMode: s?.focusMode ?? false,
  };
}

function readForm() {
  const f = store.get().form;
  const num = (v, fallback) => {
    if (v === '' || v == null) return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  const p = PRESETS[ctl.presetKey] ?? PRESETS.interview;
  const m = num(f.durMin, 2);
  const durationSec = Math.min(30 * 60, Math.max(60, m * 60));
  let rateMin = num(f.rateMin, p.rateMin), rateMax = num(f.rateMax, p.rateMax);
  if (rateMin > rateMax) [rateMin, rateMax] = [rateMax, rateMin];
  const gazeLimits = { yawDeg: Math.min(90, Math.max(1, num(f.gazeYaw, GAZE.yawDeg))), pitchDeg: Math.min(90, Math.max(1, num(f.gazePitch, GAZE.pitchDeg))) };
  rateMin = Math.max(1, Math.min(1000, rateMin)); rateMax = Math.max(rateMin, Math.min(1000, rateMax));
  let volMin = num(f.volMin, p.volMin), volMax = num(f.volMax, p.volMax);
  if (volMin > volMax) [volMin, volMax] = [volMax, volMin];
  volMin = Math.max(-30, Math.min(30, volMin)); volMax = Math.max(volMin, Math.min(30, volMax));
  return {
    presetKey: ctl.presetKey, durationSec, rateMin, rateMax, gazeLimits,
    volMin, volMax, readRate: ctl.readRate ?? null, rateScale: ctl.rateScale ?? null,
    eyeMethod: f.eyeMethod,
    question: String(f.question ?? '').trim(),
    script: String(f.script ?? '').trim().slice(0, SCRIPT.maxChars),
    scriptFollow: !!f.scriptFollow,
    recordAnswer: !!f.recordAnswer,
    focusMode: !!f.focusMode,
  };
}

/** 사용자가 고른 카메라·마이크(다른 화면에 다녀와도 유지) */
const deviceChoice = () => ({ camDeviceId: ctl.camDeviceId, micDeviceId: ctl.micDeviceId });

function setStep(name, state, hint = '') {
  const steps = { ...store.get().steps, [name]: { state, hint } };
  store.set({ steps });
}

function setWizardStep(stepNum) {
  const n = Math.max(1, Math.min(3, stepNum));
  if (n === 3 && !isReady()) return;
  store.set({ wizardStep: n });
  if (n === 2) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
}

function setPreciseStatus(text) { store.set({ preciseStatus: text }); }

async function refreshDeviceList() {
  if (!store || app?.testMode || !navigator.mediaDevices?.enumerateDevices) return;
  try {
    const list = await navigator.mediaDevices.enumerateDevices();
    if (!store) return;
    const pick = (kind, fallback) => list.filter((d) => d.kind === kind).map((d, i) => ({ id: d.deviceId, label: d.label || `${fallback} ${i + 1}` }));
    store.set({ devices: { cams: pick('videoinput', '카메라'), mics: pick('audioinput', '마이크') } });
  } catch { /* enumerateDevices blocked or unavailable */ }
}

/** 따로 고르지 않았으면 실제로 열린 트랙의 장치 id 를 선택값으로 맞춥니다(목록이 실제 장치를 보여 주도록). */
function syncDeviceIds() {
  const trackDevice = (stream) => stream?.getTracks?.()[0]?.getSettings?.().deviceId || '';
  if (!ctl.micDeviceId) ctl.micDeviceId = trackDevice(app.sensors.audio?.stream);
  if (!ctl.camDeviceId) ctl.camDeviceId = trackDevice(app.sensors.gaze?.video?.srcObject);
  store.set({ camDeviceId: ctl.camDeviceId, micDeviceId: ctl.micDeviceId });
}

function stopDemoSensors() {
  if (app.sensors.audio?.demo) app.sensors.audio = null;
  if (app.sensors.gaze?.demo) app.sensors.gaze = null;
}

function cancelOpening() {
  generation++;
  cancelFrames?.(); cancelFrames = null;
  for (const sensor of openingSensors) sensor.stop?.();
  openingSensors.clear();
}

function startQuickTest() {
  cancelOpening();
  for (const k of ['audio', 'gaze']) if (app.sensors[k] && !app.sensors[k].demo) app.sensors[k].stop();
  app.testMode = true;
  app.sensors = { audio: createDemoAudio(), gaze: createDemoGaze() };
  const form = readForm();
  app.settings = { ...form, ...deviceChoice(), calib: { ...DEMO_CALIB, gazeLimits: form.gazeLimits } };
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
    acquire(app.sensors.audio, () => app.services.startAudio({ deviceId: ctl.micDeviceId })),
    acquire(app.sensors.gaze, () => app.services.initGaze({ deviceId: ctl.camDeviceId })),
  ]);
  for (const r of [a, g]) if (r.status === 'fulfilled') openingSensors.delete(r.value);
  if (token !== generation) {
    for (const r of [a, g]) if (r.status === 'fulfilled') r.value.stop();
    return null;
  }
  app.sensors.audio = a.status === 'fulfilled' ? a.value : null;
  app.sensors.gaze = g.status === 'fulfilled' ? g.value : null;
  syncDeviceIds();
  refreshDeviceList();
  return { audioErr: a.status === 'rejected' ? a.reason : null, gazeErr: g.status === 'rejected' ? g.reason : null };
}

async function runCalibration() {
  if (ctl.running) return;
  ctl.running = true;
  const token = generation;
  const voice = { baseDb: ctl.calib.baseDb, baseHz: ctl.calib.baseHz };
  ctl.calib = { yaw0: null, pitch0: 0, eye0: null, ...voice };
  ctl.basicCalib = null;
  refresh({ calibBusy: true, calibLabel: '장치 켜는 중…', preciseStatus: '기본 보정 기준을 다시 측정 중입니다.', steps: IDLE_STEPS() });
  live.set({ progress: 0 });
  const opened = await openSensors(token);
  if (!opened || token !== generation || !store) return;
  const { audioErr, gazeErr } = opened;
  const { audio, gaze } = app.sensors;
  refresh();

  gaze?.setBase?.(null);
  const noise = [];
  if (gaze) {
    setStep('face', 'active', '');
    store.set({ calibLabel: '정면 측정 중…' });
    const features = [];
    await sleepFrames(CALIB.faceSec * 1000, (now, f) => {
      live.set({ progress: f });
      const d = gaze.detect(now);
      trackFrame(d);
      if (audio) { const db = audio.read(null).db; if (db != null) { noise.push(db); live.set({ micDb: db }); } }
      const feature = frameFeature(d); if (!feature.issue) features.push(feature);
    });
    if (token !== generation) return;
    const basic = computeBasicCalibration(features);
    if (basic) {
      Object.assign(ctl.calib, basic);
      ctl.basicCalib = structuredClone(ctl.calib);
      gaze.setBase?.(ctl.calib);
      setStep('face', 'done', '정면 위치를 기록했어요.');
    } else {
      Object.assign(ctl.calib, { yaw0: null });
      setStep('face', 'fail', MSG.noFace);
    }
  } else {
    setStep('face', 'fail', MSG[gazeErr] ?? MSG.error);
    if (audio) {
      store.set({ calibLabel: '주변 소음 측정 중…' });
      await sleepFrames(CALIB.faceSec * 1000, (now, f) => { live.set({ progress: f }); noise.push(audio.read(null).db); });
    }
  }

  if (token !== generation) return;
  // 정면 확인 직후 바로 목소리 확인으로 넘어가지 않도록 잠깐 쉬어 갑니다.
  if (gaze && audio && CALIB.gapSec > 0) {
    store.set({ calibLabel: '잠시 후 목소리 확인…' });
    await sleepFrames(CALIB.gapSec * 1000, (now) => { trackFrame(gaze.detect(now)); });
    if (token !== generation) return;
  }
  if (audio) {
    setStep('voice', 'active', '');
    live.set({ progress: 0 }); // 목소리 확인은 진행 막대를 처음부터 다시 채웁니다
    store.set({ calibLabel: '문장을 읽어 주세요…' });
    const frames = [];
    await sleepFrames(CALIB.readSec * 1000, (now, f) => {
      live.set({ progress: f });
      if (gaze) trackFrame(gaze.detect(now));
      const r = audio.read(null);
      live.set({ micDb: r.db });
      debugLine({ db: r.db, speaking: String(r.speaking), hz: r.hz ?? 0 });
      frames.push({ db: r.db, hz: r.hz, t: now });
    });
    if (token !== generation) return;
    const v = calibrateVoice(frames, noise.length ? median(noise) : null);
    if (v) {
      ctl.calib.baseDb = v.baseDb;
      ctl.calib.baseHz = v.baseHz;
      ctl.readRate = v.readRate ?? null;
      ctl.rateScale = v.rateScale ?? null;
      // 읽은 속도를 쟀으면 속도 참고 범위를 유형 범위 안에서 내 속도 쪽으로 맞춥니다(세부 기준에서 고칠 수 있음).
      store.set({ voiceInfo: { baseDb: v.baseDb, readRate: ctl.readRate } });
      const locked = rangeLocked();
      if (!locked) actions.useVoiceRanges();
      const f = store.get().form;
      setStep('voice', 'done', v.readRate
        ? `기준 음량 ${ctl.calib.baseDb.toFixed(0)} dB · 읽기 속도 약 ${Math.round(v.readRate)}음절/분 → 속도 참고 범위 ${f.rateMin}–${f.rateMax}${locked ? ' (정해 둔 범위 유지)' : ''}`
        : `기준 음량 ${ctl.calib.baseDb.toFixed(0)} dB`);
    } else {
      ctl.calib.baseDb = null;
      setStep('voice', 'fail', MSG.noVoice);
    }
  } else {
    setStep('voice', 'fail', MSG[audioErr] ?? MSG.error);
  }

  live.set({ progress: 1 });
  ctl.tried = true; ctl.running = false;
  if (ctl.calib.yaw0 != null) ctl.basicCalib = structuredClone(ctl.calib);
  const reused = calibrationCompatible(ctl.calib, ctl.savedPrecise);
  const aligned = !reused && ctl.calib.yaw0 != null ? realignCalibration(ctl.savedPrecise, ctl.calib) : null;
  if (reused) {
    ctl.calib = { ...ctl.savedPrecise, baseDb: ctl.calib.baseDb, baseHz: ctl.calib.baseHz };
    gaze?.setBase?.(ctl.calib);
  } else if (aligned) {
    ctl.calib = { ...aligned, baseDb: ctl.calib.baseDb, baseHz: ctl.calib.baseHz };
    gaze?.setBase?.(ctl.calib);
  }
  let preciseStatus = store.get().preciseStatus;
  if (ctl.calib.yaw0 != null) {
    const valNote = ctl.calib.validation ? ` (검증 오차 ${(ctl.calib.validation.meanError * 100).toFixed(1)}% · 적중 ${ctl.calib.validation.zoneMatchPct.toFixed(0)}%)` : '';
    preciseStatus = reused
      ? `이전 개인화 보정을 유지했습니다.${valNote}`
      : aligned
        ? `저장된 개인화 프로필을 현재 자세에 맞춰 자동 정렬·유지했습니다 (고개 ${aligned.realignShift.yaw >= 0 ? '+' : ''}${aligned.realignShift.yaw.toFixed(1)}°, 홍채 ${aligned.realignShift.iris.toFixed(3)} 보정).`
        : '기본 정면 기준을 기록했습니다. 원하면 10지점 시선 개인화 보정을 진행하거나 바로 모니터링을 시작하세요.';
  }
  refresh({ calibBusy: false, calibLabel: '다시 측정', preciseStatus });
}

async function runPrecise() {
  if (ctl.running || !app.sensors.gaze) return;
  store.set({ settingsOpen: false });
  const token = generation;
  ctl.running = true; refresh();
  const controller = new AbortController();
  preciseController = controller;
  const oldBase = ctl.calib;
  app.sensors.gaze.setBase?.(null);
  try {
    const result = await showPreciseCalibration(app.sensors.gaze, { signal: controller.signal, onFrame: (d) => { trackFrame(d); } });
    if (token !== generation) return;
    const usablePartial = result.calib?.quality === 'partial' && result.calib?.screenModel?.usable;
    if (result.cancelled) setPreciseStatus('정밀 보정을 취소했습니다. 이전 기준을 유지합니다.');
    else if (result.calib.quality !== 'ok' && !usablePartial) {
      setPreciseStatus(`보정 표본 또는 방향 구분이 부족합니다 (${(result.calib.missing ?? result.calib.weak).join(', ')}). 이전 기준을 유지합니다. 다시 시도할 수 있습니다.`);
    } else {
      const voice = { baseDb: ctl.calib.baseDb, baseHz: ctl.calib.baseHz };
      ctl.calib = { ...result.calib, ...voice }; ctl.savedPrecise = structuredClone(ctl.calib);
      if (store.get().saveProfile) { saveGazeProfile(ctl.calib); store.set({ hasStoredProfile: true }); }
      const val = ctl.calib.validation;
      const valSummary = val ? ` · 검증 오차 ${(val.meanError * 100).toFixed(1)}% · 영역 적중 ${val.zoneMatchPct.toFixed(0)}%` : '';
      const modelSummary = ctl.calib.screenModel?.usable ? `${ctl.calib.screenModel.targetCount}지점 개인화 화면 모델 적용` : '개인별 정밀 보정 완료';
      setPreciseStatus(`${modelSummary}${valSummary}. 아래 미니 맵에서 눈동자를 움직여 정확도를 바로 확인해 보세요.`);
    }
  } catch (err) {
    console.warn('[setup] precise calibration failed:', err);
    if (token === generation) setPreciseStatus('정밀 보정을 마치지 못했습니다. 이전 기준으로 다시 시도할 수 있습니다.');
  } finally {
    if (token === generation) {
      app.sensors.gaze?.setBase?.(ctl.calib ?? oldBase); ctl.running = false;
      refresh();
    }
    if (preciseController === controller) preciseController = null;
  }
}

function toggleTestMode() {
  app.testMode = !app.testMode;
  if (ctl.running) { cancelOpening(); ctl.running = false; }
  for (const k of ['audio', 'gaze']) { app.sensors[k]?.stop?.(); app.sensors[k] = null; }
  ctl.tried = false;
  ctl.landmarks = null; ctl.view = null;
  ctl.calib = EMPTY_CALIB();
  ctl.basicCalib = null;
  live.set({ progress: 0, micDb: null });
  refresh({ testMode: app.testMode, calibBusy: false, calibLabel: null, steps: IDLE_STEPS() });
  if (store.get().wizardStep === 3) setWizardStep(2);
}

function startMonitoring() {
  if (!isReady()) return;
  const c = ctl.calib;
  const form = readForm();
  app.settings = {
    ...form,
    ...deviceChoice(),
    calib: {
      ...c, gazeLimits: form.gazeLimits, eyeMethod: form.eyeMethod,
      baseDb: app.sensors.audio ? c.baseDb : null, baseHz: c.baseHz,
      yaw0: c.yaw0 ?? 0, pitch0: c.pitch0 ?? 0, eye0: c.eye0 ?? { down: 0, up: 0, left: 0, right: 0 },
    },
  };
  app.go('practice');
}

function changeDevice(kind, deviceId) {
  if (ctl.running) return;
  if (kind === 'cam') {
    ctl.camDeviceId = deviceId;
    app.sensors.gaze?.stop?.();
    app.sensors.gaze = null;
    ctl.calib.yaw0 = null;
  } else {
    ctl.micDeviceId = deviceId;
    app.sensors.audio?.stop?.();
    app.sensors.audio = null;
    ctl.calib.baseDb = null;
  }
  ctl.tried = false;
  ctl.landmarks = null; ctl.view = null;
  refresh({ camDeviceId: ctl.camDeviceId, micDeviceId: ctl.micDeviceId });
  runCalibration();
}

async function importJson(file) {
  if (!file) return;
  const text = await file.text().catch(() => null);
  const parsed = parseImportedReview(text);
  if (!parsed.ok) { showToast(parsed.error, 3200); return; }
  app.go('report', { importedSession: parsed.session });
}

function setSaveProfile(checked) {
  store.set({ saveProfile: checked });
  if (checked) {
    if (ctl.calib.kind === 'precise') {
      saveGazeProfile(ctl.calib);
      showToast('개인화 프로필을 이 브라우저에 저장했습니다.');
    }
  } else {
    clearGazeProfile();
    showToast('저장된 개인화 프로필을 해제했습니다.');
  }
  store.set({ hasStoredProfile: !!loadGazeProfile() });
}

async function deleteProfile() {
  const ok = await confirmDialog({
    title: '저장된 시선 프로필을 삭제할까요?',
    message: '브라우저에 저장된 10지점 개인화 프로필이 삭제됩니다.',
    confirmLabel: '프로필 삭제',
    variant: 'destructive',
  });
  if (!ok || !store) return;
  clearGazeProfile();
  store.set({ saveProfile: false, hasStoredProfile: false, preciseStatus: '브라우저에 저장된 개인화 프로필을 삭제했습니다.' });
  showToast('개인화 프로필을 삭제했습니다.');
}

function clearPrecise() {
  ctl.calib = structuredClone(ctl.basicCalib);
  ctl.savedPrecise = null;
  app.sensors.gaze?.setBase?.(ctl.calib);
  refresh({ preciseStatus: '기본 보정 기준으로 돌아왔습니다.' });
}

/** 뷰가 쓰는 동작 묶음 */
const actions = {
  setForm: (patch) => {
    store.set({ form: { ...store.get().form, ...patch } });
    if ('script' in patch) saveScript(patch.script);
  },
  /** 범위를 직접 고침: 이후 준비 확인이 범위를 덮어쓰지 않습니다. */
  setRange: (patch) => { store.set({ rangeSource: 'custom' }); actions.setForm(patch); },
  /** 준비 확인 때 잰 내 목소리 기준(속도는 유형 범위 안에서 내 읽기 속도 쪽, 음량은 유형 범위). 읽기 속도가 없으면 기본값과 같음. */
  useVoiceRanges: () => {
    const p = PRESETS[ctl.presetKey] ?? PRESETS.interview;
    const r = personalRateRange(p, ctl.readRate);
    store.set({ rangeSource: ctl.readRate ? 'voice' : 'preset' });
    actions.setForm({ rateMin: String(r.rateMin), rateMax: String(r.rateMax), volMin: String(p.volMin), volMax: String(p.volMax) });
  },
  /** 연구 기반 기본값(유형 범위 그대로). 고른 뒤에는 준비 확인을 다시 해도 바꾸지 않습니다. */
  useDefaultRanges: () => {
    const p = PRESETS[ctl.presetKey] ?? PRESETS.interview;
    store.set({ rangeSource: 'default' });
    actions.setForm({ rateMin: String(p.rateMin), rateMax: String(p.rateMax), volMin: String(p.volMin), volMax: String(p.volMax) });
  },
  loadPrevious: (id) => {
    const s = (app.reviewSessions ?? []).find((x) => String(x.id) === String(id))?.settings;
    if (!s) return;
    const p = PRESETS[s.presetKey] ?? PRESETS.interview;
    ctl.presetKey = PRESETS[s.presetKey] ? s.presetKey : 'interview';
    ctl.readRate = s.readRate ?? null;
    ctl.rateScale = s.rateScale ?? null;
    store.set({ formRev: store.get().formRev + 1, rangeSource: 'loaded' }); // 비제어 입력칸(질문)을 새 값으로 다시 그립니다
    actions.setForm(formFromSettings(s, p));
    showToast('이전 기록의 설정을 불러왔습니다. 준비 확인을 다시 해도 속도·음량 범위는 그대로 둡니다.', 3200);
  },
  goStep: setWizardStep,
  runCalibration, runPrecise, clearPrecise, startMonitoring, startQuickTest, toggleTestMode,
  changeDevice, importJson, setSaveProfile, deleteProfile,
  openSettings: () => store.set({ settingsOpen: true }),
  closeSettings: () => store.set({ settingsOpen: false }),
  openPrivacy: () => store.set({ privacyOpen: true }),
  closePrivacy: () => store.set({ privacyOpen: false }),
};

/** 뷰 모델: 화면에 보이는 문구·상태를 한곳에서 계산(기존 updateStart 규칙과 동일) */
export function viewModel() {
  const { audio, gaze } = app.sensors;
  const st = store.get();
  const faceOk = !gaze || ctl.calib.yaw0 != null;
  const voiceOk = !audio || ctl.calib.baseDb != null;
  const ready = isReady();
  const tried = ctl.tried, running = ctl.running, testMode = !!app.testMode;
  const camPrefix = gaze?.testMode ? '가상 카메라' : '카메라';
  const micPrefix = audio?.testMode ? '가상 마이크' : '마이크';
  let cam, mic;
  if (running) {
    cam = { state: gaze ? 'active' : 'idle', label: gaze ? `${camPrefix} 확인 중…` : `${camPrefix} 연결 중…` };
    mic = { state: audio ? 'active' : 'idle', label: audio ? `${micPrefix} 확인 중…` : `${micPrefix} 연결 중…` };
  } else if (!tried) {
    cam = { state: 'idle', label: testMode ? '가상 카메라' : '카메라' };
    mic = { state: 'idle', label: testMode ? '가상 마이크' : '마이크' };
  } else {
    cam = { state: gaze ? (faceOk ? 'ok' : 'warn') : 'off', label: gaze ? (faceOk ? (ctl.calib.kind === 'precise' ? '시선 개인화됨' : `${camPrefix} 준비됨`) : '정면 인식 실패') : '카메라 없음' };
    mic = { state: audio ? (voiceOk ? 'ok' : 'warn') : 'off', label: audio ? (voiceOk ? `${micPrefix} ${ctl.calib.baseDb.toFixed(0)} dB${ctl.readRate ? ` · 읽기 ${Math.round(ctl.readRate)}음절/분` : ''}` : '목소리 미감지') : '마이크 없음' };
  }
  const missing = [!gaze && '카메라', !audio && '마이크'].filter(Boolean);
  const startLabel = !tried ? '모니터링 시작' : missing.length ? `${missing.join('·')} 없이 모니터링 시작` : testMode ? '테스트 모드로 모니터링 시작' : '모니터링 시작';
  const startHint = running
    ? '장치를 확인하고 있습니다.'
    : !ready
      ? '먼저 2단계에서 카메라 · 마이크 확인을 마쳐 주세요.'
      : testMode
        ? '테스트 모드 준비가 끝났습니다. 시작하면 가상 데이터로 3초 후 측정을 시작합니다.'
        : '준비가 끝났습니다. 시작하면 3초 후 측정을 시작합니다.';
  const calibLabel = st.calibLabel ?? (testMode ? '가상 카메라 · 마이크 확인' : '카메라 · 마이크 확인');
  return {
    ready, running, tried, testMode, cam, mic, startLabel, startHint, calibLabel,
    hasGaze: !!gaze, hasAudio: !!audio,
    overlayPhase: running ? 'running' : !tried ? 'idle' : ready ? 'done' : 'issue',
    preciseDisabled: !gaze || ctl.calib.yaw0 == null || running || (gaze.demo && !gaze.testMode),
    preciseClearDisabled: !ctl.basicCalib || running || ctl.calib.kind !== 'precise',
    preciseClearHidden: ctl.calib.kind !== 'precise',
    verifyVisible: !!(ctl.calib.screenModel?.usable && gaze && (!gaze.demo || gaze.testMode)),
    quickStart2Hidden: !testMode || running || ready,
  };
}

export function enter(appRef, payload = {}) {
  generation++;
  app = appRef;
  const root = document.getElementById('screen-setup');
  const storedProfile = loadGazeProfile();
  const initialStep = payload?.step === 2 ? 2 : 1;
  const s = app.settings;
  const preset = PRESETS[s?.presetKey ?? 'interview'] ?? PRESETS.interview;
  ctl = {
    presetKey: s?.presetKey ?? 'interview',
    readRate: s?.readRate ?? null,
    rateScale: s?.rateScale ?? null,
    camDeviceId: s?.camDeviceId ?? '',
    micDeviceId: s?.micDeviceId ?? '',
    calib: EMPTY_CALIB(), basicCalib: null,
    tried: false, running: false, landmarks: null,
    savedPrecise: s?.calib?.kind === 'precise'
      ? structuredClone(s.calib)
      : storedProfile?.calib ? structuredClone(storedProfile.calib) : null,
  };
  const recentQuestions = [...new Set([
    ...(app.reviewSessions ?? []).map((x) => x.settings?.question?.trim()).filter(Boolean),
    ...(s?.question?.trim() ? [s.question.trim()] : []),
  ])];
  store = createStore({
    rev: 0,
    wizardStep: initialStep,
    testMode: !!app.testMode,
    recentQuestions,
    formRev: 0,
    rangeSource: 'preset', // preset(처음 값) · voice(내 목소리 기준) · default(기본값 선택) · custom(직접 수정) · loaded(이전 기록)
    voiceInfo: null,       // 준비 확인 결과 { baseDb, readRate }
    pastSettings: pastSettingsList(),
    form: {
      ...formFromSettings(s, preset),
      script: s?.script ?? loadSavedScript(), // 새로고침 뒤에도 이 브라우저에 저장한 원고를 불러옴
      scriptFollow: s?.scriptFollow ?? true, // 기본 켬(원고를 넣었을 때만 동작, 음성이 브라우저 음성 인식 서버로 전송됨)
    },
    steps: IDLE_STEPS(),
    calibBusy: false,
    calibLabel: null,
    preciseStatus: '기본 정면 기준이 준비되었습니다. 10지점 보정으로 화면 영역까지 정확히 인식할 수 있습니다.',
    devices: { cams: [], mics: [] },
    camDeviceId: ctl.camDeviceId,
    micDeviceId: ctl.micDeviceId,
    saveProfile: !!storedProfile,
    hasStoredProfile: !!storedProfile,
    settingsOpen: false,
    privacyOpen: false,
  });
  live = createStore({ progress: 0, micDb: null, verify: null });
  // 첫 화면이 열릴 때 저장된 기록을 아직 읽는 중일 수 있어, 다 읽으면 목록을 채웁니다.
  const ownStore = store;
  app.sessionsReady?.then(() => ownStore.set({ pastSettings: pastSettingsList() }));

  unmountMain = mountScreen(root, h(SetupScreen, { store, live, actions, vm: viewModel }));
  unmountActions = mountScreen(document.getElementById('topbar-right'), h(SetupActions, { store, actions }));

  // 좌측 레일로 시선 점검·리포트 이동 시 현재 입력값과 보정값을 보존
  app.onNavigate = (dest) => {
    if (!store) return;
    const form = readForm();
    if (dest === 'gazetest') {
      app.settings = { ...form, ...deviceChoice(), calib: ctl.calib.yaw0 != null ? { ...structuredClone(ctl.calib), gazeLimits: form.gazeLimits } : null };
    } else if (dest === 'report') {
      app.settings = { ...app.settings, ...form, ...deviceChoice() };
    }
  };

  if (app.demo && !app.demoAutoStarted) { app.demoAutoStarted = true; startQuickTest(); return; }

  refreshDeviceList();
  if (initialStep === 2) requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));

  sketch = createWebcamSketch(root.querySelector('#setup-preview'), () => {
    const g = app.sensors.gaze;
    const a = app.sensors.audio;
    const step = store?.get().wizardStep;
    if (!ctl.running) {
      if (a && step === 2) live.set({ micDb: a.read(null).db });
      if (g) {
        const d = g.detect(performance.now());
        trackFrame(d);
        if (step === 3 && ctl.calib.screenModel?.usable) {
          live.set({ verify: { screen: d.face ? predictScreenGaze(d.face, ctl.calib) : null } });
        }
      }
    }
    return {
      video: g?.video ?? null,
      landmarks: ctl.landmarks,
      head: ctl.view?.head, eye: ctl.view?.eye,
      status: 'idle',
      neutral: true,
      dir: 'front',
      demo: !!g?.demo,
      demoHint: g?.testMode ? '테스트 모드 · 가상 카메라로 동작 중입니다' : undefined,
    };
  });
}

/** 미리보기용: 얼굴 점과 함께 고개·눈 방향 판정을 기억해 방향 표시판으로 보여 줍니다(보정 전에는 카메라 정면 기준). */
function trackFrame(d) {
  ctl.landmarks = d?.landmarks ?? null;
  ctl.view = d?.face ? analyzeGaze(d.face, ctl.calib) : null;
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
  unmountActions?.(); unmountActions = null;
  unmountMain?.(); unmountMain = null;
  store = null; live = null; ctl = null;
}
