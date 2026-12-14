// 선택적(opt-in) 로컬 개인화 시선 프로필 저장 및 빠른 자세 오프셋 재정렬
import { GAZE } from '../config.js';

// v3: 고개 좌우·위아래 부호와 눈 좌우 매핑을 바로잡았습니다. 잘못된 부호로 저장됐을 수 있는 v1·v2(ac9caf7) 정밀 보정은 다시 쓰지 않습니다.
export const PROFILE_STORAGE_KEY = 'interview-studio.gaze-profile.v3';
const SIDES = ['L', 'R'];

const MAX_REALIGN_HEAD_DEG = 12;
const MAX_REALIGN_SIZE_RATIO = 0.35;
const MAX_REALIGN_IRIS_SHIFT = 0.14;

/** 브라우저 로컬 저장소에 개인화 시선 프로필 보관 (외부 전송 없음) */
export function saveGazeProfile(calib, storage = globalThis.localStorage) {
  if (!storage || calib?.kind !== 'precise' || !calib.iris0) return false;
  try {
    const payload = {
      version: 1,
      savedAt: new Date().toISOString(),
      calib: {
        kind: calib.kind,
        quality: calib.quality,
        weak: calib.weak,
        irisWeak: calib.irisWeak,
        blendWeak: calib.blendWeak,
        yaw0: calib.yaw0,
        pitch0: calib.pitch0,
        size0: calib.size0,
        eye0: calib.eye0,
        eyes0: calib.eyes0,
        aperture: calib.aperture,
        lens: calib.lens,
        center: calib.center,
        iris0: calib.iris0,
        iris: calib.iris,
        blendBounds: calib.blendBounds,
        screenModel: calib.screenModel ?? null,
        validation: calib.validation ?? null,
        samples: calib.samples ?? null,
      },
    };
    storage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadGazeProfile(storage = globalThis.localStorage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.version !== 1 || parsed?.calib?.kind !== 'precise') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearGazeProfile(storage = globalThis.localStorage) {
  if (!storage) return;
  try { storage.removeItem(PROFILE_STORAGE_KEY); } catch { /* noop */ }
}

/**
 * 저장된 개인화 프로필을 현재 2초 기본 정면 측정(currentBasic)의 자세·홍채 오프셋에 맞춰 빠르게 재정렬합니다.
 * 자세 변화가 너무 크면(고개 ±12° 초과, 거리 35% 초과, 홍채 기준 0.14 초과) null을 반환해 재보정을 유도합니다.
 */
export function realignCalibration(savedPrecise, currentBasic) {
  if (!savedPrecise || savedPrecise.kind !== 'precise' || !currentBasic) return null;
  if (savedPrecise.quality === 'insufficient') return null;
  if (!Number.isFinite(currentBasic.yaw0) || !Number.isFinite(currentBasic.pitch0)) return null;

  const dYaw = currentBasic.yaw0 - (savedPrecise.yaw0 ?? 0);
  const dPitch = currentBasic.pitch0 - (savedPrecise.pitch0 ?? 0);
  if (Math.abs(dYaw) > MAX_REALIGN_HEAD_DEG || Math.abs(dPitch) > MAX_REALIGN_HEAD_DEG) return null;

  if (savedPrecise.size0 && currentBasic.size0) {
    if (Math.abs(currentBasic.size0 / savedPrecise.size0 - 1) > MAX_REALIGN_SIZE_RATIO) return null;
  }

  const sides = SIDES.filter((s) => currentBasic.iris0?.[s] && savedPrecise.iris0?.[s]);
  if (!sides.length) return null;
  const irisShifts = sides.map((s) => Math.hypot(
    currentBasic.iris0[s].x - savedPrecise.iris0[s].x,
    currentBasic.iris0[s].y - savedPrecise.iris0[s].y,
  ));
  const maxIrisShift = Math.max(...irisShifts);
  if (maxIrisShift > MAX_REALIGN_IRIS_SHIFT) return null;

  // 개인 홍채 경계 박스도 새 정면 오프셋만큼 평행 이동
  const shiftedIris = { weak: [...(savedPrecise.iris?.weak ?? [])] };
  for (const s of SIDES) {
    const oldModel = savedPrecise.iris?.[s];
    if (!oldModel) continue;
    const dx = currentBasic.iris0?.[s] && savedPrecise.iris0?.[s] ? currentBasic.iris0[s].x - savedPrecise.iris0[s].x : 0;
    const dy = currentBasic.iris0?.[s] && savedPrecise.iris0?.[s] ? currentBasic.iris0[s].y - savedPrecise.iris0[s].y : 0;
    shiftedIris[s] = {
      front: {
        xMin: oldModel.front.xMin + dx,
        xMax: oldModel.front.xMax + dx,
        yMin: oldModel.front.yMin + dy,
        yMax: oldModel.front.yMax + dy,
      },
      bound: {
        left: oldModel.bound.left + dx,
        right: oldModel.bound.right + dx,
        up: oldModel.bound.up + dy,
        down: oldModel.bound.down + dy,
      },
    };
  }

  // screenModel 은 iris0/eyes0/yaw0/pitch0 상대 차분을 입력으로 쓰므로 기준만 갱신하면 자동 정렬됨
  const aligned = {
    ...structuredClone(savedPrecise),
    yaw0: currentBasic.yaw0,
    pitch0: currentBasic.pitch0,
    size0: currentBasic.size0 ?? savedPrecise.size0,
    eye0: currentBasic.eye0 ?? savedPrecise.eye0,
    eyes0: Object.keys(currentBasic.eyes0 ?? {}).length ? currentBasic.eyes0 : savedPrecise.eyes0,
    aperture: Object.keys(currentBasic.aperture ?? {}).length ? currentBasic.aperture : savedPrecise.aperture,
    iris0: Object.keys(currentBasic.iris0 ?? {}).length ? currentBasic.iris0 : savedPrecise.iris0,
    iris: shiftedIris,
    baseDb: currentBasic.baseDb ?? savedPrecise.baseDb ?? null,
    baseHz: currentBasic.baseHz ?? savedPrecise.baseHz ?? null,
    realigned: true,
    realignShift: { yaw: dYaw, pitch: dPitch, iris: maxIrisShift },
  };
  return aligned;
}
