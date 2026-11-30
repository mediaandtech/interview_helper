// 측정 표시 부품: 범위 밴드 게이지 · 진행 막대 · 3×3 응시 미니맵 · 지표 카드 · 준비 확인 목록
// 실시간 값은 보간·카운트업 없이 받은 값을 그대로 표시합니다.
import { gaugePercent } from '../../../util/gauge.js';

/** 왼쪽 라벨 ─── [ 참고 범위 ] ─── 오른쪽 라벨. value 가 null 이면 마커를 숨깁니다(측정 대기) */
export function Gauge({ min, max, lo, hi, left, right, value, status = 'idle' }) {
  const a = gaugePercent(lo, min, max), b = gaugePercent(hi, min, max);
  const p = gaugePercent(value, min, max);
  return (
    <div class="gauge">
      <div class="g-track">
        <div class="g-band" style={{ left: `${a}%`, width: `${b - a}%` }} />
        <div class="g-mark" hidden={p == null} data-status={status} style={p == null ? undefined : { left: `${p}%` }} />
      </div>
      <div class="g-ends"><span>{left}</span><span style={{ left: `${(a + b) / 2}%` }}>참고</span><span>{right}</span></div>
    </div>
  );
}

export function Progress({ value, status = 'idle', label }) {
  const pct = Math.round(Math.max(0, Math.min(1, value ?? 0)) * 1000) / 10;
  return (
    <div class="progressbar" role={label ? 'progressbar' : undefined} aria-label={label}
      aria-valuemin={label ? 0 : undefined} aria-valuemax={label ? 100 : undefined} aria-valuenow={label ? Math.round(pct) : undefined}>
      <div class="pb-fill" data-status={status} style={{ width: `${pct}%` }} />
    </div>
  );
}

const CELLS = Array.from({ length: 9 }, (_, i) => `${(i % 3) - 1},${Math.floor(i / 3) - 1}`);

/**
 * 개인화 3×3 화면 응시 미니맵 (준비 3단계·실시간 공용)
 * screen: { x, y, isLens, cell:{col,row}, zoneLabel } | null
 */
export function MiniGazeMap({ id, ids = {}, className, hidden = false, metaLabel = '', screen = null, zoneText = '측정 대기' }) {
  const activeCell = screen && !screen.isLens && screen.cell ? `${screen.cell.col},${screen.cell.row}` : null;
  const zone = <>{zoneText}</>;
  return (
    <div class={['mini-gaze-map', className].filter(Boolean).join(' ')} id={id} hidden={hidden}>
      <div class="mini-lens-bar" id={ids.lens} data-active={String(!!screen?.isLens)}>카메라 렌즈</div>
      <div class="mini-grid-3x3" id={ids.grid}>
        {CELLS.map((c) => <span class="mini-cell" key={c} data-cell={c} data-active={String(c === activeCell)} />)}
        <span class="mini-gaze-dot" id={ids.dot} hidden={!screen}
          style={screen ? { left: `${Math.max(4, Math.min(96, screen.x * 100))}%`, top: `${Math.max(4, Math.min(96, screen.y * 100))}%` } : undefined} />
      </div>
      <div class="mini-gaze-meta">
        {metaLabel ? <><span>{metaLabel}</span><b id={ids.zone}>{zone}</b></> : <span id={ids.zone}>{zone}</span>}
      </div>
    </div>
  );
}

/** 실시간 지표 카드(색 없음, 중립) */
export function MetricCard({ id, title, numId, stateId, value = '—', state = '측정 대기', children, className }) {
  return (
    <div class={['card', 'metric', className].filter(Boolean).join(' ')} id={id} data-status="idle">
      <div class="metric-head"><span class="metric-title">{title}</span><span class="metric-num" id={numId}>{value}</span></div>
      <div class="metric-state" id={stateId}>{state}</div>
      {children}
    </div>
  );
}

/**
 * 준비 확인 단계 목록. items: [{ key, title, extra, state: ''|'active'|'done'|'fail', hint }]
 * 실패 안내만 role="alert" 로 알립니다.
 */
export function Checklist({ items }) {
  return (
    <ol class="checklist">
      {items.map((it, i) => (
        <li key={it.key} data-step={it.key} class={it.state || undefined}>
          <span class="mark">{it.state === 'done' ? '✓' : it.state === 'fail' ? '!' : i + 1}</span>
          <div>
            <b>{it.title}</b>
            {it.extra}
            <p class="hint" aria-live="polite" role={it.state === 'fail' ? 'alert' : undefined}>{it.hint ?? ''}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
