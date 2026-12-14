// ③ 분석 리포트 화면(Preact).
// 화면 흐름: 이번 기록의 측정 상태 → 핵심 관찰 → 영상·그래프로 확인 → 구간 탐색·내 해석 기록 → 다음 연습에서 확인할 점.
// 재생 위치(t)는 좁은 live 저장소로 구독해 시계·슬라이더·설명만 다시 그립니다. <video> 는 다시 만들지 않습니다.
import { useRef } from 'preact/hooks';
import { AUDIO, PRESETS, REVIEW } from '../../../config.js';
import { useStore } from '../store.js';
import { formatClock } from '../../../util/time.js';
import { intervalCategory, intervalKind, rangeLevel, levelWord } from '../../../analysis/review.js';
import { GAZE_REASON_TEXT } from '../../../analysis/gaze-logic.js';
import { Button, Icon, Field, Card, KpiPill, InfoRow, EmptyState, DataTable } from '../components/primitives.jsx';
import { Tabs } from '../components/Tabs.jsx';

const valueText = (value, unit = '', digits = 0) => (value == null ? '측정 없음' : `${value.toFixed(digits)}${unit}`);
const signedValueText = (value, unit = '', digits = 1) => {
  if (value == null) return '측정 없음';
  const rounded = Number(value.toFixed(digits));
  const safe = Object.is(rounded, -0) || rounded === 0 ? 0 : rounded;
  return `${safe > 0 ? '+' : ''}${safe.toFixed(digits)}${unit}`;
};
const signed = (v, digits = 0) => `${v > 0 ? '+' : ''}${Number(v).toFixed(digits)}`;
const RATES = [0.75, 1, 1.25, 1.5];

const METRIC_GUIDES = [
  {
    name: '정면 범위 안 (%)',
    what: '준비 단계에서 설정한 얼굴(고개)·눈 방향 참고 범위 안에 들어온 시간의 비율입니다. 실제 상대와의 눈맞춤이나 태도 평가가 아닙니다.',
    calc: '시선 방향을 판단할 수 있었던 시간만 분모로 씁니다. 얼굴 미검출·눈 감김·검출 불안정 시간은 미측정으로 분리합니다.',
    ask: '범위 밖 구간 영상을 보고, 생각을 정리하거나 메모를 확인하느라 자연스럽게 시선을 돌린 것인지 확인해 보세요.',
  },
  {
    name: '말하기 속도 (음절/분)',
    what: '1분 동안 말한 글자(음절) 수 추정치입니다. 예: “안-녕-하-세-요”는 5음절입니다.',
    calc: '음성 인식으로 단어를 세지 않고, 로컬 마이크 음량의 봉우리 변화로 추정하므로 실제 발화 수와 오차가 있을 수 있습니다.',
    ask: '속도가 빠르거나 느렸던 구간을 들어 보고, 핵심 내용을 강조하거나 호흡을 고르려던 의도였는지 확인해 보세요.',
  },
  {
    name: '기준 대비 음량 (dB)',
    what: '준비 확인 단계에서 잰 내 평소 목소리(0 dB)와 비교한 평균 크기 차이입니다. 상대에게 잘 들렸는지 자체를 뜻하지는 않습니다.',
    calc: '말한 구간(발화)의 기준 대비 dB를 시간 가중 평균합니다. 마이크 거리·장치가 바뀌면 다른 기록과 직접 비교하기 어렵습니다.',
    ask: '평소보다 크거나 작았던 구간을 들어 보고, 강조하고 싶었던 대목인지 말끝이 흐려진 부분인지 확인해 보세요.',
  },
  {
    name: '음량 변화 폭 (dB)',
    what: '최대값과 최소값의 차이가 아니라, 발화 중 목소리 크기가 평균 주변에서 얼마나 달라졌는지 나타내는 값입니다.',
    calc: '발화 구간의 기준 대비 음량에 대한 시간 가중 표준편차(dB)입니다. 크거나 작다고 좋다·나쁘다를 판정하지 않습니다.',
    ask: '그래프에서 크기 선이 크게 오르내린 곳과 일정했던 곳을 들어 보고, 원하는 강약 조절이었는지 확인해 보세요.',
  },
  {
    name: '음높이 변화 (반음)',
    what: '검출된 목소리 높낮이가 얼마나 폭넓게 오르내렸는지 보여 줍니다. 억양의 자연스러움이나 전달력 평가가 아닙니다.',
    calc: '발화 중 음높이가 검출된 표본의 반음 단위 표준편차입니다. 1반음은 피아노 건반 한 칸 차이에 해당합니다.',
    ask: '상세 그래프에서 높낮이 변화가 큰 구간을 들어 보고, 의도한 강조였는지 긴장으로 높아진 부분인지 확인해 보세요.',
  },
];

const QUICK_MARKER_TAGS = ['의도한 강조', '생각하며 시선 이동', '유지하고 싶은 구간', '다시 들어볼 부분'];
const REFLECTION_PROMPTS = [
  { label: '어떤 말?', text: '- 이 구간에서 어떤 말을 하고 있었나요?: ' },
  { label: '영상과 일치?', text: '- 영상에서 확인한 모습이 측정값과 일치하나요?: ' },
  { label: '의도한 변화?', text: '- 의도한 변화였나요?: ' },
  { label: '유지·변경점', text: '- 다음 연습에서 유지하거나 바꿔 보고 싶은 점은 무엇인가요?: ' },
];

function calibSummary(settings) {
  const c = settings?.calib;
  if (c?.screenModel?.usable) return `개인화 ${c.screenModel.targetCount}지점 화면 모델`;
  if (c?.kind === 'precise') return '개인별 정밀 보정';
  return '기본 정면 보정';
}

function eyeMethodLabel(settings) {
  return settings?.eyeMethod === 'iris' ? '홍채 방식(실험)' : '기본 눈 방향 신호';
}

function volBounds(session) {
  const s = session.settings ?? {};
  const lo = s.volMin ?? session.review?.ranges?.volume?.lo ?? AUDIO.okRangeDb[0];
  const hi = s.volMax ?? session.review?.ranges?.volume?.hi ?? AUDIO.okRangeDb[1];
  return [lo, hi];
}

function observePromptFor(item) {
  if (!item) return null;
  const kind = intervalKind(item);
  const cat = intervalCategory(item.label);
  if (kind === 'bookmark') {
    return `직접 남긴 북마크(${item.label})입니다. 이 시점에 무엇을 확인하려 했는지 영상으로 다시 보고 메모를 더해 보세요.`;
  }
  if (kind === 'unmeasured') {
    return `센서가 시선을 판단하지 못한 구간(${item.label})입니다. 조명·가림·눈 감김 때문인지 영상으로 확인해 보세요.`;
  }
  if (kind === 'inRange') {
    return `설정한 참고 범위 안에서 유지된 구간(${item.label})입니다. 스스로 만족스러웠던 표현이나 호흡이 있었는지 확인해 보세요.`;
  }
  if (cat === 'gaze') {
    return '정면 참고 범위 밖에 있었던 구간입니다. 생각하느라 시선을 돌렸거나 메모를 본 것인지 영상에서 맥락을 확인해 보세요.';
  }
  if (cat === 'rate') {
    return `말하기 속도가 참고 범위를 벗어난 구간(${item.label})입니다. 의도한 속도 조절이었는지 들어 보고 판단해 보세요.`;
  }
  return `목소리 크기가 참고 범위를 벗어난 구간(${item.label})입니다. 의도한 강조였는지, 거리가 달라졌는지 들어 보세요.`;
}

function topUnmeasuredReason(reasons) {
  if (!reasons || typeof reasons !== 'object') return null;
  const top = Object.entries(reasons).sort((a, b) => b[1] - a[1])[0];
  if (!top || top[1] < 0.5) return null;
  return GAZE_REASON_TEXT[top[0]] ?? top[0];
}

export function ReportActions({ session, store, actions }) {
  const st = useStore(store);
  const fileRef = useRef(null);
  const item = (id, label, onClick, extra = {}) => (
    <button type="button" class="menu-item" role="menuitem" id={id} onClick={onClick} {...extra}>{label}</button>
  );
  return (
    <>
      <Button id="retry" size="sm" icon="refresh" onClick={actions.retry}>같은 조건으로 다시 하기</Button>
      <details class="action-menu" id="report-menu" open={st.menuOpen} onToggle={(e) => actions.setMenu(e.currentTarget.open)}>
        <summary class="btn" data-variant="outline" data-size="sm" aria-haspopup="menu" aria-expanded={String(st.menuOpen)}>
          <Icon name="more" size="sm" />더보기
        </summary>
        <div class="menu-popover" role="menu" aria-label="리포트 작업">
          {item('download-media', '녹화 다운로드', actions.downloadMedia, { disabled: !session.url })}
          {item('delete-media', '녹화 삭제', actions.deleteMedia, { disabled: !session.url })}
          {item('download-notes', '측정값 · 메모 JSON 저장', actions.downloadNotes)}
          {item('import-notes', 'JSON 리포트 불러오기', () => { actions.setMenu(false); fileRef.current?.click(); })}
          {item('print', '인쇄 / PDF', actions.printReport)}
          <div class="menu-sep" role="separator" />
          {item('setup', '새 연습 설정', actions.newSetup)}
          {item('clear-history', '기록 · 메모 모두 삭제', actions.clearHistory, { 'data-variant': 'destructive' })}
        </div>
      </details>
      <input type="file" id="report-import-file" accept="application/json,.json" hidden ref={fileRef}
        onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; actions.importJson(file); }} />
    </>
  );
}

function Clock({ live }) {
  const { t } = useStore(live);
  return <output class="timeline-clock" id="review-clock">{formatClock(t)}</output>;
}

function Scrub({ live, duration, onSeek }) {
  const { t } = useStore(live);
  return (
    <div class="scrub">
      <label class="sr-only" for="review-time">확인할 위치</label>
      <input id="review-time" class="input" type="range" min="0" max={duration} step="0.1" value={t}
        aria-valuetext={formatClock(t)} onInput={(e) => onSeek(Number(e.currentTarget.value))} />
    </div>
  );
}

function SampleDescription({ live, describe }) {
  const { t } = useStore(live);
  return <p class="sample-description" id="sample-description">{describe(t)}</p>;
}

function MeasurementStatus({ session }) {
  const r = session.review;
  const dur = r.durationSec ?? 0;
  const gazeValid = r.faceCoverageSec ?? 0;
  const gazeUnknown = r.gazeUnknownSec ?? Math.max(0, dur - gazeValid);
  const topReason = topUnmeasuredReason(r.gazeReasons);
  const gapSec = Math.max(0, dur - (r.sampledSec ?? dur));
  const lowGazeCoverage = dur >= 3 && gazeValid / dur < 0.5;
  const mediaShort = session.url
    ? '녹화 있음 (영상·음성 대조 가능)'
    : `녹화 없음 (${session.media?.message || (session.demo || session.testMode ? '테스트 모드' : '측정값·메모만 확인')})`;
  return (
    <div class="report-status-bar" aria-label="이번 기록의 측정 상태">
      <div class="status-bar-items">
        <span class="status-chip">
          <b>측정 시간</b> 경과 {formatClock(dur)}
          {gapSec >= 2 ? ` (표본 공백 ${gapSec.toFixed(0)}초)` : ''}
        </span>
        <span class="status-chip" data-caution={lowGazeCoverage ? 'true' : undefined}>
          <b>시선 판정</b> 전체 {dur.toFixed(0)}초 중 {gazeValid.toFixed(0)}초 · 미측정 {gazeUnknown.toFixed(0)}초
          {topReason ? ` (${topReason})` : ''}
        </span>
        <span class="status-chip">
          <b>음성 측정</b> 발화 {(r.speakingSec ?? 0).toFixed(0)}초 · 속도 {(r.rateCoverageSec ?? 0).toFixed(0)}초 · 음높이 {(r.pitchCoverageSec ?? 0).toFixed(0)}초
        </span>
        <span class="status-chip">
          <b>녹화 상태</b> {mediaShort}
        </span>
      </div>
      {lowGazeCoverage ? (
        <p class="status-caution">
          전체 {dur.toFixed(0)}초 중 시선 방향을 판단할 수 있었던 시간은 {gazeValid.toFixed(0)}초입니다. 정면 비율은 전체 연습이 아니라 판정 가능했던 시간만의 결과입니다.
        </p>
      ) : null}
    </div>
  );
}

function VideoPlayer({ session, rate, actions }) {
  if (!session.url) {
    const reason = session.media?.message
      || (session.demo || session.testMode ? '테스트(데모) 모드에서는 녹화 파일이 생성되지 않습니다.' : '녹화하지 않은 기록입니다.');
    const showEnableHint = !session.imported && !session.demo && !session.testMode && reason.includes('녹화하지 않은');
    return (
      <div class="rd-video-empty" role="status" aria-label="녹화 파일 없음 안내">
        <div class="rd-video-empty-head">
          <Icon name="eyeOff" size="sm" />
          <strong>이 기록에는 녹화 파일이 없습니다</strong>
        </div>
        <p class="rd-video-empty-reason">{reason}</p>
        <p class="rd-video-empty-scope">
          이 기록은 시간별 그래프, 측정값, 구간 탐색, 메모 기능으로 분석할 수 있습니다.
          {showEnableHint ? ' 다음 연습에서 영상과 함께 보려면 준비 화면에서 ‘화면과 목소리를 녹화·녹음해서 다시 보기’를 선택하세요.' : ''}
        </p>
      </div>
    );
  }
  return (
    <div class="rd-video-frame">
      <video id="answer-player" controls playsinline preload="metadata" src={session.url} aria-label="현재 연습 녹화 재생"
        onTimeUpdate={(e) => actions.onVideoTime(e.currentTarget.currentTime)} onPlay={() => actions.pauseOther('previous-player')} />
      <div class="video-tools" role="group" aria-label="재생 속도">
        <span class="video-tools-label">재생 속도</span>
        {RATES.map((r) => (
          <button type="button" key={r} class="speed-pill" data-playback-rate={r} aria-pressed={String(r === rate)} onClick={() => actions.setPlaybackRate(r)}>{r}×</button>
        ))}
      </div>
    </div>
  );
}

function Moments({ review, st, actions }) {
  const quickRef = useRef(null);
  const allIntervals = review.intervals ?? [];
  const outOfRange = allIntervals.filter((it) => intervalKind(it) === 'outOfRange');
  const unmeasured = allIntervals.filter((it) => intervalKind(it) === 'unmeasured');
  const inRange = review.inRangeIntervals ?? [];
  const bookmarks = st.markers ?? [];

  const buckets = [
    { key: 'outOfRange', label: `참고 범위 밖 (${outOfRange.length})` },
    { key: 'unmeasured', label: `센서 미측정 (${unmeasured.length})` },
    { key: 'inRange', label: `참고 범위 안 (${inRange.length})` },
    { key: 'bookmarks', label: `내 북마크 (${bookmarks.length})` },
  ];
  const activeBucket = st.momentBucket || 'outOfRange';
  const bucketHints = {
    outOfRange: '참고 범위를 벗어난 관찰 구간입니다. 의도한 강조나 생각하느라 시선을 돌린 행동도 포함되므로 영상으로 맥락을 확인하세요.',
    unmeasured: '얼굴 미검출·눈 감김·검출 불안정 등 센서가 판단하지 못한 구간입니다. 사용자 행동이 아닌 측정 한계일 수 있습니다.',
    inRange: '설정한 참고 범위 안에서 말하거나 정면을 유지한 구간입니다. 스스로 만족스러웠던 부분을 찾아 기록해 보세요.',
    bookmarks: '직접 남겨 둔 시점별 메모입니다. 누르면 해당 시점으로 바로 이동합니다.',
  };

  const list = activeBucket === 'outOfRange' ? outOfRange : activeBucket === 'unmeasured' ? unmeasured : activeBucket === 'inRange' ? inRange : [];
  const showCatFilters = activeBucket === 'outOfRange' || activeBucket === 'inRange';
  const counts = { gaze: 0, rate: 0, volume: 0 };
  if (showCatFilters) {
    for (const it of list) counts[intervalCategory(it.label)]++;
  }
  const filters = [
    { key: 'all', label: `전체 (${list.length})` },
    ...(counts.gaze ? [{ key: 'gaze', label: `시선 (${counts.gaze})` }] : []),
    ...(counts.rate ? [{ key: 'rate', label: `속도 (${counts.rate})` }] : []),
    ...(counts.volume ? [{ key: 'volume', label: `음량 (${counts.volume})` }] : []),
  ];

  const addQuick = (presetText) => {
    const input = quickRef.current;
    const text = (presetText ?? input?.value ?? '').trim();
    if (!text) { input?.focus(); return; }
    if (actions.addMarker(text) && !presetText && input) input.value = '';
  };

  const selectedItem = st.selectedMomentItem;
  const promptText = observePromptFor(selectedItem);

  return (
    <>
      <div class="moment-bucket-bar" role="group" aria-label="구간 유형 선택">
        {buckets.map((b) => (
          <button type="button" key={b.key} class="bucket-chip" data-bucket={b.key} aria-pressed={String(b.key === activeBucket)}
            onClick={() => actions.setMomentBucket(b.key)}>{b.label}</button>
        ))}
      </div>
      <p class="inspector-hint">{bucketHints[activeBucket]}</p>

      {selectedItem && promptText ? (
        <div class="moment-observe-card" aria-label="선택 구간 관찰 안내">
          <div class="moment-observe-head">
            <b>{formatClock(selectedItem.start)}{Number.isFinite(selectedItem.end) ? `–${formatClock(selectedItem.end)}` : ''} · {selectedItem.label}</b>
          </div>
          <p>{promptText}</p>
          <div class="prompt-chip-row" aria-label="빠른 해석 태그">
            {QUICK_MARKER_TAGS.map((tag) => (
              <button type="button" key={tag} class="prompt-chip" onClick={() => {
                if (quickRef.current) { quickRef.current.value = quickRef.current.value ? `${quickRef.current.value} · ${tag}` : `${selectedItem.label} — ${tag}`; quickRef.current.focus(); }
              }}>{tag}</button>
            ))}
          </div>
          <div class="rd-note-input">
            <input class="input" type="text" maxLength={500} placeholder="이 구간을 보고 느낀 점을 바로 기록하세요" ref={quickRef}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); addQuick(); } }} />
            <Button size="sm" onClick={() => addQuick()}>메모 저장</Button>
          </div>
        </div>
      ) : null}

      {activeBucket === 'bookmarks' ? (
        bookmarks.length ? (
          <div class="rd-moment-list">
            {bookmarks.map((m, idx) => {
              const key = `bookmarks:${idx}`;
              return (
                <button type="button" key={`${m.t}-${idx}`} class="moment-chip" data-seek={m.t} data-cat="bookmark"
                  data-selected={st.selectedMoment === key ? 'true' : undefined}
                  aria-current={st.selectedMoment === key ? 'true' : undefined}
                  onClick={() => actions.selectMoment({ start: m.t, label: m.text, kind: 'bookmark' }, key)}>
                  <span class="moment-number">{String(idx + 1).padStart(2, '0')}</span>
                  <b>{formatClock(m.t)}</b>
                  <span class="moment-label">{m.text}</span>
                </button>
              );
            })}
          </div>
        ) : <EmptyState title="아직 북마크(시점 메모)가 없습니다." text="구간을 선택하거나 메모 탭에서 다시 보고 싶은 시점을 기록해 보세요." />
      ) : !list.length ? (
        <EmptyState
          title={activeBucket === 'unmeasured' ? '센서 미측정 구간이 없습니다.' : activeBucket === 'inRange' ? '표시할 참고 범위 안 구간이 없습니다.' : '참고 범위 밖 구간이 없습니다.'}
          text={activeBucket === 'unmeasured' ? '1초 이상 이어진 시선 미측정 구간이 없었습니다.' : '측정 표본이 짧거나 조건에 해당하는 1초 이상 구간이 없습니다.'}
        />
      ) : (
        <>
          {showCatFilters && filters.length > 2 ? (
            <div class="moment-filters" role="group" aria-label="구간 항목 필터">
              {filters.map((f) => <button type="button" key={f.key} class="filter-chip" data-filter-cat={f.key} aria-pressed={String(f.key === st.filter)} onClick={() => actions.setFilter(f.key)}>{f.label}</button>)}
            </div>
          ) : null}
          <div class="rd-moment-list">
            {list.map((it, idx) => {
              const cat = intervalCategory(it.label);
              const key = `${activeBucket}:${idx}`;
              return (
                <button type="button" key={`${activeBucket}-${it.start}-${idx}`} class="moment-chip" data-seek={it.start} data-end={it.end} data-cat={cat}
                  data-kind={intervalKind(it)}
                  data-selected={st.selectedMoment === key ? 'true' : undefined}
                  hidden={showCatFilters && st.filter !== 'all' && cat !== st.filter}
                  aria-current={st.selectedMoment === key ? 'true' : undefined}
                  onClick={() => actions.selectMoment(it, key)}>
                  <span class="moment-number">{String(idx + 1).padStart(2, '0')}</span>
                  <b>{formatClock(it.start)}</b>
                  <span class="moment-label">{it.label}</span>
                  <span class="moment-dur">{it.dur.toFixed(1)}초</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

function Memo({ st, actions }) {
  const noteRef = useRef(null);
  const reflectionRef = useRef(null);
  const add = () => {
    const input = noteRef.current;
    if (!input) return;
    if (actions.addMarker(input.value)) input.value = '';
    else input.focus();
  };
  const appendReflectionPrompt = (line) => {
    const el = reflectionRef.current;
    if (!el) return;
    const cur = el.value;
    const next = cur ? `${cur}${cur.endsWith('\n') ? '' : '\n'}${line}` : line;
    el.value = next;
    actions.setReflection(next);
    el.focus();
  };
  return (
    <div class="memo-stack" id="memo">
      <div class="flex flex-col gap-2 print-memo-markers">
        <h3 class="print-section-title">시점별 메모</h3>
        <label class="label" for="marker-note">현재 시점에 메모 남기기</label>
        <div class="prompt-chip-row" aria-label="시점 메모 예시 태그">
          {QUICK_MARKER_TAGS.map((tag) => (
            <button type="button" key={tag} class="prompt-chip" onClick={() => {
              if (!noteRef.current) return;
              noteRef.current.value = noteRef.current.value ? `${noteRef.current.value} · ${tag}` : tag;
              noteRef.current.focus();
            }}>{tag}</button>
          ))}
        </div>
        <div class="rd-note-input">
          <input class="input" type="text" id="marker-note" maxLength={500} placeholder="예: 이 부분에서 의도적으로 속도를 늦춤" ref={noteRef}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } }} />
          <Button id="add-marker" size="sm" onClick={add}>추가</Button>
        </div>
        <ul id="markers" class="markers">
          {st.markers.map((m, index) => (
            <li key={`${m.t}-${index}-${m.text}`}>
              <Button variant="ghost" size="sm" onClick={() => actions.seek(m.t)}>{`${formatClock(m.t)} · ${m.text}`}</Button>
              <Button variant="outline" size="sm" aria-label={`${formatClock(m.t)} 메모 삭제`} onClick={() => actions.removeMarker(index)}>삭제</Button>
            </li>
          ))}
        </ul>
      </div>
      <div class="h-px bg-border memo-sep" />
      <div class="flex flex-col gap-2 print-memo-all">
        <h3 class="print-section-title">전체 회고 메모</h3>
        <label class="label" for="reflection">내 해석 기록 (선택 질문으로 시작해 보세요)</label>
        <div class="prompt-chip-row" aria-label="회고 질문 추가">
          {REFLECTION_PROMPTS.map((p) => (
            <button type="button" key={p.label} class="prompt-chip" onClick={() => appendReflectionPrompt(p.text)}>+ {p.label}</button>
          ))}
        </div>
        <textarea class="textarea" id="reflection" rows={4} maxLength={10000} ref={reflectionRef}
          placeholder="관찰한 구간이 의도한 변화였는지, 영상에서 어떻게 보였는지 스스로 판단한 내용을 기록하세요."
          defaultValue={st.reflection} onInput={(e) => actions.setReflection(e.currentTarget.value)} />
        <p class="print-note" data-empty={st.reflection.trim() ? undefined : 'true'}>{st.reflection}</p>
      </div>
      <div class="h-px bg-border memo-sep" />
      <div class="flex flex-col gap-2 print-memo-next">
        <h3 class="print-section-title">다음 연습에서 확인할 점</h3>
        <label class="label" for="next-focus">다음 연습에서 확인할 점</label>
        <textarea class="textarea" id="next-focus" rows={2} maxLength={1000}
          placeholder="예: 첫 문장을 천천히 시작하기, 핵심 수치 말할 때 정면 유지하기"
          defaultValue={st.nextFocus} onInput={(e) => actions.setNextFocus(e.currentTarget.value)} />
        <p class="hint">여기에 적어 두면 같은 제목으로 다시 연습했을 때 ‘비교 · 기준’ 화면 맨 위에 함께 표시됩니다.</p>
        <p class="print-next-focus" data-empty={st.nextFocus.trim() ? undefined : 'true'}>{st.nextFocus}</p>
        <p class="hint" id="note-state" role="status">{st.noteState}</p>
      </div>
    </div>
  );
}

function cellWithTime(val, sub) {
  return (
    <span class="compare-cell">
      <b>{val}</b>
      {sub ? <small class="compare-sub-time">{sub}</small> : null}
    </span>
  );
}

function Compare({ session, previous, previousId, actions }) {
  const prev = previous.find((x) => x.id === previousId);
  const r = session.review, s = session.settings;
  const [curVolLo, curVolHi] = volBounds(session);

  let content;
  if (prev) {
    const pr = prev.review, ps = prev.settings ?? {};
    const [prevVolLo, prevVolHi] = volBounds(prev);
    const prevCalib = calibSummary(ps), curCalib = calibSummary(s);
    const prevEye = eyeMethodLabel(ps), curEye = eyeMethodLabel(s);
    const prevHead = `±${ps.gazeLimits?.yawDeg ?? 15}° / ±${ps.gazeLimits?.pitchDeg ?? 12}°`;
    const curHead = `±${s.gazeLimits?.yawDeg ?? 15}° / ±${s.gazeLimits?.pitchDeg ?? 12}°`;
    const prevRateRange = `${ps.rateMin ?? '—'}–${ps.rateMax ?? '—'} 음절/분`;
    const curRateRange = `${s.rateMin ?? '—'}–${s.rateMax ?? '—'} 음절/분`;
    const prevVolRange = `${signed(prevVolLo)}~${signed(prevVolHi)} dB`;
    const curVolRange = `${signed(curVolLo)}~${signed(curVolHi)} dB`;
    const prevDurGoal = ps.durationSec ? `목표 ${formatClock(ps.durationSec)} · 실제 ${formatClock(pr.durationSec)}` : `실제 ${formatClock(pr.durationSec)}`;
    const curDurGoal = s.durationSec ? `목표 ${formatClock(s.durationSec)} · 실제 ${formatClock(r.durationSec)}` : `실제 ${formatClock(r.durationSec)}`;

    const condRow = (label, a, b) => [
      <span class="compare-cond-label">{label}{a !== b ? <span class="compare-diff-badge">조건 다름</span> : null}</span>,
      a,
      b,
    ];
    const condRows = [
      condRow('보정 방식', prevCalib, curCalib),
      condRow('눈 방향 계산', prevEye, curEye),
      condRow('고개 허용 범위', prevHead, curHead),
      condRow('속도 참고 범위', prevRateRange, curRateRange),
      condRow('음량 참고 범위', prevVolRange, curVolRange),
      condRow('목표 · 실제 시간', prevDurGoal, curDurGoal),
    ];

    const metricRows = [
      [
        '정면 범위 안',
        cellWithTime(valueText(pr.frontalPct, '%'), `판정 ${(pr.faceCoverageSec ?? 0).toFixed(0)}초 · 미측정 ${(pr.gazeUnknownSec ?? 0).toFixed(0)}초`),
        cellWithTime(valueText(r.frontalPct, '%'), `판정 ${(r.faceCoverageSec ?? 0).toFixed(0)}초 · 미측정 ${(r.gazeUnknownSec ?? 0).toFixed(0)}초`),
      ],
      [
        '말하기 속도 (평균)',
        cellWithTime(valueText(pr.avgRate, ' 음절/분'), `측정 ${(pr.rateCoverageSec ?? 0).toFixed(0)}초`),
        cellWithTime(valueText(r.avgRate, ' 음절/분'), `측정 ${(r.rateCoverageSec ?? 0).toFixed(0)}초`),
      ],
      [
        '기준 대비 음량',
        cellWithTime(signedValueText(pr.avgDeltaDb, ' dB', 1), `발화 ${(pr.speakingSec ?? 0).toFixed(0)}초`),
        cellWithTime(signedValueText(r.avgDeltaDb, ' dB', 1), `발화 ${(r.speakingSec ?? 0).toFixed(0)}초`),
      ],
      [
        '음량 변화 폭',
        cellWithTime(valueText(pr.volumeStdDb, ' dB', 1), `발화 ${(pr.speakingSec ?? 0).toFixed(0)}초`),
        cellWithTime(valueText(r.volumeStdDb, ' dB', 1), `발화 ${(r.speakingSec ?? 0).toFixed(0)}초`),
      ],
      [
        '음높이 변화',
        cellWithTime(valueText(pr.pitchSt, ' 반음', 1), `검출 ${(pr.pitchCoverageSec ?? 0).toFixed(0)}초`),
        cellWithTime(valueText(r.pitchSt, ' 반음', 1), `검출 ${(r.pitchCoverageSec ?? 0).toFixed(0)}초`),
      ],
    ];

    content = (
      <>
        <div class="compare-goal-card" aria-label="이전 연습에서 정한 다음에 확인할 점">
          <span class="compare-goal-label">이전 연습({prev.date})에서 적어 둔 ‘다음에 확인할 점’</span>
          <p>{prev.nextFocus?.trim() || '적어 둔 다음 확인점이 없습니다. 아래 이전 회고 메모를 함께 참고하세요.'}</p>
        </div>

        <h3 class="compare-subhead">비교 조건 확인</h3>
        <div class="compare-table-wrap">
          <DataTable columns={['조건 항목', '이전 기록', '현재 기록']} rows={condRows} cellClass={['', '', 'curr-cell']} />
        </div>
        <p class="hint">기준 대비 음량은 각 연습의 준비 확인에서 새로 정한 내 목소리를 0 dB로 삼습니다. 숫자 차이만으로 실제 목소리 크기 변화를 단정하기 어렵습니다.</p>

        <h3 class="compare-subhead">관찰 수치와 유효 측정 시간</h3>
        <div class="compare-table-wrap">
          <DataTable columns={['관찰 항목', '이전 기록', '현재 기록']} rows={metricRows} cellClass={['', 'num-cell', 'num-cell curr-cell']} />
        </div>
        {prev.url
          ? <video id="previous-player" controls playsinline preload="metadata" src={prev.url} aria-label="이전 기록 재생" onPlay={() => actions.pauseOther('answer-player')} />
          : <EmptyState title="녹화가 없어요" text={prev.media?.message || '녹화 파일이 없습니다.'} />}
        <h3 class="compare-subhead">이전 기록 메모</h3>
        <p class="saved-note">{prev.reflection || '남긴 메모 없음'}</p>
        {prev.markers?.length ? <ul class="compare-markers">{prev.markers.map((m, i) => <li key={i}>{formatClock(m.t)} · {m.text}</li>)}</ul> : null}
      </>
    );
  } else if (previousId) content = null;
  else if (!session.demo && !s.question) content = <p class="hint">제목을 넣고 시작하면 같은 제목의 기록끼리 비교할 수 있어요.</p>;
  else content = <p class="hint">같은 제목으로 다시 연습하면 이전 실제 기록의 ‘다음에 확인할 점’과 조건·수치를 나란히 비교할 수 있습니다.</p>;

  return (
    <div class="flex flex-col gap-2.5">
      <div class="card comparison" id="comparison" data-empty-compare={String(!previousId)}>
        <header><h2>이전 기록과 비교</h2></header>
        <section>
          <Field label="같은 제목으로 기록한 세션" htmlFor="previous-answer">
            <select class="select" id="previous-answer" disabled={!previous.length} value={previousId} onChange={(e) => actions.setPrevious(e.currentTarget.value)}>
              <option value="">비교할 기록 선택</option>
              {previous.slice().reverse().map((x) => <option key={x.id} value={x.id}>{x.date}</option>)}
            </select>
          </Field>
          <div id="comparison-content">{content}</div>
        </section>
      </div>
      <Card className="rd-calibration-panel" title="이번 기록의 측정 기준">
        <InfoRow label="보정 방식" value={calibSummary(s)} />
        {s.calib?.validation ? <InfoRow label="보정 검증 결과" value={`오차 ${(s.calib.validation.meanError * 100).toFixed(1)}% · 적중 ${s.calib.validation.zoneMatchPct.toFixed(0)}%`} /> : null}
        {r.avgIrisDist != null ? <InfoRow label="평균 눈동자 이동" value={`${r.avgIrisDist.toFixed(3)} 눈너비`} /> : null}
        <InfoRow label="눈 방향 계산" value={eyeMethodLabel(s)} />
        <InfoRow label="고개 허용 범위" value={`±${s.gazeLimits?.yawDeg ?? 15}° / ±${s.gazeLimits?.pitchDeg ?? 12}°`} />
        <InfoRow label="시선 판정 / 미측정" value={`${(r.faceCoverageSec ?? 0).toFixed(1)}초 / ${(r.gazeUnknownSec ?? 0).toFixed(1)}초`} />
        <InfoRow label="음높이 검출 시간" value={`${(r.pitchCoverageSec ?? 0).toFixed(1)}초${r.pitchRefHz ? ` (중앙 ${Math.round(r.pitchRefHz)}Hz)` : ''}`} />
        <p class="hint">수치는 답변의 점수나 합격 기준이 아닙니다. 영상과 함께 직접 판단하세요.</p>
      </Card>
    </div>
  );
}

const pct = (sec, total) => Math.round((100 * sec) / total);
const span = (x) => `${formatClock(x.start)}–${formatClock(x.end)}`;

/** 관찰 요약: 참고 범위와 비교한 사실만 적습니다(점수·권고 없음). */
function Findings({ review: r, settings: s, onSeek }) {
  const longest = (test) => (r.intervals ?? []).filter((x) => test(x)).sort((a, b) => b.dur - a.dur)[0];
  const rows = [];
  const range = (key, name, basis) => {
    const g = r.ranges?.[key];
    if (!g?.totalSec) return rows.push({ key, name, text: '측정된 구간이 없습니다.', basis });
    const parts = ['farAbove', 'slightAbove', 'slightBelow', 'farBelow']
      .filter((l) => g[`${l}Sec`] >= 0.5).map((l) => `${levelWord(key, l)} ${pct(g[`${l}Sec`], g.totalSec)}%`);
    rows.push({
      key, name, basis, out: parts.length > 0,
      text: parts.length ? `측정된 ${g.totalSec.toFixed(0)}초 중 참고 범위 안 ${pct(g.inSec, g.totalSec)}% · ${parts.join(' · ')}` : `측정된 ${g.totalSec.toFixed(0)}초 동안 참고 범위 안에 있었습니다.`,
      long: longest((x) => intervalKind(x) === 'outOfRange' && intervalCategory(x.label) === key),
    });
  };
  range('rate', '말하기 속도', `참고 ${s.rateMin}–${s.rateMax}음절/분 · 범위에서 ${REVIEW.slightRate}음절/분까지는 '조금' · 음량 변화로 추정한 값`);
  range('volume', '목소리 크기', `참고 ${r.ranges?.volume?.lo}~${r.ranges?.volume?.hi > 0 ? '+' : ''}${r.ranges?.volume?.hi} dB · 범위에서 ${REVIEW.slightDb} dB까지는 '조금' · 준비 확인 때 평소 목소리를 0으로 한 차이`);
  if (r.frontalPct != null) {
    const out = 100 - r.frontalPct;
    rows.push({
      key: 'gaze',
      name: '시선',
      basis: '설정한 정면 고개·눈 방향 범위 기준 (실제 상대 응시·눈맞춤을 뜻하지 않음)',
      out: out >= 1,
      text: `전체 ${r.durationSec.toFixed(0)}초 중 시선 방향을 판단할 수 있었던 ${r.faceCoverageSec.toFixed(0)}초 기준 · 정면 범위 안 ${r.frontalPct.toFixed(0)}% · 밖 ${out.toFixed(0)}% (미측정 ${r.gazeUnknownSec.toFixed(0)}초)`,
      long: longest((x) => x.label === '정면 참고 범위 밖'),
    });
  } else {
    rows.push({
      key: 'gaze',
      name: '시선',
      basis: '설정한 정면 고개·눈 방향 범위 기준 (실제 상대 응시·눈맞춤을 뜻하지 않음)',
      out: false,
      text: `전체 ${r.durationSec.toFixed(0)}초 중 시선 방향을 판단할 수 있었던 구간이 없습니다 (미측정 ${r.gazeUnknownSec.toFixed(0)}초).`,
    });
  }
  if (s.durationSec) {
    const d = r.durationSec - s.durationSec;
    rows.push({
      key: 'time', name: '시간', basis: '준비 때 정한 목표 시간 기준', out: Math.abs(d) >= 5,
      text: `총 ${formatClock(r.durationSec)} · 목표 ${formatClock(s.durationSec)}보다 ${formatClock(Math.abs(d))} ${d >= 0 ? '길었습니다' : '짧았습니다'}.`,
    });
  }
  return (
    <section class="report-findings card" aria-label="관찰 요약">
      <header>
        <h2>핵심 관찰 요약</h2>
        <span class="hint">참고 범위와 비교한 사실만 적습니다. 범위 밖이 곧 개선 대상은 아니며, 영상과 함께 직접 판단하세요.</span>
      </header>
      <ul>
        {rows.map((x) => (
          <li key={x.key} data-out={x.out ? 'true' : undefined}>
            <b>{x.name}</b>
            <span>{x.text}{x.long ? <> · 가장 긴 구간 <button type="button" class="finding-seek" onClick={() => onSeek(x.long.start)}>{span(x.long)}</button> ({x.long.label}, {x.long.dur.toFixed(0)}초)</> : null}</span>
            <small>{x.basis}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ReportScreen({ session, allSessions, previous, store, live, actions, describe }) {
  const st = useStore(store);
  const r = session.review;
  const set = session.settings;
  const [volLo, volHi] = volBounds(session);
  const volRangeText = `참고 ${signed(volLo)}~${signed(volHi)} dB`;

  // 화면에 보이는 반올림 값으로 비교합니다(299.6 이 '300 · 느림'으로 보이지 않게).
  const side = (kind, raw, lo, hi, slight, digits = 0) => {
    if (raw == null || lo == null) return '';
    const l = rangeLevel(Number(raw.toFixed(digits)), lo, hi, slight);
    return ` · ${levelWord(kind, l)}`;
  };

  const primaryKpis = [
    {
      label: '정면 범위 안',
      value: valueText(r.frontalPct, '%'),
      coverage: `전체 ${r.durationSec.toFixed(0)}초 중 시선 판정 ${r.faceCoverageSec.toFixed(0)}초 기준 · 미측정 ${r.gazeUnknownSec.toFixed(0)}초`,
      sub: '설정한 얼굴·눈 범위 안 시간 (실제 눈맞춤 아님)',
      tier: 'primary',
    },
    {
      label: '말하기 속도 (음절/분)',
      value: valueText(r.avgRate) + side('rate', r.avgRate, set.rateMin, set.rateMax, REVIEW.slightRate),
      coverage: `속도 측정 ${(r.rateCoverageSec ?? 0).toFixed(0)}초 기준 · 참고 ${set.rateMin}–${set.rateMax}${set.readRate ? ` · 읽기 ${Math.round(set.readRate)}` : ''}`,
      sub: '음량 변화로 추정한 1분당 음절 수',
      tier: 'primary',
    },
    {
      label: '기준 대비 음량',
      value: signedValueText(r.avgDeltaDb, ' dB', 1) + side('volume', r.avgDeltaDb, volLo, volHi, REVIEW.slightDb, 1),
      coverage: `발화 ${(r.speakingSec ?? 0).toFixed(0)}초 기준 · ${volRangeText}`,
      sub: '준비 때 잰 내 평소 목소리와의 차이',
      tier: 'primary',
    },
  ];
  const secondaryKpis = [
    {
      label: '음량 변화 폭',
      value: valueText(r.volumeStdDb, ' dB', 1),
      coverage: `발화 ${(r.speakingSec ?? 0).toFixed(0)}초 기준`,
      sub: '발화 중 음량이 달라진 폭 (평균 주변 변화)',
      tier: 'secondary',
    },
    {
      label: '음높이 변화',
      value: valueText(r.pitchSt, ' 반음', 1),
      coverage: `음높이 검출 ${(r.pitchCoverageSec ?? 0).toFixed(0)}초 기준`,
      sub: '검출된 목소리 높이의 변화 정도 (전달력 평가 아님)',
      tier: 'secondary',
    },
  ];

  const zones = r.gazeZones?.length ? (
    <div class="zone-breakdown">
      <div class="zone-breakdown-head"><b>화면 영역별 응시 분포</b><span>개인화 모델 기준</span></div>
      {r.gazeZones.slice(0, 6).map((z) => (
        <div class="zone-row" key={z.label}>
          <span class="zone-name">{z.label}</span>
          <div class="zone-bar-track"><span class="zone-bar-fill" style={{ width: `${Math.min(100, Math.round(z.pct))}%` }} /></div>
          <span class="zone-val">{z.pct.toFixed(0)}% · {z.sec.toFixed(1)}초</span>
        </div>
      ))}
    </div>
  ) : null;
  const tag = session.imported ? 'IMPORTED' : session.testMode || session.demo ? 'TEST' : 'SESSION';
  const chartDetail = !!st.chartDetail;

  return (
    <div class="report review rd-report studio-screen">
      <div class="print-doc-header"><span>인터뷰 스튜디오 · 셀프 모니터링 리포트</span><span>100% 로컬 분석 · 점수/평가 없음</span></div>
      <section class="report-strip" aria-label="세션 요약 및 측정 상태">
        <div class="report-strip-head">
          <div class="report-strip-meta">
            <div class="strip-title-row">
              <span class="soft-tag">{tag}</span>
              <h1>{session.settings.question || '제목 없는 연습'}</h1>
            </div>
            <div class="strip-sub-row">
              <p class="strip-date">{session.date} · {PRESETS[set.presetKey]?.label ?? '화상 면접'} · 총 {formatClock(r.durationSec)}{set.durationSec ? ` / 목표 ${formatClock(set.durationSec)}` : ''}</p>
              {allSessions.length > 1 ? (
                <select class="select session-switcher" id="session-switcher" aria-label="보관한 기록 전환" value={session.id}
                  onChange={(e) => actions.switchSession(e.currentTarget.value)}>
                  {allSessions.slice().reverse().map((x) => <option key={x.id} value={x.id}>{x.settings.question || '제목 없는 연습'} · {x.date}</option>)}
                </select>
              ) : null}
            </div>
          </div>
        </div>

        <MeasurementStatus session={session} />

        <div class="report-kpi-groups">
          <div class="kpi-group" aria-label="핵심 지표">
            <span class="kpi-group-title">핵심 지표</span>
            <div class="report-kpi-row">{primaryKpis.map((k) => <KpiPill key={k.label} {...k} />)}</div>
          </div>
          <div class="kpi-group kpi-group-secondary" aria-label="목소리 변화 폭 지표">
            <span class="kpi-group-title">변화 폭 지표 (상세 해석 참고)</span>
            <div class="report-kpi-row">{secondaryKpis.map((k) => <KpiPill key={k.label} {...k} />)}</div>
          </div>
        </div>

        <details class="kpi-guide-details">
          <summary>지표 의미 · 계산 방식 · 스스로 확인해 볼 질문</summary>
          <div class="kpi-guide-grid">
            {METRIC_GUIDES.map((g) => (
              <div class="kpi-guide-item" key={g.name}>
                <b>{g.name}</b>
                <p>{g.what}</p>
                <small>계산: {g.calc}</small>
                <small class="kpi-guide-ask">확인 질문: {g.ask}</small>
              </div>
            ))}
          </div>
        </details>
      </section>

      <Findings review={r} settings={set} onSeek={actions.seek} />

      <div class="report-workspace">
        <section class="report-stage-col" aria-label="녹화 재생 및 타임라인">
          <VideoPlayer session={session} rate={st.playbackRate} actions={actions} />
          <div class="rd-timeline-panel">
            <div class="timeline-head">
              <div class="rd-chart-legend">
                <strong class="print-section-title">시간별 목소리와 시선</strong>
                <span><i class="legend-in" />참고 범위 안</span>
                <span><i class="legend-out" />범위 밖</span>
                <span><i class="legend-none" />미측정</span>
                <span><i class="legend-band" />참고 범위 띠</span>
                <span><i class="legend-zero" />0 기준선</span>
              </div>
              <div class="timeline-head-right">
                <button type="button" id="chart-mode-toggle" class="chart-mode-toggle" aria-pressed={String(chartDetail)}
                  onClick={() => actions.setChartDetail(!chartDetail)}>
                  {chartDetail ? '기본 보기 (3줄)' : '상세 보기 (+고개·눈·높낮이)'}
                </button>
                <Clock live={live} />
              </div>
            </div>
            <div class="chart" id="report-chart" data-detail={String(chartDetail)} role="img"
              aria-label={chartDetail ? '시선·고개·눈·속도·크기·높낮이 그래프. 클릭하거나 아래 슬라이더로 위치를 선택할 수 있습니다.' : '시선·속도·크기 기본 그래프. 상세 보기로 고개·눈·높낮이를 펼칠 수 있습니다.'} />
            <Scrub live={live} duration={r.durationSec} onSeek={actions.seek} />
            <div class="timeline-foot">
              <SampleDescription live={live} describe={describe} />
              <div class="timeline-foot-row">
                <p class="shortcut-hint" aria-label="키보드 단축키"><kbd>Space</kbd> 재생 · <kbd>←</kbd><kbd>→</kbd> 1초 · <kbd>Shift</kbd>+<kbd>←</kbd><kbd>→</kbd> 5초</p>
                <details class="chart-guide-details">
                  <summary>그래프 읽는 법</summary>
                  <ul>
                    <li><b>시선 · 고개 · 눈:</b> ‘시선’은 고개 방향과 눈 방향을 합쳐 정면 범위 안/밖을 표시합니다. 상세 보기에서 고개와 눈을 따로 확인할 수 있습니다.</li>
                    <li><b>크기(dB):</b> 점선 <b>0</b>은 준비 확인 때 잰 내 평소 목소리입니다. 연한 띠가 참고 범위이며, ±20 dB를 넘는 값은 축 상·하단 끝에 점으로 고정 표시됩니다.</li>
                    <li><b>높낮이(반음, 상세 보기):</b> 점선 <b>0</b>은 이번 연습의 중앙 목소리 높이({r.pitchRefHz ? `${Math.round(r.pitchRefHz)}Hz` : '검출 없음'})입니다. 상단 ‘음높이 변화’는 이 선이 0 주변에서 얼마나 오르내렸는지 요약한 값이며, ±8반음 밖은 축 끝에 표시됩니다.</li>
                  </ul>
                </details>
              </div>
            </div>
          </div>
        </section>

        <aside class="report-inspector" aria-label="구간 탐색 · 메모 · 비교">
          <Tabs id="inspector" label="리포트 인스펙터" selected={st.tab} onSelect={actions.setTab} items={[
            {
              id: 'moments',
              label: `구간 탐색 (${r.intervals.length})`,
              content: (
                <>
                  {zones}
                  <div class="print-moments-box">
                    <h3 class="print-section-title">구간 탐색 ({r.intervals.length})</h3>
                    <Moments review={r} st={st} actions={actions} />
                  </div>
                </>
              ),
            },
            { id: 'memo', label: '메모', content: <Memo st={st} actions={actions} /> },
            { id: 'compare', label: '비교 · 기준', content: <Compare session={session} previous={previous} previousId={st.previousId} actions={actions} /> },
          ]} />
        </aside>
      </div>
    </div>
  );
}
