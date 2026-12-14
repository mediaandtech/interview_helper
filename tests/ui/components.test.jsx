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
