// 비침해적 완료/안내 토스트. 화면 루트 밖(body 끝)의 단일 live region 을 사용합니다.
let toastTimer = null;
/** 비침해적 완료/안내 토스트 (aria-live="polite") */
export function showToast(message, durationMs = 2600) {
  if (typeof document === 'undefined') return;
  let el = document.getElementById('studio-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'studio-toast';
    el.className = 'studio-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.append(el);
  }
  el.textContent = message;
  el.dataset.open = 'true';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.dataset.open = 'false'; }, durationMs);
}
