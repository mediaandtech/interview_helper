// 원고 자막을 이 브라우저(localStorage)에만 저장합니다. 새로고침해도 다시 붙여 넣지 않아도 됩니다.
// 외부로는 보내지 않습니다. 아직 아무것도 저장하지 않았으면 예시 원고(SCRIPT.example)를 보여 주고,
// 원고를 비우거나 '원고 지우기'를 누르면 빈 원고를 기억해 예시를 다시 넣지 않습니다.
import { SCRIPT } from '../config.js';

export const SCRIPT_STORAGE_KEY = 'interview-studio.script.v1';

export function loadSavedScript(storage = globalThis.localStorage) {
  try { return storage?.getItem(SCRIPT_STORAGE_KEY) ?? SCRIPT.example; } catch { return SCRIPT.example; }
}

export function saveScript(text, storage = globalThis.localStorage) {
  try {
    const value = String(text ?? '');
    storage?.setItem(SCRIPT_STORAGE_KEY, value.trim() ? value : ''); // 빈 값도 저장: '지웠음'을 기억
    return true;
  } catch { return false; } // 저장 공간이 없거나 막힌 경우: 원고는 이번 탭에서만 유지
}
