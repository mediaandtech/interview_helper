// 말하기 속도(음절/분): 최근 구간의 음량 봉우리 수로 추정합니다.
import { RATE, PERSONAL } from '../config.js';
import { createSyllableEstimator } from './syllables.js';

export function createRateTracker() {
  const est = []; // 추정 음절 시각(초)
  return {
    addEstimated(tSec) { est.push(tSec); },

    rate(tSec, speakingSecInWindow) {
      if (speakingSecInWindow < RATE.minSpeakingSecForRate) return null;
      // 말을 시작한 뒤부터 셉니다: 시작 전 침묵이 창에 섞여 처음 몇 초가 '느림'으로 나오지 않게.
      const span = Math.max(1, Math.min(RATE.windowSec, tSec - (est[0] ?? 0)));
      const n = est.filter((t) => t > tSec - span && t <= tSec).length;
      return (n * 60) / span;
    },
  };
}

/**
 * 준비 확인 때 읽은 문장으로 내 읽기 속도와 음절 추정 보정 배율을 구합니다.
 * - readRate: 문장 음절 수 ÷ 목소리가 난 구간(처음~끝, 쉼 포함) → 실제 읽기 속도(음절/분)
 * - rateScale: readRate ÷ 같은 구간을 음량 봉우리로 추정한 속도. 목소리·마이크마다 덜 세거나 더 세는 정도를 맞춥니다.
 * @param {{ db: number, t: number }[]} frames t: ms
 * @param {number} floor 이 dB 보다 크면 목소리로 봄
 * @param {number} syllables 읽은 문장의 음절 수
 */
export function readingRate(frames, floor, syllables) {
  const voiced = frames.filter((f) => f.db > floor);
  if (voiced.length < 2 || !syllables) return null;
  const sec = (voiced.at(-1).t - voiced[0].t) / 1000;
  if (sec < PERSONAL.minReadSec) return null;
  const est = createSyllableEstimator();
  const counted = frames.filter((f) => est.push(f.db, f.t, f.db > floor)).length;
  const scale = counted ? syllables / counted : null;
  const [lo, hi] = PERSONAL.rateScale;
  return { readRate: (syllables * 60) / sec, rateScale: scale >= lo && scale <= hi ? scale : null };
}

/** 한글 음절 수(문장 부호·띄어쓰기 제외) */
export const hangulSyllables = (text) => (String(text).match(/[가-힣]/g) || []).length;

/** 유형 범위 안에서 내 읽기 속도를 가운데에 둔 참고 범위. 읽기 속도가 없으면 유형 범위 그대로. */
export function personalRateRange({ rateMin, rateMax }, readRate) {
  if (!Number.isFinite(readRate)) return { rateMin, rateMax };
  const h = Math.min(PERSONAL.rateHalfWidth, (rateMax - rateMin) / 2);
  const c = Math.min(rateMax - h, Math.max(rateMin + h, readRate));
  return { rateMin: Math.round(c - h), rateMax: Math.round(c + h) };
}
