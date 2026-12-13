// ② 실시간 모니터링 화면(Preact): 잉크 차콜 무대 + 카메라 중심 + 밝기 차이로 구분한 관찰 패널 + 하단 조작부.
// 10Hz 스냅샷(live)은 지표·시선 부품만 다시 그리고, 카메라·스파크라인 캔버스 컨테이너는 p5 전용입니다.
import { useStore } from '../store.js';
import { formatClock } from '../../../util/time.js';
import { Button, IconButton, Badge } from '../components/primitives.jsx';
import { Gauge, MiniGazeMap, MetricCard } from '../components/meters.jsx';

function Countdown({ ui }) {
  const { countdown, phase } = useStore(ui);
  if (phase !== 'countdown') return null;
  return <div class="countdown" id="countdown" aria-live="assertive">{countdown}</div>;
}

/** 원고 자막: 지금 읽을 줄(크게)과 다음 줄(흐리게). 시선이 렌즈 근처에 머물도록 카메라 위쪽에 띄웁니다. */
function ScriptPrompter({ ui, lines }) {
  const { scriptIndex, scriptStatus, scriptError } = useStore(ui);
  const done = scriptIndex >= lines.length;
  return (
    <div class="script-prompter" id="script-prompter" aria-live="polite">
      <p class="script-line" id="script-current">{done ? '원고를 끝까지 읽었습니다' : lines[scriptIndex]}</p>
      {!done && lines[scriptIndex + 1] ? <p class="script-next">{lines[scriptIndex + 1]}</p> : null}
      <div class="script-meta">
        <span class="script-pos">{Math.min(scriptIndex + 1, lines.length)} / {lines.length}</span>
        {scriptStatus ? <span class={scriptError ? 'script-status is-error' : 'script-status'}>{scriptStatus}</span> : null}
        <span class="script-keys">← → 로 넘기기</span>
      </div>
    </div>
  );
}

function GazePill({ live }) {
  const { gaze } = useStore(live);
  return (
    <div class="gaze-head">
      <div class="gaze-pill" id="pill" data-status="idle">
        <span class="dot" />
        <span id="pill-text">{gaze.pillText}</span>
        <span class="cum" id="pill-cum" data-status="idle" title="유효 시선 측정 시간 중 정면 참고 범위 비율">{gaze.cum}</span>
      </div>
    </div>
  );
}

function Angles({ live }) {
  const { gaze } = useStore(live);
  return <div class="angles" id="angles" hidden={!gaze.angles}>{gaze.angles ?? ''}</div>;
}

function DemoScene({ live }) {
  const { demoScene } = useStore(live);
  return <small id="demo-scene">{demoScene}</small>;
}

function Metrics({ live, gauges, settings, showMiniMap }) {
  const m = useStore(live);
  const g = m.gaze;
  const part = (id, label, p) => (
    <span class="badge" id={id} data-ok={String(p ? p.ok : true)}>{label} <b>{p ? p.text : '—'}</b></span>
  );
  return (
    <div class="dock-list">
      <MetricCard id="p-rate" title="말하기 속도" numId="v-rate" stateId="l-rate" value={m.rate.num} state={m.rate.word}>
        <div id="g-rate"><Gauge {...gauges.rate} value={m.rate.value} /></div>
        <div class="metric-foot">
          <span>참고 {settings.rateMin}–{settings.rateMax} 음절/분</span>
          <span id="n-rate" class="sr-only">{m.rate.value == null ? '' : '음량 변화 기반 추정'}</span>
        </div>
      </MetricCard>
      <MetricCard id="p-vol" title="목소리 크기" numId="v-vol" stateId="l-vol" value={m.vol.num} state={m.vol.word}>
        <div id="g-vol"><Gauge {...gauges.vol} value={m.vol.value} /></div>
      </MetricCard>
      <MetricCard id="p-pitch" title="음높이 변화" numId="v-pitch" stateId="l-pitch" value={m.pitch.num} state={m.pitch.word}>
        <div class="spark" id="spark" />
      </MetricCard>
      <div class="card metric gaze-metric">
        <div class="metric-head"><span class="metric-title">고개 · 눈 방향</span></div>
        <div class="gaze-parts">
          {part('part-head', '고개', g.parts?.head)}
          {part('part-eye', '눈', g.parts?.eye)}
        </div>
        <MiniGazeMap id="mini-gaze-map" hidden={!showMiniMap}
          ids={{ lens: 'mini-lens', grid: 'mini-grid', dot: 'mini-gaze-dot', zone: 'mini-gaze-zone' }}
          screen={g.parts ? g.screen ?? null : null} zoneText={g.parts ? g.zoneText : '측정 대기'} />
        <p id="gaze-quality" class="hint gaze-detail" hidden={!g.detail}>{g.detail ?? ''}</p>
      </div>
    </div>
  );
}

function SessionClock({ live, total }) {
  const { time } = useStore(live);
  return (
    <>
      <div id="pb-time" class="progressbar" role="progressbar" aria-label="설정 시간 진행" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(time.progress * 100)}>
        <div class="pb-fill" data-status="idle" style={{ width: `${Math.round(Math.max(0, Math.min(1, time.progress)) * 1000) / 10}%` }} />
      </div>
      <div class="clock" id="p-time" data-status="idle">
        <span class="clock-label" id="t-time">{time.label}</span>
        <b id="v-time">{time.value}</b>
        <span class="clock-total">/ {total}</span>
      </div>
    </>
  );
}

function Controls({ ui, actions, isDemo }) {
  const st = useStore(ui);
  return (
    <div class="session-actions" role="group" aria-label="모니터링 조작">
      <Button id="mark-moment" variant="outline" icon="flag" title="말하는 중 다시 볼 시점을 조용히 표시합니다 (단축키 M)" onClick={actions.markMoment}>
        {st.markCount ? `시점 표시 (${st.markCount})` : '시점 표시 (M)'}
      </Button>
      <Button id="toggle-metrics" variant="outline" icon={st.focusMode ? 'gaze' : 'eyeOff'} aria-pressed={String(!st.focusMode)} onClick={actions.toggleMetrics}>
        {st.focusMode ? '측정값 보기' : '측정값 숨기기'}
      </Button>
      <Button id="restart-answer" variant="ghost" icon="refresh" title="보정 상태를 유지한 채 처음부터 다시 시작합니다" onClick={actions.restart}>다시 시작</Button>
      {isDemo ? <Button id="real-camera" variant="ghost" icon="camera" onClick={actions.realCamera}>실제 카메라로 전환</Button> : null}
      <Button id="end-answer" variant="destructive" icon="stop" onClick={actions.finish}>모니터링 끝내기 (Esc)</Button>
    </div>
  );
}

export function PracticeScreen({ settings, ui, live, actions, isDemo, gauges, showMiniMap, scriptLines = [] }) {
  const st = useStore(ui);
  const total = formatClock(settings.durationSec);
  return (
    <div class={`practice answer self-review studio-screen${st.focusMode ? ' focus-mode' : ''}`}>
      <header class="live-bar">
        <div class="live-bar-left">
          <Badge variant="destructive" id="rec-badge" hidden={!st.recording}>● REC</Badge>
          <h1 class="live-title">{settings.question || '제목 없는 연습'}</h1>
        </div>
        <span id="record-state" class="live-status" role="status">{st.recordState}</span>
      </header>

      <div class="live-body">
        <div class="cam" id="cam" data-status="idle">
          <div class="cam-canvas" id="cam-canvas" />
          <GazePill live={live} />
          <Countdown ui={ui} />
          <div class="cam-top">
            {settings.promptNotes ? (
              <div class={`lens-prompt${st.promptCollapsed ? ' is-collapsed' : ''}`} id="lens-prompt">
                <span class="lens-prompt-text">{settings.promptNotes}</span>
                <button type="button" class="lens-prompt-toggle" id="toggle-prompt" aria-label={st.promptCollapsed ? '키워드 메모 보기' : '키워드 메모 숨기기'}
                  onClick={actions.togglePrompt}>{st.promptCollapsed ? '메모 보기' : '숨김'}</button>
              </div>
            ) : null}
            {scriptLines.length ? <ScriptPrompter ui={ui} lines={scriptLines} /> : null}
          </div>
          <Angles live={live} />
          <div class="demo-badge" id="demo-badge" hidden={!isDemo}>TEST<DemoScene live={live} /></div>
          <p class="focus-note">집중 모드 · 측정은 계속 기록 중입니다</p>
        </div>

        <aside class="side metric-dock" aria-label="실시간 관찰 지표">
          <div class="dock-head">
            <span>실시간 관찰</span>
            <IconButton id="close-metrics" icon="close" label="측정값 숨기기" onClick={actions.toggleMetrics} />
          </div>
          <Metrics live={live} gauges={gauges} settings={settings} showMiniMap={showMiniMap} />
        </aside>
      </div>

      <footer class="session-control">
        <SessionClock live={live} total={total} />
        <Controls ui={ui} actions={actions} isDemo={isDemo} />
      </footer>
    </div>
  );
}
