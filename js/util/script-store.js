// 원고 자막을 이 브라우저(localStorage)에만 저장합니다. 새로고침해도 다시 붙여 넣지 않아도 됩니다.
// 외부로는 보내지 않으며, 원고를 비우거나 '원고 지우기'를 누르면 저장한 내용도 지웁니다.
export const SCRIPT_STORAGE_KEY = 'interview-studio.script.v1';

export function loadSavedScript(storage = globalThis.localStorage) {
  try { return storage?.getItem(SCRIPT_STORAGE_KEY) ?? ''; } catch { return ''; }
}

export function saveScript(text, storage = globalThis.localStorage) {
  try {
    const value = String(text ?? '');
    if (value.trim()) storage?.setItem(SCRIPT_STORAGE_KEY, value);
    else storage?.removeItem(SCRIPT_STORAGE_KEY);
    return true;
  } catch { return false; } // 저장 공간이 없거나 막힌 경우: 원고는 이번 탭에서만 유지
}
