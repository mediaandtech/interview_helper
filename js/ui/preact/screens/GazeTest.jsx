// ④ 시선 인식 점검 화면(Preact). 결과는 일치 비율 표로만 보여 주며 통과·점수 판정은 하지 않습니다.
import { useStore } from '../store.js';
import { Button, DataTable } from '../components/primitives.jsx';
import { Progress } from '../components/meters.jsx';

const pct = (v) => `${v.toFixed(1)}%`;

export function GazeTestActions({ actions }) {
  return <Button id="gt-exit" variant="outline" size="sm" icon="arrowLeft" onClick={actions.exit}>대기실로</Button>;
}

function Results({ st, actions }) {
  const rows = st.results.map((r) => [
    `${r.title}${r.skipped ? ' (건너뜀)' : ''}`,
    r.skipped ? '—' : pct(r.blend.matchPct),
    r.skipped ? '—' : r.iris.usedIris ? pct(r.iris.matchPct) : '홍채 기준 없음',
    r.skipped ? '—' : pct(r.unknownPct),
    r.firstMatchSec == null ? '—' : `${r.firstMatchSec.toFixed(2)}초`,
  ]);
  return (
    <>
      <header>
        <h2>같은 표본으로 두 방식 비교</h2>
        <p>일치 비율은 측정 시간 전체를 분모로 사용합니다. 첫 일치 시간에는 사용자 반응과 평활화 지연이 포함됩니다.</p>
      </header>
      <section class="flex flex-col gap-3.5">
        <div class="intervals">
          <DataTable caption="안내 동작별 계산 방식 일치 비율" columns={['안내 동작', '기본 일치', '홍채 일치', '선택 방식 미측정', '시작→첫 일치']} rows={rows} cellClass={['', 'num-cell', 'num-cell', 'num-cell', 'num-cell']} />
        </div>
        <p class="hint">눈 감김·가림 확인은 시선 미측정 비율이 높을 수 있습니다. 보정값을 이 표본으로 다시 학습하거나 계산 방식을 자동 선택하지 않습니다. 손 가림은 영상 추정이라 확정적으로 감지되지 않을 수 있습니다.</p>
        <div class="flex flex-wrap items-center gap-2">
          <Button id="gt-use-blend" variant="outline" onClick={() => actions.chooseMethod('blendshape')}>기본 방식 사용</Button>
          <Button id="gt-use-iris" variant="outline" disabled={!st.irisAvailable} onClick={() => actions.chooseMethod('iris')}>홍채 방식 사용 · 실험</Button>
          <Button id="gt-export" variant="outline" icon="download" onClick={actions.exportResults}>결과 다운로드</Button>
        </div>
        <p id="gt-selected" class="hint" role="status">{st.selected}</p>
      </section>
    </>
  );
}

export function GazeTestScreen({ store, actions }) {
  const st = useStore(store);
  return (
    <div class="gtest studio-screen">
      <div class="gaze-workspace">
        <div class="cam" id="gt-cam">
          <div class="cam-canvas" id="gt-cam-canvas" />
          <span class="video-corner">GAZE CHECK / CAMERA</span>
        </div>
        <aside class="gaze-panel" aria-label="시선 인식 점검 안내">
          <div class="gaze-panel-head">
            <span class="soft-tag" id="gt-count">{st.count}</span>
            <h1 class="gt-title" id="gt-title">{st.title}</h1>
            <p id="gt-say">{st.say}</p>
          </div>
          <div id="gt-progress"><Progress value={st.progress} label="점검 단계 진행" /></div>
          <p id="gt-phase" role="status">{st.phaseText}</p>
          <div class="gt-now"><span>안정화 방향</span><b id="gt-now">{st.now}</b></div>
          <div class="gt-meta">
            <p class="hint" id="gt-raw">{st.raw}</p>
            <p class="hint" id="gt-source">{st.source}</p>
          </div>
          <div class="gt-start-actions">
            <Button id="gt-start" hidden={st.startHidden} onClick={actions.begin}>{st.startLabel}</Button>
            <Button id="gt-skip" variant="outline" hidden={st.skipHidden} onClick={actions.skip}>이 단계 건너뛰기</Button>
          </div>
          <div id="gt-result" class="gt-result-box">{st.results ? <Results st={st} actions={actions} /> : null}</div>
          <details class="inspector-details">
            <summary>실시간 원시 신호 보기</summary>
            <pre class="gaze-values" id="gt-values">{st.values}</pre>
          </details>
        </aside>
      </div>
    </div>
  );
}
