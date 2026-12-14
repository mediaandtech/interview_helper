// 상태 카탈로그: 실제 앱이 쓰는 Preact 공통 컴포넌트를 정상·비활성·진행 중·오류·빈 상태로 보여 줍니다.
import { render } from 'preact';
import { useState } from 'preact/hooks';
import { THEME, SERIES_COLORS, CALIB } from '../../config.js';
import {
  Button, IconButton, Field, Switch, Segmented, Card, Badge, DeviceChip, KpiPill, InfoRow, EmptyState, DataTable,
  Tabs, Dialog, confirmDialog, Gauge, Progress, MiniGazeMap, MetricCard, Checklist,
} from './components/index.js';

function Section({ id, title, description, children, stage = false }) {
  return (
    <section class={`sg-section${stage ? ' sg-stage' : ''}`} aria-labelledby={`${id}-h`}>
      <header class="sg-head"><h2 id={`${id}-h`}>{title}</h2>{description ? <p>{description}</p> : null}</header>
      {children}
    </section>
  );
}

const SWATCHES = [
  ['--background', '펄 면'], ['--card', '종이'], ['--foreground', '잉크'], ['--muted-foreground', '보조 글자'],
  ['--primary', '깊은 청록 · 주 동작'], ['--accent', '선택 면'], ['--stage', '차콜 무대'], ['--stage-raise', '무대 패널'],
  ['--live', '무대 강조'], ['--destructive', '파괴적 동작 · 녹화'], ['--wash-mint', '배경 민트'], ['--wash-cyan', '배경 시안'], ['--wash-lilac', '배경 라일락'],
];

function Catalog() {
  const [dur, setDur] = useState('2');
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState('');
  return (
    <>
      <header class="sg-hero">
        <h1>인터뷰 스튜디오 디자인 시스템</h1>
        <p>준비·리포트는 펄 화이트 작업 면, 실시간 모니터링은 잉크 차콜 무대를 씁니다. 아래 부품은 앱 화면과 같은 Preact 컴포넌트입니다.</p>
      </header>

      <Section id="color" title="색과 재질" description="그라데이션은 배경·브랜드에만 씁니다. 측정 데이터와 녹화 상태 색과 섞지 않습니다.">
        <ul class="sg-swatches">
          {SWATCHES.map(([v, name]) => (
            <li key={v}><span class="sg-chip" style={{ background: `var(${v})` }} /><b>{name}</b><code>{v}</code></li>
          ))}
        </ul>
        <div class="sg-wash" aria-hidden="true"><span>준비 화면 배경 재질</span></div>
        <p class="hint">그래프 계열: 속도 {SERIES_COLORS.rate} · 음량 {SERIES_COLORS.volume} · 정면 안 {SERIES_COLORS.gazeIn} · 범위 밖 {SERIES_COLORS.gazeOut} · 미측정 {SERIES_COLORS.gazeNone} (p5 THEME.bg {THEME.bg})</p>
      </Section>

      <Section id="utilities" title="Tailwind 토큰 유틸리티" description="css/tailwind.css 의 @theme 매핑으로 같은 토큰을 유틸리티 클래스로도 씁니다.">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="surface-card bg-card p-4 text-sm">surface-card · bg-card</div>
          <div class="rounded-surface border border-border bg-background p-4 text-sm text-muted-foreground">bg-background · text-muted-foreground</div>
          <div class="surface-stage rounded-stage bg-stage p-4 text-sm text-live">surface-stage · bg-stage · text-live</div>
        </div>
      </Section>

      <Section id="type" title="글자">
        <div class="sg-type">
          <p class="sg-display">면접 연습 준비</p>
          <p class="sg-title">분석 리포트 제목 24</p>
          <p>본문 15 — 질문과 목표 시간만 정하고 바로 카메라·마이크를 확인합니다.</p>
          <p class="hint">보조 13 — 수치는 평가 기준이 아닙니다.</p>
          <p class="stat-value sg-num">02:00 · 288 · −4.0 dB</p>
        </div>
      </Section>

      <Section id="buttons" title="버튼" description="조작 요소는 10px 곡률, 누르면 140ms 눌림 피드백이 있습니다.">
        <div class="sg-row">
          <Button>모니터링 시작</Button>
          <Button variant="outline">다시 측정</Button>
          <Button variant="ghost">← 설정</Button>
          <Button variant="destructive" icon="stop">모니터링 끝내기 (Esc)</Button>
          <Button size="sm" variant="outline" icon="download">녹화 다운로드</Button>
          <Button size="lg">다음: 장치 확인</Button>
        </div>
        <div class="sg-row">
          <Button disabled>모니터링 시작</Button>
          <Button loading>장치 켜는 중…</Button>
          <Button variant="outline" aria-pressed="true" data-active="true">테스트 모드 ON</Button>
          <IconButton icon="info" label="로컬 처리 및 보관 안내" />
          <IconButton icon="close" label="닫기" disabled />
        </div>
      </Section>

      <Section id="form" title="입력">
        <div class="sg-grid">
          <Field label="면접 질문 (선택)" htmlFor="sg-q" hint="같은 질문으로 다시 연습하면 이전 답변과 비교할 수 있어요.">
            <input class="input" id="sg-q" placeholder="예: 지원 동기를 말씀해 주세요" />
          </Field>
          <Field label="속도 최소 (음절/분)" htmlFor="sg-err" error="최대값보다 작아야 합니다.">
            <input class="input num" id="sg-err" type="number" value="400" />
          </Field>
          <Field label="목표 답변 시간">
            <Segmented name="sg-dur" label="목표 답변 시간" value={dur} onChange={setDur}
              options={['1', '2', '3', '5'].map((v) => ({ value: v, label: `${v}분` }))} />
          </Field>
          <div class="flex flex-col gap-2">
            <Switch id="sg-rec" label="영상 · 음성 녹화" hint="종료 후 녹화를 보며 복기합니다" />
            <Switch id="sg-focus" label="답변에만 집중" hint="말하는 동안 측정값을 숨깁니다" defaultChecked />
            <Switch id="sg-off" label="비활성 스위치" disabled />
          </div>
        </div>
      </Section>

      <Section id="tabs" title="탭 · 다이얼로그" description="← → 로 탭을 이동합니다. 다이얼로그는 닫으면 연 버튼으로 포커스가 돌아갑니다.">
        <div class="sg-grid">
          <Tabs id="sg-tabs" label="예시 탭" items={[
            { id: 'a', label: '주목 구간 (3)', content: <p class="hint sg-pad">항목을 누르면 해당 시점으로 이동합니다.</p> },
            { id: 'b', label: '메모', content: <textarea class="textarea sg-pad" aria-label="예시 메모" rows={2} /> },
            { id: 'c', label: '비교 · 기준', content: <div class="sg-pad"><InfoRow label="보정 방식" value="개인화 10지점 화면 모델" /></div> },
          ]} />
          <div class="sg-row">
            <Button variant="outline" onClick={() => setOpen(true)}>모달 열기</Button>
            <Button variant="outline" onClick={async () => setConfirmed((await confirmDialog({ title: '녹화 파일을 삭제할까요?', message: '현재 기록의 영상·음성만 삭제됩니다.', confirmLabel: '녹화 삭제' })) ? '삭제를 선택했습니다' : '취소했습니다')}>확인 대화상자</Button>
            <span class="hint" role="status">{confirmed}</span>
          </div>
        </div>
        <Dialog id="sg-modal" open={open} onClose={() => setOpen(false)} title="측정 기준 세부 설정"
          footer={<Button variant="outline" size="sm" onClick={() => setOpen(false)}>완료</Button>}>
          <p class="hint">Esc, 배경 클릭, 닫기 버튼으로 닫을 수 있습니다.</p>
        </Dialog>
      </Section>

      <Section id="status" title="상태 칩 · 요약 수치">
        <div class="sg-row">
          <DeviceChip icon="camera" label="카메라" />
          <DeviceChip icon="camera" label="카메라 확인 중…" state="active" />
          <DeviceChip icon="mic" label="마이크 −32 dB" state="ok" />
          <DeviceChip icon="camera" label="정면 인식 실패" state="warn" />
          <DeviceChip icon="mic" label="마이크 없음" state="off" />
          <Badge>TEST</Badge>
          <Badge variant="destructive">● REC</Badge>
        </div>
        <div class="report-kpi-row sg-kpis">
          <KpiPill label="정면 범위 안" value="82%" sub="유효 시선 41.2초" />
          <KpiPill label="말하기 속도" value="288" sub="음절/분 · 추정 평균" />
          <KpiPill label="음높이 변화" value="측정 없음" sub="발화 중 분산 정도" />
        </div>
      </Section>

      <Section id="stage" title="실시간 무대 부품" stage description="수치는 보간 없이 받은 값 그대로 표시합니다. 범위 밖이어도 실패 색을 쓰지 않습니다.">
        <div class="sg-grid">
          <MetricCard id="sg-rate" title="말하기 속도" numId="sg-rate-n" stateId="sg-rate-s" value="288" state="참고 범위 안">
            <Gauge min={180} max={420} lo={270} hi={330} left="느림" right="빠름" value={288} />
          </MetricCard>
          <MetricCard id="sg-vol" title="목소리 크기" numId="sg-vol-n" stateId="sg-vol-s" value="기준 대비 —" state="발화 미검출">
            <Gauge min={-15} max={15} lo={-6} hi={8} left="작음" right="큼" value={null} />
          </MetricCard>
          <div class="card metric gaze-metric">
            <div class="metric-head"><span class="metric-title">고개 · 눈 방향</span></div>
            <MiniGazeMap id="sg-map" zoneText="오른쪽 아래" screen={{ x: 0.85, y: 0.82, isLens: false, cell: { col: 1, row: 1 } }} />
          </div>
          <div class="sg-col">
            <Progress value={0.62} label="남은 시간 진행" />
            <Checklist items={[
              { key: 'face', title: `카메라 렌즈를 정면으로 바라보세요 (${CALIB.faceSec}초)`, state: 'done', hint: '정면 위치를 기록했어요.' },
              { key: 'voice', title: `평소 목소리로 문장을 읽어 주세요 (${CALIB.readSec}초)`, state: 'fail', hint: '목소리가 잘 들리지 않았어요. 조금 더 크게 다시 읽어 주세요.' },
            ]} />
          </div>
        </div>
      </Section>

      <Section id="empty" title="빈 상태 · 표">
        <div class="sg-grid">
          <Card title="이전 기록과 비교" description="같은 제목으로 기록한 세션">
            <EmptyState title="녹화가 없어요" text="녹화하지 않은 기록입니다. 측정값과 메모는 그대로 볼 수 있습니다." />
          </Card>
          <DataTable columns={['관찰 항목', '이전 기록', '현재 기록']} cellClass={['', 'num-cell', 'num-cell curr-cell']}
            rows={[['정면 범위 안', '74%', '82%'], ['말하기 속도 (평균)', '301 음절/분', '288 음절/분'], ['모니터링 시간', '01:52', '02:04']]} />
        </div>
      </Section>
    </>
  );
}

render(<Catalog />, document.getElementById('sg'));
