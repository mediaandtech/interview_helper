import { runPreciseCalibration, CALIB_ISSUE_TEXT, CALIB_TARGETS_FULL, VALIDATION_TARGETS } from '../analysis/calibration.js';

const RING_CIRCUMFERENCE = 2 * Math.PI * 22; // r = 22 → ~138.23

/** 외부 오디오 파일 없이 부드러운 완료·알림 신스 톤을 생성하는 로컬 오디오 헬퍼 */
function createAudioCues() {
  let ctx = null;
  let enabled = true;
  let voiceEnabled = false;
  let lastNudgeAt = 0;

  const ensureCtx = () => {
    if (!enabled || typeof AudioContext === 'undefined') return null;
    try {
      if (!ctx) ctx = new AudioContext();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    } catch {
      return null;
    }
  };

  const tone = (freq, startOffset, dur, gainPeak = 0.065, type = 'sine') => {
    const c = ensureCtx();
    if (!c) return;
    try {
      const now = c.currentTime + startOffset;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    } catch { /* noop */ }
  };

  const speak = (text) => {
    if (!voiceEnabled || typeof speechSynthesis === 'undefined') return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR';
      u.rate = 1.08;
      speechSynthesis.speak(u);
    } catch { /* noop */ }
  };

  return {
    setSound(on) { enabled = !!on; },
    setVoice(on) {
      voiceEnabled = !!on;
      if (!voiceEnabled && typeof speechSynthesis !== 'undefined') {
        try { speechSynthesis.cancel(); } catch { /* noop */ }
      }
    },
    isSoundOn: () => enabled,
    isVoiceOn: () => voiceEnabled,
    ding() { tone(660, 0, 0.11, 0.06); tone(880, 0.07, 0.14, 0.055); },
    complete() { tone(523.25, 0, 0.12, 0.06); tone(659.25, 0.09, 0.12, 0.06); tone(783.99, 0.18, 0.22, 0.065); },
    nudge(nowMs) {
      if (nowMs - lastNudgeAt < 1800) return;
      lastNudgeAt = nowMs;
      tone(270, 0, 0.09, 0.045, 'triangle');
    },
    speak,
    close() {
      if (typeof speechSynthesis !== 'undefined') {
        try { speechSynthesis.cancel(); } catch { /* noop */ }
      }
      if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
      ctx = null;
    },
  };
}

/** 타깃 위치에 따라 말풍선이 항상 화면 안쪽(중심 시야 근처)에 붙도록 방향 결정 */
function bubbleSide(px, py) {
  if (px > 0.72) return 'left';
  if (px < 0.28) return 'right';
  if (py > 0.72) return 'top';
  return 'bottom';
}

/** 10지점 개인화 보정 + 3지점 즉시 검증(온-타깃 원형 진행 링 + 점 옆 자동 라벨 + 효과음/음성 안내). */
export async function showPreciseCalibration(gaze, { signal, onFrame = () => {}, targets = CALIB_TARGETS_FULL, validationTargets = VALIDATION_TARGETS } = {}) {
  const controller = new AbortController();
  const cues = createAudioCues();
  let skipValidation = false;

  const dialog = document.createElement('dialog');
  dialog.className = 'precise-dialog';
  dialog.setAttribute('aria-labelledby', 'precise-heading');
  dialog.innerHTML = `<div class="calibration-board">
    <div class="calibration-target" id="calib-target" data-state="settling" data-side="bottom">
      <svg class="calib-ring" viewBox="0 0 56 56" aria-hidden="true">
        <circle class="calib-ring-bg" cx="28" cy="28" r="22"></circle>
        <circle class="calib-ring-fill" id="calib-ring-fill" cx="28" cy="28" r="22" stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}" stroke-dashoffset="${RING_CIRCUMFERENCE.toFixed(2)}"></circle>
      </svg>
      <span class="calib-core" aria-hidden="true"></span>
      <span class="calib-lens-arrow" id="calib-lens-arrow" hidden>▲ 위 카메라 렌즈</span>
      <div class="calib-bubble" id="calib-bubble">
        <strong id="precise-heading">개인화 시선 보정</strong>
        <span id="precise-issue">점만 따라가며 바라보세요</span>
      </div>
    </div>
    <div class="validation-cursor" id="val-cursor" hidden aria-hidden="true"></div>
    <p id="precise-say" class="sr-only" aria-live="polite"></p>
    <div class="calib-dock" id="calib-dock" data-pos="bottom">
      <span class="soft-tag" id="precise-phase-tag">개인화 보정</span>
      <progress id="precise-progress" class="dock-progress" max="1" value="0" aria-label="현재 지점 표본 수집"></progress>
      <span class="dock-hint" id="precise-live-zone">움직이는 점만 계속 바라보세요 · 완료 시 효과음이 울립니다</span>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" class="btn" data-variant="ghost" data-size="sm" id="precise-sound" aria-pressed="true">효과음 ON</button>
        <button type="button" class="btn" data-variant="ghost" data-size="sm" id="precise-voice" aria-pressed="false">음성 안내 OFF</button>
        <button type="button" class="btn" data-variant="outline" data-size="sm" id="precise-skip-val" hidden>검증 건너뛰기</button>
        <button type="button" class="btn" data-variant="outline" data-size="sm" id="precise-cancel">취소 (Esc)</button>
      </div>
    </div>
  </div>`;

  let cancelWait = null;
  const abort = () => { controller.abort(); cancelWait?.(); };
  signal?.addEventListener('abort', abort, { once: true });
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); abort(); });
  dialog.querySelector('#precise-cancel').onclick = abort;
  const skipBtn = dialog.querySelector('#precise-skip-val');
  skipBtn.onclick = () => { skipValidation = true; };

  const soundBtn = dialog.querySelector('#precise-sound');
  soundBtn.onclick = () => {
    const next = !cues.isSoundOn();
    cues.setSound(next);
    soundBtn.setAttribute('aria-pressed', String(next));
    soundBtn.textContent = next ? '효과음 ON' : '효과음 OFF';
    if (next) cues.ding();
  };
  const voiceBtn = dialog.querySelector('#precise-voice');
  voiceBtn.onclick = () => {
    const next = !cues.isVoiceOn();
    cues.setVoice(next);
    voiceBtn.setAttribute('aria-pressed', String(next));
    voiceBtn.textContent = next ? '음성 안내 ON' : '음성 안내 OFF';
    if (next) cues.speak('음성 안내를 켰습니다. 움직이는 점을 바라보세요.');
  };

  document.body.append(dialog);
  if (signal?.aborted) abort();
  if (!controller.signal.aborted) dialog.showModal();

  const nextFrame = () => new Promise((resolve) => {
    let id;
    const done = (now) => { cancelWait = null; resolve(now); };
    cancelWait = () => { cancelAnimationFrame(id); done(performance.now()); };
    id = requestAnimationFrame(done);
    if (controller.signal.aborted) cancelWait();
  });

  const targetEl = dialog.querySelector('#calib-target');
  const ringFill = dialog.querySelector('#calib-ring-fill');
  const lensArrow = dialog.querySelector('#calib-lens-arrow');
  const cursor = dialog.querySelector('#val-cursor');
  const phaseTag = dialog.querySelector('#precise-phase-tag');
  const liveZone = dialog.querySelector('#precise-live-zone');
  const headingEl = dialog.querySelector('#precise-heading');
  const issueEl = dialog.querySelector('#precise-issue');
  const sayEl = dialog.querySelector('#precise-say');
  const progressEl = dialog.querySelector('#precise-progress');
  const dockEl = dialog.querySelector('#calib-dock');

  let lastStartedKey = '';

  try {
    const result = await runPreciseCalibration({
      targets,
      validationTargets,
      signal: controller.signal,
      shouldSkipValidation: () => skipValidation,
      nextFrame,
      readFrame: (now) => { const d = gaze.detect(now); onFrame(d); return d; },
      onUpdate: (u) => {
        const isVal = u.phase === 'validate';
        const list = isVal ? validationTargets : targets;
        const i = list.findIndex((t) => t.id === u.target.id);
        dialog.dataset.target = u.target.id;
        dialog.dataset.phase = u.phase;

        const px = (u.target.screenPos ?? u.target.pos).x;
        const py = (u.target.screenPos ?? u.target.pos).y;
        const clampedX = Math.max(0.035, Math.min(0.965, px));
        const clampedY = Math.max(0.035, Math.min(0.955, py));

        targetEl.style.left = `${clampedX * 100}%`;
        targetEl.style.top = `${clampedY * 100}%`;
        targetEl.dataset.side = bubbleSide(clampedX, clampedY);
        targetEl.dataset.lens = String(u.target.id === 'lens');
        targetEl.dataset.state = u.state === 'done' ? 'done' : u.issue ? 'issue' : u.state;
        lensArrow.hidden = u.target.id !== 'lens';

        // 하단 지점(y > 0.72)을 볼 때는 하단 도크를 잠시 위쪽으로 옮겨 타깃과 겹치지 않게 함
        dockEl.dataset.pos = clampedY > 0.72 ? 'top' : 'bottom';

        // 원형 SVG 진행 링 업데이트
        const frac = Math.max(0, Math.min(1, u.progress ?? 0));
        ringFill.style.strokeDashoffset = (RING_CIRCUMFERENCE * (1 - frac)).toFixed(2);
        progressEl.value = frac;

        phaseTag.textContent = isVal ? '정확도 검증' : '개인화 보정';
        skipBtn.hidden = !isVal;
        headingEl.textContent = `${isVal ? '검증 ' : ''}${i + 1}/${list.length} · ${u.target.title}`;

        const startKey = `${u.phase}:${u.target.id}`;
        if (u.state === 'start' && startKey !== lastStartedKey) {
          lastStartedKey = startKey;
          const spoken = u.target.id === 'lens'
            ? '화면 위쪽의 카메라 렌즈를 바라보세요'
            : isVal && i === 0
              ? `정확도를 확인합니다. ${u.target.title} 점을 보세요`
              : `${u.target.title} 점을 보세요`;
          sayEl.textContent = spoken;
          cues.speak(spoken);
        }

        if (u.state === 'done') {
          cues.ding();
          issueEl.textContent = '✓ 완료 · 다음 점으로 이동';
        } else if (u.state === 'failed') {
          cues.nudge(performance.now());
          issueEl.textContent = `미완료 · ${CALIB_ISSUE_TEXT[u.issue] ?? u.issue}`;
        } else if (u.issue) {
          cues.nudge(performance.now());
          issueEl.textContent = CALIB_ISSUE_TEXT[u.issue] ?? u.issue;
        } else if (u.state === 'settling') {
          issueEl.textContent = u.target.id === 'lens' ? '렌즈를 그대로 보세요' : '시선을 점에 고정하세요';
        } else {
          issueEl.textContent = isVal && u.prediction ? `예측: ${u.prediction.zoneLabel}` : '유지하세요…';
        }

        if (isVal && u.prediction) {
          cursor.hidden = false;
          cursor.style.left = `${Math.max(0.02, Math.min(0.98, u.prediction.x)) * 100}%`;
          cursor.style.top = `${Math.max(0.02, Math.min(0.98, u.prediction.y)) * 100}%`;
          liveZone.textContent = `실시간 예측: ${u.prediction.zoneLabel} · 눈 이동 ${u.prediction.irisDist.toFixed(2)}`;
        } else {
          cursor.hidden = true;
          liveZone.textContent = '움직이는 점만 계속 바라보세요 · 완료 시 효과음이 울립니다';
        }
      },
    });
    if (!result.cancelled && result.calib?.quality !== 'insufficient') cues.complete();
    return result;
  } finally {
    cues.close();
    cancelWait?.();
    signal?.removeEventListener('abort', abort);
    dialog.close();
    dialog.remove();
  }
}
