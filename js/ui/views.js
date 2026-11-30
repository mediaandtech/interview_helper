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

export function setupView(state) {
  const durMin = Math.round((state.durationSec ?? 120) / 60);
  const durationChips = segmented({
    name: 'duration-preset',
    value: ['1', '2', '3', '5'].includes(String(durMin)) ? String(durMin) : '',
    options: [
      { value: '1', label: '1분' },
      { value: '2', label: '2분' },
      { value: '3', label: '3분' },
      { value: '5', label: '5분' },
    ],
  });

  const settingsModal = modal({
    id: 'setup-settings-modal',
    title: '측정 기준 세부 설정',
    bodyHtml: `<div class="flex flex-col gap-3.5">
      ${field({
        label: '말하기 속도 참고 범위 (음절/분)',
        controlHtml: '<div class="number-pair"><input class="input num" id="rate-min" type="number" step="10" aria-label="속도 최소"><span>–</span><input class="input num" id="rate-max" type="number" step="10" aria-label="속도 최대"></div>',
        hint: '화상 면접 기본값은 260–320 음절/분이며 평가 기준이 아닙니다.',
      })}
      <div class="h-px bg-border"></div>
      <div class="flex flex-col gap-3">
        <div>
          <span class="label">고급 · 실험 측정 기준</span>
          <p class="hint">일반 면접 연습에서는 기본값 그대로 사용하셔도 됩니다.</p>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${field({ label: '고개 좌우 허용 (±도)', forId: 'gaze-yaw', controlHtml: '<input class="input num" id="gaze-yaw" type="number" min="1" max="90">' })}
          ${field({ label: '고개 위아래 허용 (±도)', forId: 'gaze-pitch', controlHtml: '<input class="input num" id="gaze-pitch" type="number" min="1" max="90">' })}
        </div>
        ${field({
          label: '눈 방향 계산 방식 (실험)',
          forId: 'eye-method',
          controlHtml: '<select class="select" id="eye-method"><option value="blendshape">기본 눈 방향 신호</option><option value="iris">홍채 방식 · 실험</option></select>',
          hint: '10지점 시선 개인화 보정 시에는 방식과 무관하게 화면 영역 매핑이 동작합니다.',
        })}
      </div>
    </div>`,
    footerHtml: button({ label: '완료', variant: 'outline', size: 'sm', attrs: 'data-close-dialog' }),
  });

  const privacyModal = modal({
    id: 'privacy-modal',
    title: '로컬 처리 및 보관 안내',
    bodyHtml: `<ul class="info-list">
      <li><b>100% 브라우저 로컬 처리:</b> 영상·음성·메모는 외부 서버로 전송되지 않으며 외부 음성 인식도 사용하지 않습니다.</li>
      <li><b>임시 메모리 보관:</b> 실제 기록은 현재 탭 메모리에 최근 5개까지 유지되며, 새로고침하거나 탭을 닫으면 사라집니다.</li>
      <li><b>비평가 셀프 모니터:</b> 속도·음량·시선은 스스로 돌아보기 위한 참고 수치이며 점수나 합격을 평가하지 않습니다.</li>
    </ul>`,
    footerHtml: button({ label: '확인', variant: 'outline', size: 'sm', attrs: 'data-close-dialog' }),
  });

  const stepBtn = (num, label) => `<button type="button" class="stepper-item" data-step-jump="${num}"><span class="stepper-num">${num}</span><span>${label}</span></button>`;

  return `<div class="setup studio-screen" data-wizard-step="1">
    <nav class="wizard-stepper" aria-label="준비 단계">
      ${stepBtn(1, '연습 설정')}
      <span class="stepper-line" aria-hidden="true"></span>
      ${stepBtn(2, '장치 확인')}
      <span class="stepper-line" aria-hidden="true"></span>
      ${stepBtn(3, '시선 개인화 · 시작')}
    </nav>

    <div class="wizard-viewport">
      <!-- 1단계: 면접 연습 설정 (단일 집중 카드) -->
      <section class="wizard-card wizard-step-1" data-panel="1" aria-label="1단계: 연습 설정">
        <div class="wizard-head">
          <div class="wizard-head-row">
            <div>
              <h1 class="text-balance">면접 연습 준비</h1>
              <p class="hint">질문과 목표 시간만 정하고 바로 카메라·마이크를 확인합니다.</p>
            </div>
            ${button({ label: 'JSON 열기', id: 'import-json-setup', variant: 'ghost', size: 'sm', attrs: 'title="내려받은 리포트 JSON 파일을 다시 열어 봅니다"' })}
            <input type="file" id="setup-import-file" accept="application/json,.json" hidden>
          </div>
        </div>
        <div class="flex flex-col gap-3">
          ${field({
            label: '면접 질문 (선택)',
            forId: 'question',
            controlHtml: `<input class="input" id="question" type="text" maxlength="1000" list="recent-questions" placeholder="예: 지원 동기를 말씀해 주세요"><datalist id="recent-questions">${(state.recentQuestions ?? []).map((q) => `<option value="${esc(q)}"></option>`).join('')}</datalist>`,
            hint: '같은 질문으로 다시 연습하면 리포트에서 이전 답변과 나란히 비교할 수 있어요.',
          })}
          <details class="prompt-details" id="prompt-details"${state.promptNotes ? ' open' : ''}>
            <summary>렌즈 아래 키워드 메모 (선택)</summary>
            <textarea class="textarea prompt-textarea" id="prompt-notes" rows="2" maxlength="500" placeholder="답변 중 카메라 렌즈 아래 작게 띄울 핵심 키워드 (예: 결론 → 경험 → 수치)"></textarea>
          </details>
          ${field({
            label: '목표 답변 시간',
            controlHtml: `<div class="flex flex-wrap items-center gap-2.5"><div class="flex-1 min-w-[200px]">${durationChips}</div><label class="number-pair shrink-0"><input class="input num" id="dur-m" type="number" min="1" max="30" aria-label="목표 시간 분"><span>분</span></label></div>`,
          })}
          <div class="h-px bg-border"></div>
          <div class="setup-switches">
            ${switchField({ id: 'record-answer', label: '영상 · 음성 녹화', hint: '종료 후 녹화를 보며 복기합니다' })}
            ${switchField({ id: 'focus-mode', label: '답변에만 집중', hint: '말하는 동안 측정값을 숨깁니다' })}
          </div>
        </div>
        <footer class="wizard-foot wizard-foot-end" id="step-1-foot">
          ${button({ label: '바로 모니터링 체험', id: 'test-quick-start', variant: 'ghost', size: 'sm', attrs: 'hidden' })}
          ${button({ label: '다음: 장치 확인 →', id: 'step-next-1', size: 'lg' })}
        </footer>
      </section>

      <!-- 2단계: 카메라 · 마이크 확인 (Google Meet 스타일 단일 카메라 스테이지) -->
      <section class="wizard-stage wizard-step-2" data-panel="2" aria-label="2단계: 카메라 및 마이크 확인" hidden>
        <div class="preview-stage">
          <div class="preview" id="setup-preview"></div>
          <div class="preview-guide" aria-hidden="true">
            <span class="preview-guide-icon">${icon('camera', 'lg')}</span>
            <b>카메라 · 마이크 준비 확인</b>
            <p>브라우저 안에서만 측정하며 영상·음성은 외부로 전송되지 않습니다.</p>
            <div class="preview-guide-steps">
              <span>1. 정면 렌즈 응시 (2초)</span>
              <span>2. 평소 목소리 읽기 (4초)</span>
            </div>
          </div>
          <div class="calib-overlay" id="calib-overlay" data-phase="idle">
            <div class="calib-steps">
              ${checklist([
                { key: 'face', title: '카메라 렌즈를 정면으로 바라보세요 (2초)' },
                { key: 'voice', title: '평소 목소리로 문장을 읽어 주세요 (4초)', html: '<p class="quote">“안녕하세요, 지금부터 발표를 시작하겠습니다.”</p>' },
              ])}
              <div class="progress" role="progressbar" aria-label="준비 확인 진행"><span style="width:0%"></span></div>
            </div>
          </div>
        </div>
        <div class="device-bar">
          <div class="device-chips">
            ${deviceChip({ id: 'chip-cam', iconName: 'camera', label: '카메라' })}
            ${deviceChip({ id: 'chip-mic', iconName: 'mic', label: '마이크' })}
            <div class="mic-meter" id="mic-meter" aria-label="마이크 입력 크기" hidden><span class="mic-meter-fill" id="mic-meter-fill"></span></div>
          </div>
          <div class="device-bar-actions">
            ${button({ label: '← 설정', id: 'step-back-2', variant: 'ghost', size: 'sm' })}
            ${button({ label: '바로 모니터링 체험', id: 'test-quick-start-2', variant: 'ghost', size: 'sm', attrs: 'hidden' })}
            ${button({ label: '카메라 · 마이크 확인', id: 'calib-run' })}
            ${button({ label: '시선 개인화 (선택)', id: 'step-next-2', variant: 'outline', size: 'sm', attrs: 'hidden' })}
            ${button({ label: '모니터링 시작', id: 'start-from-step2', attrs: 'hidden' })}
          </div>
        </div>
        <div class="device-selects" id="device-selects" hidden>
          <label class="device-select-item" id="wrap-select-cam" hidden><span>카메라</span><select class="select device-select" id="select-cam" aria-label="카메라 장치 선택"></select></label>
          <label class="device-select-item" id="wrap-select-mic" hidden><span>마이크</span><select class="select device-select" id="select-mic" aria-label="마이크 장치 선택"></select></label>
        </div>
      </section>

      <!-- 3단계: 시선 개인화 & 시작 (선택적 개인화 + 실시간 미니맵 + 단일 시작 CTA) -->
      <section class="wizard-card wizard-step-3" data-panel="3" aria-label="3단계: 시선 개인화 및 시작" hidden>
        <div class="wizard-head">
          <h1>시선 개인화 및 시작</h1>
          <p class="hint" id="precise-status" role="status">기본 정면 기준이 준비되었습니다. 10지점 보정으로 화면 영역까지 정확히 인식할 수 있습니다.</p>
        </div>

        <div class="personalize-box">
          <div class="flex flex-wrap items-center gap-2">
            ${button({ label: '10지점 시선 개인화 보정', id: 'precise-run', variant: 'outline', attrs: 'disabled' })}
            ${button({ label: '기본 보정으로', id: 'precise-clear', variant: 'ghost', size: 'sm', attrs: 'disabled hidden' })}
          </div>
          ${miniGazeMap({
            id: 'setup-gaze-verify',
            className: 'verify-map',
            lensId: 'setup-mini-lens',
            gridId: 'setup-mini-grid',
            dotId: 'setup-gaze-dot',
            zoneId: 'setup-gaze-zone',
            hidden: true,
            metaLabel: '실시간 시선 확인',
            zoneText: '화면을 둘러보며 확인하세요',
          })}
          <div class="profile-row">
            <label class="profile-check"><input type="checkbox" id="save-profile"><span>이 브라우저에 개인화 프로필 저장 (선택)</span></label>
            ${button({ label: '저장 삭제', id: 'clear-profile', variant: 'ghost', size: 'sm', attrs: 'hidden' })}
          </div>
        </div>

        <p id="start-hint" class="hint" role="status">준비가 끝났습니다. 시작하면 3초 후 측정을 시작합니다.</p>
        <footer class="wizard-foot">
          ${button({ label: '← 장치 확인', id: 'step-back-3', variant: 'ghost' })}
          <button type="button" class="btn" id="start" data-size="lg" aria-describedby="start-hint" disabled>모니터링 시작</button>
        </footer>
      </section>
    </div>

    ${settingsModal}
    ${privacyModal}
  </div>`;
}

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

function videoPlayer(session) {
  return session.url
    ? `<div class="rd-video-frame"><video id="answer-player" controls playsinline preload="metadata" src="${esc(session.url)}" aria-label="현재 연습 녹화 재생"></video><div class="video-tools" role="group" aria-label="재생 속도"><span class="video-tools-label">재생 속도</span>${[0.75, 1, 1.25, 1.5].map((rate) => `<button type="button" class="speed-pill" data-playback-rate="${rate}" aria-pressed="${rate === 1}">${rate}×</button>`).join('')}</div></div>`
    : '';
}

export function reportView(session, allSessions = []) {
  const r = session.review;
  const kpis = [
    { label: '정면 범위 안', value: valueText(r.frontalPct, '%'), sub: `유효 시선 ${r.faceCoverageSec.toFixed(1)}초` },
    { label: '말하기 속도', value: valueText(r.avgRate), sub: '음절/분 · 추정 평균' },
    { label: '기준 대비 음량', value: valueText(r.avgDeltaDb, ' dB', 1), sub: `발화 ${r.speakingSec.toFixed(1)}초` },
    { label: '음량 변화 폭', value: valueText(r.volumeStdDb, ' dB', 1), sub: '발화 중 음량이 달라진 폭' },
    { label: '음높이 변화', value: valueText(r.pitchSt, ' 반음', 1), sub: '발화 중 분산 정도' },
  ];

  const zoneBreakdownHtml = r.gazeZones?.length
    ? `<div class="zone-breakdown"><div class="zone-breakdown-head"><b>화면 영역별 응시 분포</b><span>개인화 모델 기준</span></div>${r.gazeZones.slice(0, 6).map((z) => `<div class="zone-row"><span class="zone-name">${esc(z.label)}</span><div class="zone-bar-track"><span class="zone-bar-fill" style="width:${Math.min(100, Math.round(z.pct))}%"></span></div><span class="zone-val">${z.pct.toFixed(0)}% · ${z.sec.toFixed(1)}초</span></div>`).join('')}</div>`
    : '';

  const counts = { gaze: 0, rate: 0, volume: 0 };
  for (const it of r.intervals) counts[intervalCategory(it.label)]++;
  const filterDefs = [
    { key: 'all', label: `전체 (${r.intervals.length})` },
    ...(counts.gaze ? [{ key: 'gaze', label: `시선 (${counts.gaze})` }] : []),
    ...(counts.rate ? [{ key: 'rate', label: `속도 (${counts.rate})` }] : []),
    ...(counts.volume ? [{ key: 'volume', label: `음량 (${counts.volume})` }] : []),
  ];
  const filterHtml = r.intervals.length && filterDefs.length > 2
    ? `<div class="moment-filters" role="group" aria-label="주목 구간 필터">${filterDefs.map((f, i) => `<button type="button" class="filter-chip" data-filter-cat="${f.key}" aria-pressed="${i === 0}">${f.label}</button>`).join('')}</div>`
    : '';

  const momentsHtml = r.intervals.length
    ? `${filterHtml}<div class="rd-moment-list">${r.intervals.map((i, idx) => `<button type="button" class="moment-chip" data-seek="${i.start}" data-end="${i.end}" data-cat="${intervalCategory(i.label)}"><span class="moment-number">${String(idx + 1).padStart(2, '0')}</span><b>${formatClock(i.start)}</b><span class="moment-label">${esc(i.label)}</span><span class="moment-dur">${i.dur.toFixed(1)}초</span></button>`).join('')}</div>`
    : emptyState({ title: '표시할 구간이 없습니다.', text: '참고 범위 밖 구간이 없거나 측정 표본이 부족합니다.' });

  const sessionSwitcherHtml = allSessions.length > 1
    ? `<select class="select session-switcher" id="session-switcher" aria-label="보관한 기록 전환">${allSessions.slice().reverse().map((s) => `<option value="${esc(s.id)}"${s.id === session.id ? ' selected' : ''}>${esc(s.settings.question || '제목 없는 연습')} · ${esc(s.date)}</option>`).join('')}</select>`
    : '';

  const memoHtml = `<div class="memo-stack" id="memo">
    <div class="flex flex-col gap-2 print-memo-markers">
      <h3 class="print-section-title">시점별 메모</h3>
      <label class="label" for="marker-note">현재 시점에 메모 남기기</label>
      <div class="rd-note-input">
        <input class="input" type="text" id="marker-note" maxlength="500" placeholder="예: 이 부분에서 말이 빨라짐">
        ${button({ label: '추가', id: 'add-marker', size: 'sm' })}
      </div>
      <ul id="markers" class="markers"></ul>
    </div>
    <div class="h-px bg-border memo-sep"></div>
    <div class="flex flex-col gap-2 print-memo-all">
      <h3 class="print-section-title">전체 회고 메모</h3>
      <label class="label" for="reflection">전체 회고 · 잘한 점과 바꿔볼 점</label>
      <textarea class="textarea" id="reflection" rows="5" maxlength="10000" placeholder="녹화와 타임라인을 보며 스스로 느낀 점을 기록하세요.">${esc(session.reflection)}</textarea>
      <p class="hint" id="note-state" role="status">메모는 현재 탭에만 유지됩니다.</p>
    </div>
  </div>`;

  const compareHtml = `<div class="flex flex-col gap-2.5">
    ${card({
      id: 'comparison',
      className: 'comparison',
      title: '이전 기록과 비교',
      html: `${field({
        label: '같은 제목으로 기록한 세션',
        forId: 'previous-answer',
        controlHtml: '<select class="select" id="previous-answer"><option value="">비교할 기록 선택</option></select>',
      })}<div id="comparison-content"><p class="hint">같은 제목으로 다시 연습하면 이전 실제 기록과 나란히 비교할 수 있습니다.</p></div>`,
    })}
    ${card({
      className: 'rd-calibration-panel',
      title: '측정 기준',
      html: `${infoRow({ label: '보정 방식', value: session.settings.calib?.screenModel?.usable ? `개인화 ${session.settings.calib.screenModel.targetCount}지점 화면 모델` : session.settings.calib?.kind === 'precise' ? '개인별 정밀 보정' : '기본 정면 보정' })}
        ${session.settings.calib?.validation ? infoRow({ label: '보정 검증 결과', value: `오차 ${(session.settings.calib.validation.meanError * 100).toFixed(1)}% · 적중 ${session.settings.calib.validation.zoneMatchPct.toFixed(0)}%` }) : ''}
        ${r.avgIrisDist != null ? infoRow({ label: '평균 눈동자 이동', value: `${r.avgIrisDist.toFixed(3)} 눈너비` }) : ''}
        ${infoRow({ label: '눈 방향 계산', value: session.settings.eyeMethod === 'iris' ? '홍채 방식 · 실험' : '기본 눈 방향 신호' })}
        ${infoRow({ label: '고개 허용 범위', value: `±${session.settings.gazeLimits?.yawDeg ?? 15}° / ±${session.settings.gazeLimits?.pitchDeg ?? 12}°` })}
        ${infoRow({ label: '시선 미측정 · 공백', value: `${r.gazeUnknownSec.toFixed(1)}초` })}
        <p class="hint">수치는 답변의 점수나 합격 기준이 아닙니다. 영상과 함께 직접 판단하세요.</p>`,
    })}
  </div>`;

  return `<div class="report review rd-report studio-screen">
    <div class="print-doc-header"><span>인터뷰 스튜디오 · 셀프 모니터링 리포트</span><span>100% 로컬 분석 · 점수/평가 없음</span></div>
    <section class="report-strip" aria-label="세션 요약">
      <div class="report-strip-meta">
        <div class="strip-title-row">
          <span class="soft-tag">${session.imported ? 'IMPORTED' : session.testMode || session.demo ? 'TEST' : 'SESSION'}</span>
          <h1>${esc(session.settings.question || '제목 없는 연습')}</h1>
        </div>
        <div class="strip-sub-row">
          <p class="strip-date">${esc(session.date)} · 총 ${formatClock(r.durationSec)}</p>
          ${sessionSwitcherHtml}
        </div>
      </div>
      <div class="report-kpi-row">
        ${kpis.map((k) => kpiPill(k)).join('')}
      </div>
    </section>

    <div class="report-workspace">
      <section class="report-stage-col" aria-label="녹화 재생 및 타임라인">
        ${videoPlayer(session)}
        <div class="rd-timeline-panel">
          <div class="timeline-head">
            <div class="rd-chart-legend">
              <strong class="print-section-title">시간별 목소리와 시선</strong>
              <span><i class="legend-in"></i>참고 범위 안</span>
              <span><i class="legend-out"></i>범위 밖</span>
              <span><i class="legend-none"></i>미측정</span>
            </div>
            <output class="timeline-clock" id="review-clock">00:00</output>
          </div>
          <div class="chart" id="report-chart" role="img" aria-label="시선·고개·눈·속도·음량·음높이 그래프. 클릭하거나 아래 슬라이더로 위치를 선택할 수 있습니다."></div>
          <div class="scrub">
            <label class="sr-only" for="review-time">확인할 위치</label>
            <input id="review-time" class="input" type="range" min="0" max="${r.durationSec}" step="0.1" value="0">
          </div>
          <div class="timeline-foot">
            <p class="sample-description" id="sample-description"></p>
            <p class="shortcut-hint" aria-label="키보드 단축키"><kbd>Space</kbd> 재생 · <kbd>←</kbd><kbd>→</kbd> 1초 · <kbd>Shift</kbd>+<kbd>←</kbd><kbd>→</kbd> 5초</p>
          </div>
        </div>
      </section>

      <aside class="report-inspector" aria-label="구간 · 메모 · 비교">
        ${tabs({
          id: 'inspector',
          selected: 'moments',
          items: [
            { id: 'moments', label: `주목 구간 (${r.intervals.length})`, html: `${zoneBreakdownHtml}<div class="print-moments-box"><h3 class="print-section-title">주목 구간 (${r.intervals.length})</h3><p class="inspector-hint">항목을 누르면 해당 시점으로 바로 이동합니다.</p>${momentsHtml}</div>` },
            { id: 'memo', label: '메모', html: memoHtml },
            { id: 'compare', label: '비교 · 기준', html: compareHtml },
          ],
        })}
      </aside>
    </div>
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
