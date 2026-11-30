// 모션 공통 처리: 모션 감소 존중 · 같은 요소의 이전 애니메이션 취소(마지막 상태로 수렴) · 정리.
// 규칙: transform·opacity 만 움직이고, 상태 변경·장치 시작·녹화 시작은 애니메이션 완료를 기다리지 않습니다.
import { animate } from 'motion';

/** css/tokens.css 의 --dur-* 와 같은 값(초) */
export const DURATION = Object.freeze({ press: 0.14, select: 0.2, step: 0.26, dialog: 0.24 });
export const EASE = Object.freeze({ standard: [0.22, 1, 0.36, 1], exit: [0.4, 0, 1, 1] });

const running = new WeakMap();

export function prefersReducedMotion() {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * 요소에 짧은 전환을 적용합니다. 같은 요소에 새 전환이 오면 이전 것을 즉시 멈춰 빠른 연속 조작에도 마지막 상태로 수렴합니다.
 * 모션 감소 설정이면 아무것도 움직이지 않고 null 을 돌려줍니다(최종 상태는 CSS/DOM 이 이미 표현).
 */
export function play(el, keyframes, { duration = DURATION.select, ease = EASE.standard, delay = 0 } = {}) {
  if (!el) return null;
  stop(el);
  if (prefersReducedMotion()) return null;
  let controls;
  try {
    controls = animate(el, keyframes, { duration, ease, delay });
  } catch {
    return null;
  }
  running.set(el, controls);
  controls.finished?.then(() => { if (running.get(el) === controls) running.delete(el); }, () => {});
  return controls;
}

/** 진행 중인 전환을 멈추고 인라인 transform/opacity 를 지워 CSS 최종 상태로 돌려놓습니다. */
export function stop(el) {
  const prev = el && running.get(el);
  if (!prev) return;
  running.delete(el);
  try { prev.stop(); } catch { /* already stopped */ }
  el.style.removeProperty('transform');
  el.style.removeProperty('opacity');
}

/** 화면·단계 진입: 살짝 떠오르며 나타남 */
export const enterRise = (el, distance = 8) => play(el, { opacity: [0, 1], transform: [`translateY(${distance}px)`, 'translateY(0px)'] }, { duration: DURATION.step });
/** 탭·선택 패널 교체 */
export const enterFade = (el) => play(el, { opacity: [0, 1] }, { duration: DURATION.select });
