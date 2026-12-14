// ③ 분석 리포트 화면(Preact). 영상·타임라인을 앞에 두고 구간·메모·비교를 보조 인스펙터로 둡니다.
// 재생 위치(t)는 좁은 live 저장소로 구독해 시계·슬라이더·설명만 다시 그립니다. <video> 는 다시 만들지 않습니다.
import { useRef } from 'preact/hooks';
import { PRESETS, REVIEW } from '../../../config.js';
import { useStore } from '../store.js';
import { formatClock } from '../../../util/time.js';
import { intervalCategory, rangeLevel, levelWord } from '../../../analysis/review.js';
import { Button, Icon, Field, Card, KpiPill, InfoRow, EmptyState, DataTable } from '../components/primitives.jsx';
import { Tabs } from '../components/Tabs.jsx';

const valueText = (value, unit = '', digits = 0) => (value == null ? '측정 없음' : `${value.toFixed(digits)}${unit}`);
const RATES = [0.75, 1, 1.25, 1.5];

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

function VideoPlayer({ session, rate, actions }) {
  if (!session.url) return null;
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

function Moments({ review, filter, selected, actions }) {
  const counts = { gaze: 0, rate: 0, volume: 0 };
  for (const it of review.intervals) counts[intervalCategory(it.label)]++;
  const filters = [
    { key: 'all', label: `전체 (${review.intervals.length})` },
    ...(counts.gaze ? [{ key: 'gaze', label: `시선 (${counts.gaze})` }] : []),
    ...(counts.rate ? [{ key: 'rate', label: `속도 (${counts.rate})` }] : []),
    ...(counts.volume ? [{ key: 'volume', label: `음량 (${counts.volume})` }] : []),
  ];
  if (!review.intervals.length) return <EmptyState title="표시할 구간이 없습니다." text="참고 범위 밖 구간이 없거나 측정 표본이 부족합니다." />;
  return (
    <>
      {filters.length > 2 ? (
        <div class="moment-filters" role="group" aria-label="주목 구간 필터">
          {filters.map((f) => <button type="button" key={f.key} class="filter-chip" data-filter-cat={f.key} aria-pressed={String(f.key === filter)} onClick={() => actions.setFilter(f.key)}>{f.label}</button>)}
        </div>
      ) : null}
      <div class="rd-moment-list">
        {review.intervals.map((it, idx) => {
          const cat = intervalCategory(it.label);
          return (
            <button type="button" key={`${it.start}-${idx}`} class="moment-chip" data-seek={it.start} data-end={it.end} data-cat={cat}
              data-selected={selected === idx ? 'true' : undefined} hidden={filter !== 'all' && cat !== filter}
              aria-current={selected === idx ? 'true' : undefined} onClick={() => actions.selectMoment(it, idx)}>
              <span class="moment-number">{String(idx + 1).padStart(2, '0')}</span>
              <b>{formatClock(it.start)}</b>
              <span class="moment-label">{it.label}</span>
              <span class="moment-dur">{it.dur.toFixed(1)}초</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

function Memo({ st, actions }) {
  const noteRef = useRef(null);
  const add = () => {
    const input = noteRef.current;
    if (!input) return;
    if (actions.addMarker(input.value)) input.value = '';
    else input.focus();
  };
  return (
    <div class="memo-stack" id="memo">
      <div class="flex flex-col gap-2 print-memo-markers">
        <h3 class="print-section-title">시점별 메모</h3>
        <label class="label" for="marker-note">현재 시점에 메모 남기기</label>
        <div class="rd-note-input">
          <input class="input" type="text" id="marker-note" maxLength={500} placeholder="예: 이 부분에서 말이 빨라짐" ref={noteRef}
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
        <label class="label" for="reflection">전체 회고 · 잘한 점과 바꿔볼 점</label>
        <textarea class="textarea" id="reflection" rows={5} maxLength={10000} placeholder="녹화와 타임라인을 보며 스스로 느낀 점을 기록하세요."
          defaultValue={st.reflection} onInput={(e) => actions.setReflection(e.currentTarget.value)} />
        <p class="print-note" data-empty={st.reflection.trim() ? undefined : 'true'}>{st.reflection}</p>
        <p class="hint" id="note-state" role="status">{st.noteState}</p>
      </div>
    </div>
  );
}

function Compare({ session, previous, previousId, actions }) {
  const prev = previous.find((x) => x.id === previousId);
  const r = session.review, s = session.settings;
  const rows = prev ? [
    ['정면 범위 안', valueText(prev.review.frontalPct, '%'), valueText(r.frontalPct, '%')],
    ['말하기 속도 (평균)', valueText(prev.review.avgRate, ' 음절/분'), valueText(r.avgRate, ' 음절/분')],
    ['기준 대비 음량', valueText(prev.review.avgDeltaDb, ' dB', 1), valueText(r.avgDeltaDb, ' dB', 1)],
    ['음량 변화 폭', valueText(prev.review.volumeStdDb, ' dB', 1), valueText(r.volumeStdDb, ' dB', 1)],
    ['음높이 변화', valueText(prev.review.pitchSt, ' 반음', 1), valueText(r.pitchSt, ' 반음', 1)],
    ['모니터링 시간', formatClock(prev.review.durationSec), formatClock(r.durationSec)],
  ] : [];
  let content;
  if (prev) {
    content = (
      <>
        <p>{prev.date} · 설정 {formatClock(prev.settings.durationSec)} · 속도 참고 {prev.settings.rateMin}~{prev.settings.rateMax}</p>
        <p class="hint">{prev.settings.calib?.kind === 'precise' ? '정밀 보정' : '기본 보정'} · {prev.settings.eyeMethod === 'iris' ? '홍채 방식(실험)' : '기본 눈 방향 방식'}. 장치·보정 기준은 연습마다 달라질 수 있습니다. 수치 차이의 의미는 직접 판단하세요.</p>
        <div class="compare-table-wrap"><DataTable columns={['관찰 항목', '이전 기록', '현재 기록']} rows={rows} cellClass={['', 'num-cell', 'num-cell curr-cell']} /></div>
        {prev.url
          ? <video id="previous-player" controls playsinline preload="metadata" src={prev.url} aria-label="이전 기록 재생" onPlay={() => actions.pauseOther('answer-player')} />
          : <EmptyState title="녹화가 없어요" text={prev.media.message || '녹화 파일이 없습니다.'} />}
        <h3>이전 기록 메모</h3>
        <p class="saved-note">{prev.reflection || '남긴 메모 없음'}</p>
        <ul>{prev.markers.map((m, i) => <li key={i}>{formatClock(m.t)} · {m.text}</li>)}</ul>
      </>
    );
  } else if (previousId) content = null;
  else if (!session.demo && !s.question) content = <p class="hint">제목을 넣고 시작하면 같은 제목의 기록끼리 비교할 수 있어요.</p>;
  else content = <p class="hint">같은 제목으로 다시 연습하면 이전 실제 기록과 나란히 비교할 수 있습니다.</p>;

  const calibValue = s.calib?.screenModel?.usable ? `개인화 ${s.calib.screenModel.targetCount}지점 화면 모델` : s.calib?.kind === 'precise' ? '개인별 정밀 보정' : '기본 정면 보정';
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
      <Card className="rd-calibration-panel" title="측정 기준">
        <InfoRow label="보정 방식" value={calibValue} />
        {s.calib?.validation ? <InfoRow label="보정 검증 결과" value={`오차 ${(s.calib.validation.meanError * 100).toFixed(1)}% · 적중 ${s.calib.validation.zoneMatchPct.toFixed(0)}%`} /> : null}
        {r.avgIrisDist != null ? <InfoRow label="평균 눈동자 이동" value={`${r.avgIrisDist.toFixed(3)} 눈너비`} /> : null}
        <InfoRow label="눈 방향 계산" value={s.eyeMethod === 'iris' ? '홍채 방식 · 실험' : '기본 눈 방향 신호'} />
        <InfoRow label="고개 허용 범위" value={`±${s.gazeLimits?.yawDeg ?? 15}° / ±${s.gazeLimits?.pitchDeg ?? 12}°`} />
        <InfoRow label="시선 미측정 · 공백" value={`${r.gazeUnknownSec.toFixed(1)}초`} />
        <p class="hint">수치는 답변의 점수나 합격 기준이 아닙니다. 영상과 함께 직접 판단하세요.</p>
      </Card>
    </div>
  );
}

const pct = (sec, total) => Math.round((100 * sec) / total);
const span = (x) => `${formatClock(x.start)}–${formatClock(x.end)}`;

/** 관찰 요약: 참고 범위 밖이었던 시간과 가장 긴 구간을 사실로만 적습니다(점수·권고 없음). */
function Findings({ review: r, settings: s, onSeek }) {
  const longest = (test) => r.intervals.filter((x) => test(x.label)).sort((a, b) => b.dur - a.dur)[0];
  const rows = [];
  const range = (key, name, basis) => {
    const g = r.ranges?.[key];
    if (!g?.totalSec) return rows.push({ key, name, text: '측정된 구간이 없습니다.', basis });
    const parts = ['farAbove', 'slightAbove', 'slightBelow', 'farBelow']
      .filter((l) => g[`${l}Sec`] >= 0.5).map((l) => `${levelWord(key, l)} ${pct(g[`${l}Sec`], g.totalSec)}%`);
    rows.push({
      key, name, basis, out: parts.length > 0,
      text: parts.length ? `측정된 ${g.totalSec.toFixed(0)}초 중 참고 범위 안 ${pct(g.inSec, g.totalSec)}% · ${parts.join(' · ')}` : `측정된 ${g.totalSec.toFixed(0)}초 동안 참고 범위 안에 있었습니다.`,
      long: longest((l) => intervalCategory(l) === key),
    });
  };
  range('rate', '말하기 속도', `참고 ${s.rateMin}–${s.rateMax}음절/분 · 범위에서 ${REVIEW.slightRate}음절/분까지는 '조금' · 듣기 편한 속도 연구(1분에 약 300음절 안팎)를 바탕으로 한 범위`);
  range('volume', '목소리 크기', `참고 ${r.ranges?.volume?.lo}~${r.ranges?.volume?.hi > 0 ? '+' : ''}${r.ranges?.volume?.hi} dB · 범위에서 ${REVIEW.slightDb} dB까지는 '조금' · 준비 확인 때 평소 목소리를 0으로 한 차이`);
  if (r.frontalPct != null) {
    const out = 100 - r.frontalPct;
    rows.push({
      key: 'gaze', name: '시선', basis: '화면(상대) 쪽을 본 시간 기준', out: out >= 1,
      text: `얼굴이 측정된 ${r.faceCoverageSec.toFixed(0)}초 중 정면 범위 안 ${r.frontalPct.toFixed(0)}% · 밖 ${out.toFixed(0)}%`,
      long: longest((l) => l === '정면 참고 범위 밖'),
    });
  }
  if (s.durationSec) {
    const d = r.durationSec - s.durationSec;
    rows.push({ key: 'time', name: '시간', basis: '준비 때 정한 목표 시간 기준', out: Math.abs(d) >= 5,
      text: `총 ${formatClock(r.durationSec)} · 목표 ${formatClock(s.durationSec)}보다 ${formatClock(Math.abs(d))} ${d >= 0 ? '길었습니다' : '짧았습니다'}.` });
  }
  return (
    <section class="report-findings card" aria-label="관찰 요약">
      <header><h2>관찰 요약</h2><span class="hint">참고 범위와 비교한 사실만 적습니다. 점수나 합격 기준이 아닙니다.</span></header>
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
  const signed = (v) => `${v > 0 ? '+' : ''}${v}`;
  const volRange = set.volMin != null ? `참고 ${signed(set.volMin)}~${signed(set.volMax)} dB · ` : '';
  // 화면에 보이는 반올림 값으로 비교합니다(299.6 이 '300 · 느림'으로 보이지 않게).
  const side = (kind, raw, lo, hi, slight, digits = 0) => {
    if (raw == null || lo == null) return '';
    const l = rangeLevel(Number(raw.toFixed(digits)), lo, hi, slight); // 보이는 반올림 값으로 비교
    return ` · ${levelWord(kind, l)}`;
  };;
  const kpis = [
    { label: '정면 범위 안', value: valueText(r.frontalPct, '%'), sub: `유효 시선 ${r.faceCoverageSec.toFixed(1)}초` },
    { label: '말하기 속도 (음절/분)', value: valueText(r.avgRate) + side('rate', r.avgRate, set.rateMin, set.rateMax, REVIEW.slightRate), sub: `참고 ${set.rateMin}–${set.rateMax}${set.readRate ? ` · 읽기 ${Math.round(set.readRate)}` : ''}` },
    { label: '기준 대비 음량', value: valueText(r.avgDeltaDb, ' dB', 1) + side('volume', r.avgDeltaDb, r.ranges?.volume?.lo, r.ranges?.volume?.hi, REVIEW.slightDb, 1), sub: `${volRange}발화 ${r.speakingSec.toFixed(1)}초` },
    { label: '음량 변화 폭', value: valueText(r.volumeStdDb, ' dB', 1), sub: '발화 중 음량이 달라진 폭' },
    { label: '음높이 변화', value: valueText(r.pitchSt, ' 반음', 1), sub: '발화 중 분산 정도' },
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

  return (
    <div class="report review rd-report studio-screen">
      <div class="print-doc-header"><span>인터뷰 스튜디오 · 셀프 모니터링 리포트</span><span>100% 로컬 분석 · 점수/평가 없음</span></div>
      <section class="report-strip" aria-label="세션 요약">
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
        <div class="report-kpi-row">{kpis.map((k) => <KpiPill key={k.label} {...k} />)}</div>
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
              </div>
              <Clock live={live} />
            </div>
            <div class="chart" id="report-chart" role="img" aria-label="시선·고개·눈·속도·음량·음높이 그래프. 클릭하거나 아래 슬라이더로 위치를 선택할 수 있습니다." />
            <Scrub live={live} duration={r.durationSec} onSeek={actions.seek} />
            <div class="timeline-foot">
              <SampleDescription live={live} describe={describe} />
              <p class="shortcut-hint" aria-label="키보드 단축키"><kbd>Space</kbd> 재생 · <kbd>←</kbd><kbd>→</kbd> 1초 · <kbd>Shift</kbd>+<kbd>←</kbd><kbd>→</kbd> 5초</p>
            </div>
          </div>
        </section>

        <aside class="report-inspector" aria-label="구간 · 메모 · 비교">
          <Tabs id="inspector" label="리포트 인스펙터" selected={st.tab} onSelect={actions.setTab} items={[
            { id: 'moments', label: `주목 구간 (${r.intervals.length})`, content: <>
              {zones}
              <div class="print-moments-box">
                <h3 class="print-section-title">주목 구간 ({r.intervals.length})</h3>
                <p class="inspector-hint">항목을 누르면 해당 시점으로 바로 이동합니다.</p>
                <Moments review={r} filter={st.filter} selected={st.selectedMoment} actions={actions} />
              </div>
            </> },
            { id: 'memo', label: '메모', content: <Memo st={st} actions={actions} /> },
            { id: 'compare', label: '비교 · 기준', content: <Compare session={session} previous={previous} previousId={st.previousId} actions={actions} /> },
          ]} />
        </aside>
      </div>
    </div>
  );
}
