// 네 화면의 표현 계층 — 불필요·중복 UI 제거 + 3단계 스텝별 준비 흐름
import { formatClock } from '../util/time.js';
import { escapeHtml as esc } from '../util/html.js';
import { intervalCategory } from '../analysis/review.js';
import {
  button, card, field, switchField, segmented, checklist,
  metricCard, tabs, emptyState, modal, icon,
  iconButton, deviceChip, kpiPill, miniGazeMap, infoRow,
} from './components.js';

const valueText = (value, unit = '', digits = 0) => (value == null ? '측정 없음' : `${value.toFixed(digits)}${unit}`);

export function practiceView(settings) {
  const total = formatClock(settings.durationSec);
  return `<div class="practice answer self-review studio-screen ${settings.focusMode ? 'focus-mode' : ''}">
    <header class="live-bar">
      <div class="live-bar-left">
        <span class="badge rec-badge" data-variant="destructive" id="rec-badge" hidden>● REC</span>
        <h1 class="live-title">${esc(settings.question || '제목 없는 연습')}</h1>
      </div>
      <span id="record-state" class="live-status" role="status">3초 카운트다운 후 시작</span>
    </header>

    <div class="live-body">
      <div class="cam" id="cam" data-status="idle">
        <div class="gaze-head">
          <div class="gaze-pill" id="pill" data-status="idle">
            <span class="dot"></span>
            <span id="pill-text">측정 대기</span>
            <span class="cum" id="pill-cum" title="유효 시선 측정 시간 중 정면 참고 범위 비율">누적 —</span>
          </div>
        </div>
        <div class="countdown" id="countdown"></div>
        ${settings.promptNotes ? `<div class="lens-prompt" id="lens-prompt"><span class="lens-prompt-text">${esc(settings.promptNotes)}</span><button type="button" class="lens-prompt-toggle" id="toggle-prompt" aria-label="키워드 메모 숨기기">숨김</button></div>` : ''}
        <div class="angles" id="angles" hidden></div>
        <div class="demo-badge" id="demo-badge" hidden>DEMO<small id="demo-scene"></small></div>
        <p class="focus-note">집중 모드 · 측정은 계속 기록 중입니다</p>
      </div>

      <aside class="side metric-dock" aria-label="실시간 관찰 지표">
        <div class="dock-head">
          <span>실시간 관찰</span>
          ${iconButton({ iconName: 'close', label: '측정값 숨기기', id: 'close-metrics', size: 'md' })}
        </div>
        <div class="dock-list">
          ${metricCard({
            id: 'p-rate', title: '말하기 속도', numId: 'v-rate', stateId: 'l-rate',
            extraHtml: `<div id="g-rate"></div><div class="metric-foot"><span>참고 ${settings.rateMin}–${settings.rateMax} 음절/분</span><span id="n-rate" class="sr-only"></span></div>`,
          })}
          ${metricCard({
            id: 'p-vol', title: '목소리 크기', numId: 'v-vol', stateId: 'l-vol',
            extraHtml: '<div id="g-vol"></div>',
          })}
          ${metricCard({
            id: 'p-pitch', title: '음높이 변화', numId: 'v-pitch', stateId: 'l-pitch',
            extraHtml: '<div class="spark" id="spark"></div>',
          })}
          <div class="card metric gaze-metric">
            <div class="metric-head"><span class="metric-title">고개 · 눈 방향</span></div>
            <div class="gaze-parts">
              <span class="badge" id="part-head" data-ok="true">고개 <b>—</b></span>
              <span class="badge" id="part-eye" data-ok="true">눈 <b>—</b></span>
            </div>
            ${miniGazeMap({
              id: 'mini-gaze-map',
              lensId: 'mini-lens',
              gridId: 'mini-grid',
              dotId: 'mini-gaze-dot',
              zoneId: 'mini-gaze-zone',
              hidden: !settings.calib?.screenModel?.usable,
              zoneText: '측정 대기',
            })}
            <p id="gaze-quality" class="hint gaze-detail"></p>
          </div>
        </div>
      </aside>
    </div>

    <footer class="session-control">
      <div id="pb-time"></div>
      <div class="clock" id="p-time" data-status="idle">
        <span class="clock-label" id="t-time">남은 시간</span>
        <b id="v-time">${total}</b>
        <span class="clock-total">/ ${total}</span>
      </div>
      <div class="screen-actions-slot"></div>
    </footer>
  </div>`;
}

export function gazeView() {
  return `<div class="gtest studio-screen">
    <div class="gaze-workspace">
      <div class="cam" id="gt-cam"><span class="video-corner">GAZE CHECK / CAMERA</span></div>
      <aside class="gaze-panel" aria-label="시선 인식 점검 안내">
        <div class="gaze-panel-head">
          <span class="soft-tag" id="gt-count">별도 표본 점검</span>
          <h1 class="gt-title" id="gt-title">시선 인식 점검</h1>
          <p id="gt-say">렌즈·네 방향·눈 감김·가림을 차례로 확인해 기본 방식과 홍채 방식을 비교합니다. 점수나 통과 판정은 제공하지 않습니다.</p>
        </div>
        <div id="gt-progress"></div>
        <p id="gt-phase" role="status"></p>
        <div class="gt-now"><span>안정화 방향</span><b id="gt-now">—</b></div>
        <div class="gt-meta">
          <p class="hint" id="gt-raw">원시 방향: —</p>
          <p class="hint" id="gt-source"></p>
        </div>
        <div class="gt-start-actions">
          ${button({ label: '시선 점검 시작', id: 'gt-start' })}
          ${button({ label: '이 단계 건너뛰기', id: 'gt-skip', variant: 'outline', attrs: 'hidden' })}
        </div>
        <div id="gt-result" class="gt-result-box"></div>
        <details class="inspector-details">
          <summary>실시간 원시 신호 보기</summary>
          <pre class="gaze-values" id="gt-values">표본을 기다리고 있습니다.</pre>
        </details>
      </aside>
    </div>
  </div>`;
}
