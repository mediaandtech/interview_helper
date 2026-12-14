import { test, expect } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import {
  Button, IconButton, Field, Switch, Segmented, Tabs, Dialog, confirmDialog,
  Gauge, Progress, MiniGazeMap, Checklist, DeviceChip, KpiPill, DataTable,
} from '../../js/ui/preact/components/index.js';

test('Button: loading keeps focusable name and blocks clicks; disabled is real disabled', () => {
  let clicks = 0;
  render(<><Button loading onClick={() => clicks++}>저장</Button><Button disabled>삭제</Button></>);
  const busy = screen.getByRole('button', { name: '저장' });
  expect(busy.getAttribute('aria-busy')).toBe('true');
  fireEvent.click(busy);
  expect(clicks).toBe(0);
  expect(screen.getByRole('button', { name: '삭제' }).disabled).toBe(true);
});

test('IconButton exposes an accessible name', () => {
  render(<IconButton icon="close" label="측정값 숨기기" />);
  expect(screen.getByRole('button', { name: '측정값 숨기기' })).toBeTruthy();
});

test('Field and Switch label their controls', () => {
  render(<>
    <Field label="면접 질문" htmlFor="q" hint="선택"><input id="q" /></Field>
    <Switch id="rec" label="영상 · 음성 녹화" hint="복기용" />
  </>);
  expect(screen.getByLabelText('면접 질문').id).toBe('q');
  const sw = screen.getByRole('switch');
  expect(sw.id).toBe('rec');
  fireEvent.click(screen.getByText('영상 · 음성 녹화'));
  expect(sw.checked).toBe(true);
});

test('Segmented is a radio group navigable with arrow keys', () => {
  function Host() {
    const [v, setV] = useState('2');
    return <Segmented name="d" label="목표 시간" value={v} onChange={setV}
      options={[{ value: '1', label: '1분' }, { value: '2', label: '2분' }, { value: '3', label: '3분' }]} />;
  }
  render(<Host />);
  const two = screen.getByRole('radio', { name: '2분' });
  expect(two.getAttribute('aria-checked')).toBe('true');
  expect(two.tabIndex).toBe(0);
  fireEvent.keyDown(two, { key: 'ArrowRight' });
  expect(screen.getByRole('radio', { name: '3분' }).getAttribute('aria-checked')).toBe('true');
  fireEvent.keyDown(screen.getByRole('radio', { name: '3분' }), { key: 'ArrowRight' });
  expect(screen.getByRole('radio', { name: '1분' }).getAttribute('aria-checked')).toBe('true');
});

test('Tabs: arrow keys move selection and inactive panels stay mounted (input state kept)', () => {
  render(<Tabs id="ins" items={[
    { id: 'a', label: '주목 구간', content: <p>구간</p> },
    { id: 'b', label: '메모', content: <textarea aria-label="회고" /> },
  ]} />);
  const memoBox = screen.getByLabelText('회고');
  memoBox.value = '메모 유지';
  const first = screen.getByRole('tab', { name: '주목 구간' });
  fireEvent.keyDown(first, { key: 'ArrowRight' });
  const memoTab = screen.getByRole('tab', { name: '메모' });
  expect(memoTab.getAttribute('aria-selected')).toBe('true');
  expect(document.activeElement).toBe(memoTab);
  expect(document.getElementById('ins-panel-a').hidden).toBe(true);
  fireEvent.keyDown(memoTab, { key: 'Home' });
  expect(first.getAttribute('aria-selected')).toBe('true');
  expect(screen.getByLabelText('회고').value).toBe('메모 유지');
});

test('Dialog: opens modally, closes on Esc/close button, and restores focus to the opener', async () => {
  function Host() {
    const [open, setOpen] = useState(false);
    return <>
      <button onClick={() => setOpen(true)}>세부 기준</button>
      <Dialog id="dlg" open={open} onClose={() => setOpen(false)} title="측정 기준"><input aria-label="속도" /></Dialog>
    </>;
  }
  render(<Host />);
  const opener = screen.getByRole('button', { name: '세부 기준' });
  opener.focus();
  await act(() => { fireEvent.click(opener); });
  const dlg = document.getElementById('dlg');
  expect(dlg.open).toBe(true);
  await act(() => { fireEvent(dlg, new Event('cancel', { cancelable: true })); });
  expect(dlg.open).toBe(false);
  await act(() => new Promise((r) => setTimeout(r, 0)));
  expect(document.activeElement).toBe(opener);
  await act(() => { fireEvent.click(opener); });
  await act(() => { fireEvent.click(dlg.querySelector('[data-close-dialog]')); });
  expect(dlg.open).toBe(false);
});

test('confirmDialog resolves true on confirm, false on cancel, and removes itself', async () => {
  let p;
  await act(() => { p = confirmDialog({ title: '녹화 파일을 삭제할까요?', message: '영상만 삭제됩니다.', confirmLabel: '녹화 삭제' }); });
  expect(document.activeElement?.hasAttribute('data-confirm-cancel')).toBe(true);
  await act(() => { fireEvent.click(document.querySelector('[data-confirm-ok]')); });
  expect(await p).toBe(true);
  expect(document.querySelector('dialog')).toBeNull();
  await act(() => { p = confirmDialog({ title: 'x', message: 'y' }); });
  await act(() => { fireEvent.click(document.querySelector('[data-confirm-cancel]')); });
  expect(await p).toBe(false);
});

test('Gauge hides its marker while waiting and places the band from the range', () => {
  const { container, rerender } = render(<Gauge min={0} max={100} lo={25} hi={75} left="느림" right="빠름" value={null} />);
  expect(container.querySelector('.g-mark').hidden).toBe(true);
  expect(container.querySelector('.g-band').style.left).toBe('25%');
  rerender(<Gauge min={0} max={100} lo={25} hi={75} left="느림" right="빠름" value={90} />);
  expect(container.querySelector('.g-mark').hidden).toBe(false);
  expect(container.querySelector('.g-mark').style.left).toBe('90%');
});

test('Progress clamps and exposes progressbar values when labelled', () => {
  render(<Progress value={1.7} label="준비 확인 진행" />);
  const bar = screen.getByRole('progressbar', { name: '준비 확인 진행' });
  expect(bar.getAttribute('aria-valuenow')).toBe('100');
});

test('MiniGazeMap marks the active cell or the lens and hides the dot without a sample', () => {
  const { container, rerender } = render(<MiniGazeMap id="m" ids={{ zone: 'z', dot: 'd' }} metaLabel="확인" />);
  expect(container.querySelectorAll('.mini-cell').length).toBe(9);
  expect(container.querySelector('#d').hidden).toBe(true);
  rerender(<MiniGazeMap id="m" ids={{ zone: 'z', dot: 'd' }} metaLabel="확인" zoneText="오른쪽 아래" screen={{ x: 0.9, y: 0.9, isLens: false, cell: { col: 1, row: 1 } }} />);
  expect(container.querySelector('[data-cell="1,1"]').dataset.active).toBe('true');
  expect(container.querySelector('#z').textContent).toBe('오른쪽 아래');
  rerender(<MiniGazeMap id="m" ids={{ zone: 'z', dot: 'd' }} screen={{ x: 0.5, y: 0, isLens: true }} />);
  expect(container.querySelector('.mini-lens-bar').dataset.active).toBe('true');
  expect(container.querySelectorAll('.mini-cell[data-active="true"]').length).toBe(0);
});

test('Checklist announces only failures as alerts', () => {
  const { container } = render(<Checklist items={[
    { key: 'face', title: '정면', state: 'done', hint: '기록했어요' },
    { key: 'voice', title: '목소리', state: 'fail', hint: '잘 들리지 않았어요' },
  ]} />);
  expect(container.querySelector('[data-step="face"] .mark').textContent).toBe('✓');
  expect(screen.getByRole('alert').textContent).toBe('잘 들리지 않았어요');
});

test('user text renders as text, never as HTML', () => {
  const evil = '<img src=x onerror=alert(1)>';
  const { container } = render(<>
    <KpiPill label={evil} value="측정 없음" />
    <DeviceChip icon="camera" label={evil} />
    <DataTable columns={['항목']} rows={[[evil]]} />
  </>);
  expect(container.querySelector('img')).toBeNull();
  expect(container.textContent).toContain(evil);
  expect(container.querySelector('.kpi-pill').dataset.empty).toBe('true');
});

test('formatBytes shows storage use in readable units', async () => {
  const { formatBytes } = await import('../../js/ui/preact/screens/Records.jsx');
  expect(formatBytes(0)).toBe('1MB 미만');
  expect(formatBytes(12.34 * 1024 * 1024)).toBe('약 12.3MB');
  expect(formatBytes(250 * 1024 * 1024)).toBe('약 250MB');
  expect(formatBytes(1.5 * 1024 * 1024 * 1024)).toBe('약 1.5GB');
});

test('RecordsScreen filters records by the same title', async () => {
  const { RecordsScreen } = await import('../../js/ui/preact/screens/Records.jsx');
  const { createStore } = await import('../../js/ui/preact/store.js');
  const rec = (id, question) => ({ id, date: '12/14', settings: { question }, review: {} });
  const store = createStore({ sessions: [rec(1, '지원 동기'), rec(2, '자기소개'), rec(3, '지원 동기')], limits: { maxSessions: 200, maxRecordings: 20 }, storage: null, loading: false });
  render(<RecordsScreen store={store} actions={{ open() {}, remove() {}, newPractice() {} }} />);
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  fireEvent.change(screen.getByLabelText('제목별 보기'), { target: { value: '지원 동기' } });
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
  fireEvent.change(screen.getByLabelText('제목별 보기'), { target: { value: '' } });
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
});

test('ReportScreen shows coverage beside metrics, neutral gaze copy, missing-recording notice, interval buckets, and compare conditions', async () => {
  const { ReportScreen } = await import('../../js/ui/preact/screens/Report.jsx');
  const { createStore } = await import('../../js/ui/preact/store.js');
  const makeSession = (overrides = {}) => ({
    id: 'cur', date: '2026-12-14 15:00', demo: false, testMode: false, url: null,
    media: { blob: null, message: '녹화하지 않은 기록입니다.' },
    reflection: '', nextFocus: '', markers: [],
    settings: { presetKey: 'interview', question: '지원 동기', durationSec: 120, rateMin: 300, rateMax: 350, volMin: -4, volMax: 6, gazeLimits: { yawDeg: 15, pitchDeg: 12 }, eyeMethod: 'blendshape', calib: { kind: 'basic' } },
    review: {
      durationSec: 120, sampledSec: 120, frontalPct: 90, faceCoverageSec: 10, gazeUnknownSec: 110, gazeReasons: { 'no-face': 110 },
      avgRate: 330, rateCoverageSec: 80, avgDeltaDb: 2.5, volumeStdDb: 2.1, speakingSec: 90,
      pitchSt: 2.3, pitchCoverageSec: 75, pitchRefHz: 200,
      ranges: {
        rate: { lo: 300, hi: 350, totalSec: 80, inSec: 70, slightAboveSec: 10, farAboveSec: 0, slightBelowSec: 0, farBelowSec: 0 },
        volume: { lo: -4, hi: 6, totalSec: 90, inSec: 90, slightAboveSec: 0, farAboveSec: 0, slightBelowSec: 0, farBelowSec: 0 },
      },
      intervals: [
        { start: 2, end: 5, dur: 3, label: '정면 참고 범위 밖', kind: 'outOfRange' },
        { start: 10, end: 15, dur: 5, label: '얼굴 미검출', kind: 'unmeasured' },
      ],
      inRangeIntervals: [
        { start: 20, end: 26, dur: 6, label: '정면 참고 범위 안', kind: 'inRange' },
      ],
      gazeTimeline: [],
    },
    ...overrides,
  });
  const prev = makeSession({
    id: 'prev', date: '2026-12-13 14:00', nextFocus: '첫 문장 천천히 시작하기',
    settings: { presetKey: 'interview', question: '지원 동기', durationSec: 90, rateMin: 280, rateMax: 330, volMin: -4, volMax: 6, gazeLimits: { yawDeg: 20, pitchDeg: 12 }, eyeMethod: 'iris', calib: { kind: 'precise' } },
  });
  const session = makeSession();
  const store = createStore({
    filter: 'all', momentBucket: 'outOfRange', selectedMoment: null, selectedMomentItem: null,
    chartDetail: false, tab: 'moments', menuOpen: false, playbackRate: 1,
    markers: [], reflection: '', nextFocus: '', noteState: '', previousId: 'prev',
  });
  const live = createStore({ t: 0 });
  const actions = {
    seek() {}, onVideoTime() {}, addMarker: () => true, removeMarker() {}, setReflection() {}, setNextFocus() {},
    selectMoment(m, k) { store.set({ selectedMoment: k, selectedMomentItem: m }); },
    setChartDetail(v) { store.set({ chartDetail: v }); },
    setMomentBucket(b) { store.set({ momentBucket: b, selectedMoment: null, selectedMomentItem: null }); },
    setPlaybackRate() {}, switchSession() {}, importJson() {}, setFilter() {}, setTab(t) { store.set({ tab: t }); },
    setPrevious(id) { store.set({ previousId: id }); }, pauseOther() {}, setMenu() {},
    downloadMedia() {}, deleteMedia() {}, downloadNotes() {}, clearHistory() {}, printReport() {}, retry() {}, newSetup() {},
  };
  const { container } = render(
    <ReportScreen session={session} allSessions={[prev, session]} previous={[prev]} store={store} live={live} actions={actions} describe={() => '설명'} />,
  );
  const text = container.textContent;
  // 1. 유효 측정 시간·미측정 정보가 결과 옆에 표시되고 단정적 문구가 없음
  expect(text).toContain('전체 120초 중 시선 판정 10초 기준 · 미측정 110초');
  expect(text).toContain('음높이 검출 75초 기준');
  expect(text).not.toContain('화면(상대) 쪽을 본 시간 기준');
  expect(text).not.toContain('얼굴이 측정된');
  expect(text).not.toContain('발화 중 분산 정도');
  // 2. 녹화 없음 안내가 표시되고 video 태그는 없음
  expect(container.querySelector('#answer-player')).toBeNull();
  expect(container.querySelector('.rd-video-empty')?.textContent).toContain('녹화하지 않은 기록입니다.');
  // 3. 구간 유형 전환(참고 범위 밖 / 센서 미측정 / 참고 범위 안)
  expect(container.textContent).toContain('정면 참고 범위 밖');
  fireEvent.click(screen.getByRole('button', { name: /센서 미측정/ }));
  expect(container.querySelector('.rd-moment-list')?.textContent).toContain('얼굴 미검출');
  fireEvent.click(screen.getByRole('button', { name: /참고 범위 안/ }));
  expect(container.querySelector('.rd-moment-list')?.textContent).toContain('정면 참고 범위 안');
  // 4. 비교 탭에 이전 목표, 조건 다름 배지, 유효 측정 시간 표시
  fireEvent.click(screen.getByRole('tab', { name: '비교 · 기준' }));
  const compText = container.querySelector('#comparison-content')?.textContent ?? '';
  expect(compText).toContain('첫 문장 천천히 시작하기');
  expect(compText).toContain('조건 다름');
  expect(compText).toContain('검출 75초');
});
