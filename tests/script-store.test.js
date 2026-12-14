import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSavedScript, saveScript, SCRIPT_STORAGE_KEY } from '../js/util/script-store.js';
import { SCRIPT } from '../js/config.js';
import { splitScript } from '../js/analysis/script-follow.js';

const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};

test('script-store: 처음에는 예시 원고를 불러온다', () => {
  assert.equal(loadSavedScript(memory()), SCRIPT.example);
  assert.ok(splitScript(SCRIPT.example).length >= 5);
});

test('script-store: 저장한 원고를 그대로 불러온다', () => {
  const s = memory();
  saveScript('제 원고입니다.', s);
  assert.equal(loadSavedScript(s), '제 원고입니다.');
});

test('script-store: 지운 뒤에는 예시를 다시 넣지 않는다', () => {
  const s = memory();
  saveScript('   ', s);
  assert.equal(s.m.get(SCRIPT_STORAGE_KEY), '');
  assert.equal(loadSavedScript(s), '');
});

test('script-store: 저장소를 쓸 수 없으면 예시를 보여 준다', () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.equal(loadSavedScript(broken), SCRIPT.example);
  assert.equal(saveScript('x', broken), false);
});
