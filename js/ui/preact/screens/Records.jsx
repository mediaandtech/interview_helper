// 연습 기록 목록(Preact). 이 브라우저에 저장된 기록을 최신순으로 보여 주고, 누르면 리포트를 엽니다.
import { useState } from 'preact/hooks';
import { useStore } from '../store.js';
import { formatClock } from '../../../util/time.js';
import { Button, IconButton, Icon, EmptyState } from '../components/primitives.jsx';

const pct = (v) => (v == null ? '—' : `${Math.round(v)}%`);

/** 바이트 → 사람이 읽는 크기 */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024 * 1024) return '1MB 미만';
  const mb = bytes / (1024 * 1024);
  return `약 ${mb >= 1024 ? `${(mb / 1024).toFixed(1)}GB` : `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)}MB`}`;
}

function StorageLine({ storage }) {
  if (!storage) return null;
  return (
    <p class="records-storage" data-persisted={String(storage.persisted)}>
      이 사이트가 쓰는 저장 공간 {formatBytes(storage.usage)} ·{' '}
      {storage.persisted ? '브라우저가 임의로 지우지 않도록 보호됨' : '저장 공간이 부족하면 브라우저가 오래된 데이터를 지울 수 있음'}
    </p>
  );
}
const num = (v) => (v == null ? '—' : `${Math.round(v)}`);

export function RecordsActions({ store, actions }) {
  const st = useStore(store);
  return (
    <>
      <Button id="records-new" size="sm" icon="setup" onClick={actions.newPractice}>새 연습</Button>
      <Button id="records-clear" size="sm" variant="outline" icon="trash" disabled={!st.sessions.length} onClick={actions.clearAll}>모두 지우기</Button>
    </>
  );
}

function RecordRow({ session: s, sameCount, actions }) {
  const r = s.review ?? {};
  const title = s.settings?.question || '제목 없는 연습';
  const tag = s.imported ? 'IMPORTED' : s.testMode ? 'TEST' : 'SESSION';
  const notes = (s.markers?.length ?? 0) + (s.reflection?.trim() ? 1 : 0);
  return (
    <li class="record-row">
      <button type="button" class="record-open" onClick={() => actions.open(s.id)} aria-label={`${title} · ${s.date} 리포트 열기`}>
        <span class="record-main">
          <span class="record-title-row"><span class="soft-tag">{tag}</span><b class="record-title">{title}</b></span>
          <span class="record-sub">{s.date} · 총 {formatClock(r.durationSec ?? 0)}{sameCount > 1 ? ` · 같은 질문 ${sameCount}회` : ''}</span>
        </span>
        <span class="record-stats">
          <span class="record-stat"><small>정면 범위 안</small><b>{pct(r.frontalPct)}</b></span>
          <span class="record-stat"><small>말하기 속도</small><b>{num(r.avgRate)}</b></span>
          <span class="record-stat"><small>메모</small><b>{notes}</b></span>
          <span class="record-media" data-has={String(!!s.url)}>
            <Icon name={s.url ? 'camera' : 'eyeOff'} size="sm" />{s.url ? '녹화 있음' : '녹화 없음'}
          </span>
        </span>
        <Icon name="arrowRight" size="sm" className="record-go" />
      </button>
      <IconButton icon="trash" label="이 기록 삭제" className="record-delete" onClick={() => actions.remove(s.id)} />
    </li>
  );
}

export function RecordsScreen({ store, actions }) {
  const st = useStore(store);
  const counts = new Map();
  for (const s of st.sessions) {
    const q = s.settings?.question;
    if (q) counts.set(q, (counts.get(q) ?? 0) + 1);
  }
  const [filter, setFilter] = useState('');
  const active = counts.has(filter) ? filter : ''; // 걸러 둔 제목의 기록을 모두 지우면 전체로 돌아갑니다.
  const shown = active ? st.sessions.filter((s) => s.settings?.question === active) : st.sessions;
  return (
    <div class="records studio-screen">
      <header class="records-head">
        <h1>연습 기록</h1>
        <p>측정값·메모는 최근 {st.limits.maxSessions}개, 녹화는 그중 최근 {st.limits.maxRecordings}개까지 이 브라우저에 자동 저장됩니다. 서버로 보내지 않으며, 함께 쓰는 컴퓨터라면 다 본 뒤 지워 주세요.</p>
        <StorageLine storage={st.storage} />
      </header>
      {counts.size ? (
        <label class="records-filter">
          <span>제목별 보기</span>
          <select class="select" id="records-filter" value={active} onChange={(e) => setFilter(e.currentTarget.value)}>
            <option value="">전체 ({st.sessions.length})</option>
            {[...counts].map(([q, n]) => <option key={q} value={q}>{q} ({n})</option>)}
          </select>
        </label>
      ) : null}
      {st.sessions.length ? (
        <ul class="records-list" aria-label="저장된 연습 기록">
          {shown.map((s) => <RecordRow key={s.id} session={s} sameCount={counts.get(s.settings?.question) ?? 0} actions={actions} />)}
        </ul>
      ) : (
        <div class="records-empty">
          {st.loading
            ? <EmptyState title="기록을 불러오는 중…" text="" />
            : (
              <EmptyState title="아직 저장된 기록이 없어요" text="연습을 마치면 여기에 자동으로 저장됩니다.">
                <Button icon="setup" onClick={actions.newPractice}>연습 준비로</Button>
              </EmptyState>
            )}
        </div>
      )}
    </div>
  );
}
