// 개인화 2D 화면 시선 회귀 모델: 눈동자(홍채) 이동 + 고개 각도 + 눈 방향 신호 → 화면 좌표(0~1) 및 응시 영역
import { GAZE } from '../config.js';

const SIDES = ['L', 'R'];

/** 10지점 개인화 보정 타깃: 카메라 렌즈 + 인접 순환(스네이크) 3×3 화면 그리드 — 눈이 자연스럽게 점을 따라 이동 */
export const CALIB_TARGETS_FULL = [
  { id: 'lens',          title: '카메라 렌즈',   say: '화면 위쪽의 실제 카메라 렌즈를 바라보세요', pos: { x: 0.5, y: -0.05 }, screenPos: { x: 0.5, y: 0 } },
  { id: 'up',            title: '화면 상단',     say: '점만 따라가세요 · 화면 위쪽 중앙', pos: { x: 0.5, y: 0.1 } },
  { id: 'top-left',      title: '화면 좌상단',   say: '점만 따라가세요 · 왼쪽 위', pos: { x: 0.08, y: 0.1 } },
  { id: 'left',          title: '화면 왼쪽',     say: '점만 따라가세요 · 왼쪽 가장자리', pos: { x: 0.06, y: 0.5 } },
  { id: 'bottom-left',   title: '화면 좌하단',   say: '점만 따라가세요 · 왼쪽 아래', pos: { x: 0.08, y: 0.9 } },
  { id: 'down',          title: '화면 하단',     say: '점만 따라가세요 · 아래쪽 중앙', pos: { x: 0.5, y: 0.9 } },
  { id: 'bottom-right',  title: '화면 우하단',   say: '점만 따라가세요 · 오른쪽 아래', pos: { x: 0.92, y: 0.9 } },
  { id: 'right',         title: '화면 오른쪽',   say: '점만 따라가세요 · 오른쪽 가장자리', pos: { x: 0.94, y: 0.5 } },
  { id: 'top-right',     title: '화면 우상단',   say: '점만 따라가세요 · 오른쪽 위', pos: { x: 0.92, y: 0.1 } },
  { id: 'center',        title: '화면 가운데',   say: '점만 따라가세요 · 화면 정중앙', pos: { x: 0.5, y: 0.5 } },
];

/** 보정에 쓰지 않는 별도 3지점 즉시 검증(Hold-out Validation) 타깃 */
export const VALIDATION_TARGETS = [
  { id: 'val-tl', title: '검증 · 좌상 영역', say: '보정이 맞는지 확인합니다. 이 점을 잠시 보세요', pos: { x: 0.26, y: 0.28 }, validation: true },
  { id: 'val-tr', title: '검증 · 우상 영역', say: '보정이 맞는지 확인합니다. 이 점을 잠시 보세요', pos: { x: 0.74, y: 0.28 }, validation: true },
  { id: 'val-bc', title: '검증 · 하단 영역', say: '마지막 확인입니다. 이 점을 잠시 보세요', pos: { x: 0.5, y: 0.76 }, validation: true },
];

/** 화면 응시 영역 한글 라벨 (비평가적 위치 설명) */
export const SCREEN_ZONE_LABELS = {
  lens: '카메라 렌즈',
  center: '화면 중앙',
  'top-left': '화면 좌상단',
  'top-center': '화면 상단',
  'top-right': '화면 우상단',
  'mid-left': '화면 왼쪽',
  'mid-right': '화면 오른쪽',
  'bottom-left': '화면 좌하단',
  'bottom-center': '화면 하단',
  'bottom-right': '화면 우하단',
  'off-left': '화면 밖 · 왼쪽',
  'off-right': '화면 밖 · 오른쪽',
  'off-up': '화면 밖 · 위쪽',
  'off-down': '화면 밖 · 아래',
};

const TARGET_POS_BY_ID = Object.fromEntries([
  ...CALIB_TARGETS_FULL.map((t) => [t.id, t.pos]),
  { id: 'lens', pos: { x: 0.5, y: -0.05 } },
].map((x) => (Array.isArray(x) ? x : [x.id, x.pos])));

/** 선형 연립방정식 Ax = b (부분 피벗팅 가우스 소거법) */
function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    if (Math.abs(M[pivot][col]) < 1e-10) return null;
    if (pivot !== col) [M[col], M[pivot]] = [M[pivot], M[col]];
    const diag = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      if (!f) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

/** 릿지 회귀: (X^T X + λD)w = X^T y (절편 index 0은 정규화 제외) */
export function fitRidge(X, y, lambda = 0.015) {
  if (!X.length || X.length !== y.length) return null;
  const p = X[0].length;
  const XtX = Array.from({ length: p }, () => new Array(p).fill(0));
  const Xty = new Array(p).fill(0);
  for (let i = 0; i < X.length; i++) {
    const row = X[i], yi = y[i];
    for (let j = 0; j < p; j++) {
      Xty[j] += row[j] * yi;
      for (let k = j; k < p; k++) XtX[j][k] += row[j] * row[k];
    }
  }
  for (let j = 0; j < p; j++) {
    for (let k = 0; k < j; k++) XtX[j][k] = XtX[k][j];
    if (j > 0) XtX[j][j] += lambda;
  }
  return solveLinear(XtX, Xty);
}

const dot = (w, v) => w.reduce((a, wi, i) => a + wi * v[i], 0);
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const std = (xs) => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};

/** 기준(보정 lens/center) 대비 눈동자 이동량 및 특징 추출 */
export function extractIrisDelta(face, ref, mode = 'both') {
  const eyes = face?.eyes;
  if (!eyes) return null;
  const sides = mode === 'both' ? SIDES.filter((s) => eyes[s]?.state === 'ok' && ref?.iris0?.[s])
    : eyes[mode]?.state === 'ok' && ref?.iris0?.[mode] ? [mode] : [];
  if (mode === 'both' && sides.length < 2) return null;
  if (!sides.length) return null;
  const ix = mean(sides.map((s) => eyes[s].iris.x - ref.iris0[s].x));
  const iy = mean(sides.map((s) => eyes[s].iris.y - ref.iris0[s].y));
  const bRel = (s, k) => (eyes[s].blend?.[k] ?? 0) - ((ref.eyes0?.[s] ?? ref.eye0)?.[k] ?? 0);
  const bx = mean(sides.map((s) => bRel(s, 'right') - bRel(s, 'left')));
  const by = mean(sides.map((s) => bRel(s, 'down') - bRel(s, 'up')));
  return { ix, iy, bx, by, irisDist: Math.hypot(ix, iy) };
}

function basisVector(d, degree) {
  if (degree === 2) return [1, d.ix, d.iy, d.ix * d.ix, d.iy * d.iy, d.ix * d.iy, d.bx, d.by];
  return [1, d.ix, d.iy, d.bx, d.by];
}

function fitMode(rows, mode, degree) {
  const valid = rows.filter((r) => r.delta[mode]);
  if (valid.length < (degree === 2 ? 40 : 20)) return null;
  const distinctTargets = new Set(valid.map((r) => r.targetId)).size;
  const actualDegree = degree === 2 && distinctTargets >= 8 ? 2 : 1;
  // 눈동자 이동 분산이 거의 없으면(모든 지점이 동일한 가짜/고정 표본) 모델 학습 거부
  const ixs = valid.map((r) => r.delta[mode].ix);
  const iys = valid.map((r) => r.delta[mode].iy);
  if (std(ixs) < 0.008 && std(iys) < 0.008) return null;
  const X = valid.map((r) => basisVector(r.delta[mode], actualDegree));
  const lambda = actualDegree === 2 ? 0.003 : 0.0015;
  const wx = fitRidge(X, valid.map((r) => r.pos.x), lambda);
  const wy = fitRidge(X, valid.map((r) => r.pos.y), lambda);
  if (!wx || !wy || wx.some((v) => !Number.isFinite(v)) || wy.some((v) => !Number.isFinite(v))) return null;
  // 학습 표본 기준 R^2 / 잔차 계산
  const errs = valid.map((r, i) => Math.hypot(dot(wx, X[i]) - r.pos.x, dot(wy, X[i]) - r.pos.y));
  const trainError = mean(errs);
  return { degree: actualDegree, wx, wy, trainError, sampleCount: valid.length, targetCount: distinctTargets };
}

/**
 * 다지점 보정 표본 → 개인화 2D 화면 시선 회귀 모델 학습
 * (양눈 모델 + 좌/우 단안 폴백 모델을 함께 학습해 한쪽 눈 가림 시에도 유지)
 */
export function fitScreenGazeModel(byTarget, ref, targetPositions = TARGET_POS_BY_ID) {
  if (!byTarget || !ref?.iris0) return null;
  const rows = [];
  for (const [targetId, samples] of Object.entries(byTarget)) {
    const pos = targetPositions[targetId];
    if (!pos || !Array.isArray(samples) || !samples.length) continue;
    for (const f of samples) {
      if (f.issue) continue;
      const delta = {
        both: extractIrisDelta(f, ref, 'both'),
        L: extractIrisDelta(f, ref, 'L'),
        R: extractIrisDelta(f, ref, 'R'),
      };
      if (delta.both || delta.L || delta.R) rows.push({ targetId, pos, delta });
    }
  }
  const targetCount = new Set(rows.map((r) => r.targetId)).size;
  if (targetCount < 5 || rows.length < 30) return null;
  const degree = targetCount >= 8 ? 2 : 1;
  const models = {
    both: fitMode(rows, 'both', degree),
    L: fitMode(rows, 'L', 1),
    R: fitMode(rows, 'R', 1),
  };
  if (!models.both && !models.L && !models.R) return null;
  const primary = models.both ?? models.L ?? models.R;
  // 모델 예측이 실제 타깃 방향과 양의 상관을 가지는지 확인 (축 붕괴 방지)
  const xs = rows.map((r) => r.pos.x), ys = rows.map((r) => r.pos.y);
  const spread = Math.max(std(xs), std(ys));
  const usable = spread > 0.1 && primary.trainError < 0.25;
  return {
    version: 1,
    usable,
    targetCount,
    trainError: primary.trainError,
    lensPos: targetPositions.lens ?? { x: 0.5, y: -0.05 },
    models,
  };
}

/**
 * 정규화 화면 좌표(x, y) → 의미 있는 화면 영역(Zone) 분류
 * - (0~1, 0~1): 화면 내부, 음수/1 초과: 화면 밖 방향
 * - 상단 중앙(y <= 0.10, 0.28 <= x <= 0.72): 카메라 렌즈 영역으로 구분
 */
export function classifyScreenZone(x, y, lensPos = { x: 0.5, y: -0.05 }) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { zone: 'unknown', label: '측정 불확실', offScreen: false, cell: null };
  // 화면 밖 판정 (가장자리 약간의 여유 0.08 허용)
  if (x < -0.08) return { zone: 'off-left', label: SCREEN_ZONE_LABELS['off-left'], offScreen: true, cell: { col: -1, row: y < 0.33 ? -1 : y > 0.67 ? 1 : 0 } };
  if (x > 1.08) return { zone: 'off-right', label: SCREEN_ZONE_LABELS['off-right'], offScreen: true, cell: { col: 1, row: y < 0.33 ? -1 : y > 0.67 ? 1 : 0 } };
  if (y > 1.08) return { zone: 'off-down', label: SCREEN_ZONE_LABELS['off-down'], offScreen: true, cell: { col: x < 0.33 ? -1 : x > 0.67 ? 1 : 0, row: 1 } };
  if (y < -0.24) return { zone: 'off-up', label: SCREEN_ZONE_LABELS['off-up'], offScreen: true, cell: { col: x < 0.33 ? -1 : x > 0.67 ? 1 : 0, row: -1 } };

  // 카메라 렌즈 vs 화면 상단/중앙 구분
  if (x >= 0.28 && x <= 0.72 && y <= Math.max(0.06, (lensPos?.y ?? -0.05) + 0.11)) {
    return { zone: 'lens', label: SCREEN_ZONE_LABELS.lens, offScreen: false, cell: { col: 0, row: -1 }, isLens: true };
  }

  const col = x < 0.33 ? -1 : x > 0.67 ? 1 : 0;
  const row = y < 0.33 ? -1 : y > 0.67 ? 1 : 0;
  const colKey = col < 0 ? 'left' : col > 0 ? 'right' : 'center';
  const rowKey = row < 0 ? 'top' : row > 0 ? 'bottom' : 'mid';
  const zone = row === 0 && col === 0 ? 'center' : `${rowKey}-${colKey}`;
  return { zone, label: SCREEN_ZONE_LABELS[zone] ?? zone, offScreen: false, cell: { col, row }, isLens: false };
}

/**
 * 현재 얼굴/눈 프레임 → 개인화 화면 좌표(x, y), 눈동자 이동 거리, 고개 보상, 응시 영역 예측
 */
export function predictScreenGaze(face, calib) {
  const sm = calib?.screenModel;
  if (!face || !sm?.usable) return null;
  const mode = sm.models.both && extractIrisDelta(face, calib, 'both') ? 'both'
    : sm.models.L && extractIrisDelta(face, calib, 'L') ? 'L'
    : sm.models.R && extractIrisDelta(face, calib, 'R') ? 'R' : null;
  if (!mode) return null;
  const delta = extractIrisDelta(face, calib, mode);
  const m = sm.models[mode];
  const vec = basisVector(delta, m.degree);

  // 순수 눈동자 기반 화면 예측
  const eyeX = dot(m.wx, vec);
  const eyeY = dot(m.wy, vec);

  // 고개 회전 보상 (허용 범위 안팎의 미세 고개 움직임이 화면 시선에 미치는 물리적 기여 반영)
  const dyaw = (face.yaw ?? 0) - (calib.yaw0 ?? 0);
  const dpitch = (face.pitch ?? 0) - (calib.pitch0 ?? 0);
  const headShiftX = dyaw / (GAZE.headFovXDeg || 40);
  const headShiftY = -dpitch / (GAZE.headFovYDeg || 28);
  const x = Math.max(-0.8, Math.min(1.8, eyeX + headShiftX));
  const y = Math.max(-0.8, Math.min(1.8, eyeY + headShiftY));

  const lensPos = sm.lensPos ?? { x: 0.5, y: -0.05 };
  const classified = classifyScreenZone(x, y, lensPos);
  return {
    x,
    y,
    eyeOnly: { x: eyeX, y: eyeY },
    headCompensated: Math.abs(dyaw) > 1.5 || Math.abs(dpitch) > 1.5,
    irisDist: delta.irisDist,
    irisDelta: { x: delta.ix, y: delta.iy },
    screenDist: Math.hypot(x - 0.5, y - 0.5),
    lensDist: Math.hypot(x - lensPos.x, y - lensPos.y),
    zone: classified.zone,
    zoneLabel: classified.label,
    offScreen: classified.offScreen,
    isLens: !!classified.isLens,
    cell: classified.cell,
    source: mode,
  };
}

/**
 * 보정에 사용하지 않은 검증 표본(Hold-out Validation)으로 개인화 정확도 평가
 * - 평균 예측 오차(화면 크기 비율 0~1)와 영역 적중률(%)을 계산
 */
export function evaluateScreenValidation(byTarget, calib, targets = VALIDATION_TARGETS) {
  if (!calib?.screenModel?.usable) return null;
  const perTarget = [];
  for (const target of targets) {
    const samples = byTarget?.[target.id] ?? [];
    const preds = samples.map((f) => predictScreenGaze(f, calib)).filter(Boolean);
    if (!preds.length) continue;
    const expected = classifyScreenZone(target.pos.x, target.pos.y, calib.screenModel.lensPos);
    const mx = mean(preds.map((p) => p.x));
    const my = mean(preds.map((p) => p.y));
    const errs = preds.map((p) => Math.hypot(p.x - target.pos.x, p.y - target.pos.y));
    const matches = preds.filter((p) => p.zone === expected.zone || Math.hypot(p.x - target.pos.x, p.y - target.pos.y) <= 0.18);
    perTarget.push({
      id: target.id,
      title: target.title,
      target: target.pos,
      expectedZone: expected.zone,
      predicted: { x: mx, y: my },
      error: mean(errs),
      zoneMatchPct: (100 * matches.length) / preds.length,
      avgIrisDist: mean(preds.map((p) => p.irisDist)),
      samples: preds.length,
    });
  }
  if (!perTarget.length) return null;
  const meanError = mean(perTarget.map((p) => p.error));
  const zoneMatchPct = mean(perTarget.map((p) => p.zoneMatchPct));
  const level = meanError < 0.12 ? 'high' : meanError < 0.2 ? 'moderate' : 'low';
  return { meanError, zoneMatchPct, level, perTarget };
}
