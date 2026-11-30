import { test, expect } from 'vitest';
import { useEffect } from 'preact/hooks';
import { act } from 'preact/test-utils';
import { mountScreen } from '../../js/ui/preact/bridges/mount.js';

test('mountScreen renders into the root and unmount runs effect cleanup once', () => {
  const root = document.createElement('section');
  let cleaned = 0;
  function Probe() { useEffect(() => () => { cleaned++; }, []); return <p id="probe">안녕</p>; }
  let unmount;
  act(() => { unmount = mountScreen(root, <Probe />); });
  expect(root.querySelector('#probe')?.textContent).toBe('안녕');
  act(() => { unmount(); unmount(); });
  expect(root.innerHTML).toBe('');
  expect(cleaned).toBe(1);
});
