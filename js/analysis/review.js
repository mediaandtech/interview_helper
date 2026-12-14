// 관찰값만 계산합니다. 점수·등급·행동 권고를 생성하지 않습니다.
import { AUDIO, PRESETS, REVIEW } from '../config.js';
import { summarizeGaze, timedSlices } from './gaze-timeline.js';
import { GAZE_REASON_TEXT } from './gaze-logic.js';
import { semitoneStd } from './audio-math.js';

export function nearestSample(samples, t) {
  let lo = 0, hi = samples.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (samples[mid].t < t) lo = mid + 1; else hi = mid; }
  if (!lo) return samples[0] ?? null;
  if (lo === samples.length) return samples[lo - 1];
  return t - samples[lo - 1].t <= samples[lo].t - t ? samples[lo - 1] : samples[lo];
}

export function observedSegments(samples, classify) {
  const out = [];
  let run = null;
  const close = () => { if (run) out.push({ ...run, dur: run.end - run.start }); run = null; };
  for (const sample of samples) {
    const label = classify(sample);
    if (!label || (run && (run.label !== label || sample.t - run.end > 0.05))) close();
    if (label) {
      if (!run) run = { label, start: sample.t, end: sample.t };
      run.end = sample.end ?? sample.t + 0.1;
    }
  }
  close();
  return out;
}

/** 참고 범위와 비교한 단계: farBelow · slightBelow · in · slightAbove · farAbove (범위 끝에서 slight 까지는 '조금'). */
export function rangeLevel(v, lo, hi, slight) {
  if (v < lo) return v < lo - slight ? 'farBelow' : 'slightBelow';
  if (v > hi) return v > hi + slight ? 'farAbove' : 'slightAbove';
  return 'in';
}

/** 참고 범위 기준 시간 나눔(초). belowSec·aboveSec 는 조금+많이 합계. */
export function rangeShare(slices, key, lo, hi, slight) {
  const out = { totalSec: 0, inSec: 0, slightBelowSec: 0, farBelowSec: 0, slightAboveSec: 0, farAboveSec: 0 };
  for (const s of slices) {
    out.totalSec += s.weight;
    out[`${rangeLevel(s[key], lo, hi, slight)}Sec`] += s.weight;
  }
  return { ...out, belowSec: out.slightBelowSec + out.farBelowSec, aboveSec: out.slightAboveSec + out.farAboveSec };
}

const LEVEL_WORD = { rate: { slightBelow: '조금 느림', farBelow: '많이 느림', slightAbove: '조금 빠름', farAbove: '많이 빠름' },
  volume: { slightBelow: '조금 작음', farBelow: '많이 작음', slightAbove: '조금 큼', farAbove: '많이 큼' } };
export const levelWord = (kind, level) => LEVEL_WORD[kind][level] ?? '범위 안';

export function buildReview(samples, settings, elapsed) {
  const durationSec = Math.max(0, elapsed ?? (samples.at(-1)?.t ?? 0) + (samples.length ? 0.1 : 0));
  const gaze=summarizeGaze(samples,durationSec);
  const recorded=timedSlices(samples,durationSec);
  const spoken = recorded.filter(s => s.speaking && s.deltaDb != null);
  const rates = recorded.filter(s => s.rate != null);
  const pitched = recorded.filter(s => s.speaking && s.hz != null && s.hz > 0);
  const pitchHz = samples.filter(s => s.speaking && s.hz > 0).map(s => s.hz).sort((a, b) => a - b);
  const allHz = pitchHz.length ? pitchHz : samples.filter(s => s.hz > 0).map(s => s.hz).sort((a, b) => a - b);
  const pitchRefHz = allHz.length ? allHz[Math.floor(allHz.length / 2)] : null;
  const seconds=xs=>xs.reduce((a,s)=>a+s.weight,0);
  const weighted=(xs,key)=>seconds(xs)?xs.reduce((a,s)=>a+s[key]*s.weight,0)/seconds(xs):null;
  const avgDeltaDb=weighted(spoken,'deltaDb');
  const volumeStdDb=avgDeltaDb==null?null:Math.sqrt(spoken.reduce((a,s)=>a+(s.deltaDb-avgDeltaDb)**2*s.weight,0)/seconds(spoken));
  const [volMin, volMax] = [settings.volMin ?? AUDIO.okRangeDb[0], settings.volMax ?? AUDIO.okRangeDb[1]];
  const tag = (list, kind) => list.map(x => ({ ...x, kind }));
  const intervals = [
    ...tag(observedSegments(gaze.slices, s => s.frontal === false ? '정면 참고 범위 밖' : null), 'outOfRange'),
    ...tag(observedSegments(gaze.slices, s => s.gazeReason ? GAZE_REASON_TEXT[s.gazeReason]??s.gazeReason : s.faceMissing ? '얼굴 검출 안 됨' : null), 'unmeasured'),
    ...tag(observedSegments(recorded, s => { if (!s.speaking || s.deltaDb == null) return null; const l = rangeLevel(s.deltaDb, volMin, volMax, REVIEW.slightDb); return l === 'in' ? null : `음량 ${levelWord('volume', l)}`; }), 'outOfRange'),
    ...tag(observedSegments(recorded, s => { if (s.rate == null) return null; const l = rangeLevel(s.rate, settings.rateMin, settings.rateMax, REVIEW.slightRate); return l === 'in' ? null : `속도 ${levelWord('rate', l)}`; }), 'outOfRange'),
  ].filter(x => x.dur + 1e-8 >= 1).sort((a,b) => a.start-b.start);
  const inRangeIntervals = [
    ...tag(observedSegments(gaze.slices, s => s.frontal === true ? '정면 참고 범위 안' : null), 'inRange'),
    ...tag(observedSegments(recorded, s => { if (!s.speaking || s.deltaDb == null) return null; return rangeLevel(s.deltaDb, volMin, volMax, REVIEW.slightDb) === 'in' ? '음량 참고 범위 안' : null; }), 'inRange'),
    ...tag(observedSegments(recorded, s => { if (s.rate == null) return null; return rangeLevel(s.rate, settings.rateMin, settings.rateMax, REVIEW.slightRate) === 'in' ? '속도 참고 범위 안' : null; }), 'inRange'),
  ].filter(x => x.dur + 1e-8 >= 1).sort((a,b) => a.start-b.start);
  return {
    reviewVersion: REVIEW.reviewVersion,
    durationSec, intervals, inRangeIntervals,
    frontalPct:gaze.frontalPct,
    gazeTimeline:gaze.slices, gazeUnknownSec:gaze.unknownSec, gazeReasons:gaze.reasons, gazeComparison:gaze.comparison,
    gazeZones:gaze.zones, avgIrisDist:gaze.avgIrisDist,
    avgRate:weighted(rates,'rate'),
    avgDeltaDb, volumeStdDb,
    ranges: {
      rate: { lo: settings.rateMin, hi: settings.rateMax, ...rangeShare(rates, 'rate', settings.rateMin, settings.rateMax, REVIEW.slightRate) },
      volume: { lo: volMin, hi: volMax, ...rangeShare(spoken, 'deltaDb', volMin, volMax, REVIEW.slightDb) },
    },
    pitchSt: semitoneStd(pitchHz),
    pitchRefHz,
    pitchCoverageSec: seconds(pitched),
    faceCoverageSec:gaze.validSec,
    rateCoverageSec:seconds(rates),
    sampledSec:seconds(recorded),
    speakingSec:seconds(spoken),
  };
}

/** 주목 구간 라벨을 필터 카테고리(gaze | rate | volume)로 분류합니다. */
export function intervalCategory(label) {
  const s = String(label ?? '');
  if (s.includes('속도')) return 'rate';
  if (s.includes('음량')) return 'volume';
  return 'gaze';
}

/** 구간 항목 또는 라벨을 유형(outOfRange | unmeasured | inRange)으로 분류합니다. */
export function intervalKind(itemOrLabel) {
  if (itemOrLabel && typeof itemOrLabel === 'object' && itemOrLabel.kind) return itemOrLabel.kind;
  const s = String(itemOrLabel?.label ?? itemOrLabel ?? '');
  if (s.includes('참고 범위 안')) return 'inRange';
  if (s === '정면 참고 범위 밖' || s.includes('속도') || s.includes('음량')) return 'outOfRange';
  return 'unmeasured';
}

// ── 불러온 JSON 값 정리: 리포트 계산·표시가 읽는 필드만 기대한 형식으로 남깁니다 ──
const toNum = (v) => { if (v == null || v === '' || typeof v === 'boolean') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const toBool = (v) => (typeof v === 'boolean' ? v : null);
const toStr = (v, max = 80) => (typeof v === 'string' ? v.slice(0, max) : null);
const toObj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

function cleanPart(v) {
  const o = toObj(v);
  if (!o) return null;
  return { dir: toStr(o.dir), ok: toBool(o.ok) ?? false, frontal: toBool(o.frontal), source: toStr(o.source), method: toStr(o.method), yaw: toNum(o.yaw), pitch: toNum(o.pitch) };
}

function cleanScreen(v) {
  const o = toObj(v);
  if (!o || typeof o.zone !== 'string') return null;
  const cell = toObj(o.cell);
  return {
    zone: o.zone.slice(0, 40), zoneLabel: toStr(o.zoneLabel) ?? o.zone.slice(0, 40), x: toNum(o.x) ?? 0.5, y: toNum(o.y) ?? 0.5,
    isLens: o.isLens === true, irisDist: toNum(o.irisDist) ?? 0,
    cell: cell && toNum(cell.col) != null && toNum(cell.row) != null ? { col: toNum(cell.col), row: toNum(cell.row) } : null,
  };
}

function cleanGazeFrame(v) {
  const o = toObj(v);
  const t = toNum(o?.t);
  if (!o || t == null) return null;
  return {
    t, frontal: toBool(o.frontal), dir: toStr(o.dir), gazeReason: toStr(o.gazeReason),
    head: cleanPart(o.head), eye: cleanPart(o.eye), raw: cleanPart(o.raw), blend: cleanPart(o.blend), iris: cleanPart(o.iris),
    screen: cleanScreen(o.screen), irisDist: toNum(o.irisDist),
  };
}

function cleanSample(s) {
  const out = {
    t: Number(s.t), frontal: toBool(s.frontal), dir: toStr(s.dir), faceMissing: s.faceMissing === true, gazeReason: toStr(s.gazeReason),
    head: cleanPart(s.head), eye: cleanPart(s.eye), raw: cleanPart(s.raw),
    speaking: s.speaking === true, db: toNum(s.db), deltaDb: toNum(s.deltaDb), hz: toNum(s.hz), rate: toNum(s.rate),
  };
  const end = toNum(s.end);
  if (end != null) out.end = end;
  if (Array.isArray(s.gazeFrames)) out.gazeFrames = s.gazeFrames.map(cleanGazeFrame).filter(Boolean);
  return out;
}

function cleanCalib(v) {
  const c = toObj(v);
  if (!c) return {};
  const out = { ...c };
  out.kind = toStr(c.kind) ?? undefined;
  const val = toObj(c.validation);
  out.validation = val && toNum(val.meanError) != null && toNum(val.zoneMatchPct) != null
    ? { ...val, meanError: toNum(val.meanError), zoneMatchPct: toNum(val.zoneMatchPct) } : undefined;
  const model = toObj(c.screenModel);
  out.screenModel = model ? { ...model, usable: model.usable === true, targetCount: toNum(model.targetCount) ?? 0 } : undefined;
  return out;
}

/**
 * 내려받은 측정값·메모 JSON 문자열을 검증하고 리포트 세션 객체로 복원합니다.
 * 외부 전송 없이 로컬에서만 파싱하며, review 요약은 samples로부터 안전하게 재계산합니다.
 */
export function parseImportedReview(rawText) {
  try {
    return restoreImportedReview(rawText);
  } catch {
    // 정리 과정에서 예상하지 못한 값이 남아 있어도 화면을 멈추지 않고 안내만 합니다.
    return { ok: false, error: '리포트 JSON을 불러오지 못했습니다. 파일 내용이 손상되었을 수 있습니다.' };
  }
}

function restoreImportedReview(rawText) {
  let data;
  try {
    data = typeof rawText === 'string' ? JSON.parse(rawText) : rawText;
  } catch {
    return { ok: false, error: '올바른 JSON 형식이 아닙니다.' };
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.samples) || !data.settings || typeof data.settings !== 'object') {
    return { ok: false, error: '인터뷰 스튜디오 리포트 JSON 구조(samples, settings)가 아닙니다.' };
  }
  const samples = data.samples
    .filter((s) => s && typeof s === 'object' && Number.isFinite(Number(s.t)))
    .map(cleanSample)
    .sort((a, b) => a.t - b.t);
  const rawSet = data.settings;
  const settings = {
    presetKey: String(rawSet.presetKey || 'interview'),
    durationSec: Number.isFinite(Number(rawSet.durationSec)) ? Number(rawSet.durationSec) : 120,
    rateMin: Number.isFinite(Number(rawSet.rateMin)) ? Number(rawSet.rateMin) : PRESETS.interview.rateMin,
    rateMax: Number.isFinite(Number(rawSet.rateMax)) ? Number(rawSet.rateMax) : PRESETS.interview.rateMax,
    ...(Number.isFinite(Number(rawSet.volMin)) && Number.isFinite(Number(rawSet.volMax)) ? { volMin: Number(rawSet.volMin), volMax: Number(rawSet.volMax) } : {}),
    readRate: Number(rawSet.readRate) > 0 ? Number(rawSet.readRate) : null,
    gazeLimits: {
      yawDeg: Number.isFinite(Number(rawSet.gazeLimits?.yawDeg)) ? Number(rawSet.gazeLimits.yawDeg) : 15,
      pitchDeg: Number.isFinite(Number(rawSet.gazeLimits?.pitchDeg)) ? Number(rawSet.gazeLimits.pitchDeg) : 12,
    },
    eyeMethod: rawSet.eyeMethod === 'iris' ? 'iris' : 'blendshape',
    question: String(rawSet.question ?? '').slice(0, 1000),
    recordAnswer: !!rawSet.recordAnswer,
    focusMode: !!rawSet.focusMode,
    calib: cleanCalib(rawSet.calib),
  };
  const elapsed = Number.isFinite(Number(data.review?.durationSec)) ? Number(data.review.durationSec) : undefined;
  const review = buildReview(samples, settings, elapsed);
  const markers = Array.isArray(data.markers)
    ? data.markers
      .filter((m) => m && Number.isFinite(Number(m.t)) && typeof m.text === 'string' && m.text.trim())
      .map((m) => ({ t: Math.max(0, Math.min(review.durationSec, Number(m.t))), text: m.text.trim().slice(0, 500) }))
      .sort((a, b) => a.t - b.t)
    : [];
  const session = {
    // 같은 파일을 다시 불러와도 기록이 겹치지 않도록 항상 새 id 를 쓰고, 원래 id 는 sourceId 로 남깁니다.
    id: `import-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`}`,
    sourceId: typeof data.id === 'string' && data.id.trim() ? data.id.trim().slice(0, 100) : null,
    date: typeof data.date === 'string' && data.date.trim() ? data.date.trim() : new Date().toLocaleString('ko-KR'),
    settings,
    samples,
    review,
    demo: data.demo === true,
    testMode: data.testMode === true,
    imported: true,
    media: { blob: null, message: 'JSON 파일에서 불러온 기록입니다(녹화 영상 미포함).' },
    url: null,
    reflection: typeof data.reflection === 'string' ? data.reflection.slice(0, 10000) : '',
    nextFocus: typeof data.nextFocus === 'string' ? data.nextFocus.slice(0, 1000) : '',
    markers,
  };
  return { ok: true, session };
}
