import { test, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/preact';
import { Shell, navigate } from '../../js/ui/preact/Shell.jsx';
import { Icon } from '../../js/ui/preact/components/primitives.jsx';
import { ICON_SIZES } from '../../js/ui/icons.js';

test('Shell marks the current page, keeps the action slot, and locks navigation while monitoring', () => {
  const { rerender, container } = render(<Shell current="report" hasReview onNavigate={() => {}} />);
  expect(screen.getByRole('button', { name: '기록 돌아보기' }).getAttribute('aria-current')).toBe('step');
  expect(screen.getByRole('button', { name: '연습 기록' }).getAttribute('aria-current')).toBe(null);
  expect(container.querySelector('#topbar-right')).toBeTruthy();
  expect(container.querySelector('.workspace-breadcrumb b').textContent).toBe('기록 돌아보기');
  rerender(<Shell current="practice" hasReview onNavigate={() => {}} />);
  for (const b of screen.getAllByRole('button')) expect(b.disabled).toBe(true);
});

test('Shell keeps the records list reachable but disables the report shortcut until a review exists', () => {
  render(<Shell current="setup" hasReview={false} onNavigate={() => {}} />);
  expect(screen.getByRole('button', { name: '연습 기록' }).disabled).toBe(false);
  expect(screen.getByRole('button', { name: '기록 돌아보기' }).disabled).toBe(true);
  expect(screen.getByRole('button', { name: '시선 점검' }).disabled).toBe(false);
});

test('Shell keeps the slot node across re-renders so screen action roots survive', () => {
  const { rerender, container } = render(<Shell current="setup" hasReview={false} onNavigate={() => {}} />);
  const slot = container.querySelector('#topbar-right');
  slot.append(document.createElement('button'));
  rerender(<Shell current="gazetest" hasReview={false} onNavigate={() => {}} />);
  expect(container.querySelector('#topbar-right')).toBe(slot);
  expect(slot.children.length).toBe(1);
});

test('navigate follows the rail rules', () => {
  const app = { current: 'setup', go: vi.fn(), onNavigate: vi.fn(), lastReview: null };
  const onNav = vi.fn();
  render(<Shell current="setup" hasReview={false} onNavigate={(d) => { onNav(d); navigate(app, d); }} />);
  fireEvent.click(screen.getByRole('button', { name: '시선 점검' }));
  expect(app.onNavigate).toHaveBeenCalledWith('gazetest');
  expect(app.go).toHaveBeenCalledWith('gazetest');
  navigate(app, 'report');
  expect(app.go).toHaveBeenCalledTimes(1); // 리포트가 없으면 이동하지 않음
  navigate(app, 'records');
  expect(app.go).toHaveBeenLastCalledWith('records'); // 기록 목록은 언제든 열 수 있음
  navigate({ ...app, current: 'practice' }, 'setup');
  expect(app.go).toHaveBeenCalledTimes(2); // 모니터링 중에는 레일 이동 없음
});

test('Icon uses the shared size scale and hides from assistive tech', () => {
  const { container } = render(<Icon name="camera" size="sm" />);
  const svg = container.querySelector('svg');
  expect(svg.getAttribute('width')).toBe(String(ICON_SIZES.sm));
  expect(svg.getAttribute('aria-hidden')).toBe('true');
});
