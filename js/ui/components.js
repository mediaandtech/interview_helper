// 재사용 화면 부품 — Studio App Shell 마크업 순수 함수 + 동작형 부품(게이지·진행 막대·모달)
// 규칙: 일반 문자열 인자는 escapeHtml 처리, 이름이 *html / *Html 인 인자는 이미 안전한 HTML로 보고 그대로 넣는다.
import { gaugePercent } from '../util/gauge.js';
import { escapeHtml as esc } from '../util/html.js';

const ICONS = {
  studio: '<path d="M5 10h3v10H5zm5.5-5h3v15h-3zM16 12h3v8h-3z" fill="currentColor" stroke="none"/>',
  setup: '<path d="M15 10l4.55-2.28A1 1 0 0 1 21 8.62v6.76a1 1 0 0 1-1.45.9L15 14M4 7h9a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/>',
  practice: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>',
  report: '<path d="M4 19h16M7 16V9m5 7V5m5 11v-4"/>',
  gaze: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.08a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 16v-4m0-4h.01"/>',
  camera: '<path d="M15 10l4.55-2.28A1 1 0 0 1 21 8.62v6.76a1 1 0 0 1-1.45.9L15 14M4 7h9a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3m-3 0h6"/>',
  close: '<path d="M18 6L6 18M6 6l12 12"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  play: '<polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36M21 4v5h-5"/>',
};

export const ICON_SIZES = Object.freeze({ sm: 14, md: 16, lg: 20 });

export function icon(name, size = 18) {
  const px = typeof size === 'string' ? (ICON_SIZES[size] ?? 18) : size;
  const body = ICONS[name] ?? '';
  return `<svg class="ui-icon" width="${px}" height="${px}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/**
 * 범위 밴드 게이지:  왼쪽 라벨 ─── [ 참고 범위 ] ─── 오른쪽 라벨
 * @param {HTMLElement} el  비어 있는 컨테이너
 * @param {{min:number, max:number, lo:number, hi:number, left:string, right:string}} opt
 */
export function createGauge(el, opt) {
  el.classList.add('gauge');
  el.innerHTML = `
    <div class="g-track">
      <div class="g-band"></div>
      <div class="g-mark" hidden></div>
    </div>
    <div class="g-ends"><span>${opt.left}</span><span>참고</span><span>${opt.right}</span></div>`;
  const band = el.querySelector('.g-band');
  const mark = el.querySelector('.g-mark');
  const ends = el.querySelectorAll('.g-ends span');

  function setRange(o) {
    Object.assign(opt, o);
    const a = gaugePercent(opt.lo, opt.min, opt.max), b = gaugePercent(opt.hi, opt.min, opt.max);
    band.style.left = `${a}%`; band.style.width = `${b - a}%`;
    ends[1].style.left = `${(a + b) / 2}%`;
  }
  setRange({});

  return {
    setRange,
    /** value가 null이면 마커를 숨깁니다(측정 대기) */
    update(value, status) {
      const p = gaugePercent(value, opt.min, opt.max);
      if (p == null) { mark.hidden = true; return; }
      mark.hidden = false;
      mark.style.left = `${p}%`;
      if (mark.dataset.status !== status) mark.dataset.status = status;
    },
  };
}

/** 진행 막대 */
export function createProgress(el) {
  el.classList.add('progressbar');
  el.innerHTML = '<div class="pb-fill"></div>';
  const fill = el.firstElementChild;
  return {
    update(fraction, status) {
      fill.style.width = `${Math.round(Math.max(0, Math.min(1, fraction)) * 1000) / 10}%`;
      if (fill.dataset.status !== status) fill.dataset.status = status;
    },
  };
}

// ---------------------------------------------------------------- 마크업 함수

const attr = (name, value) => (value == null || value === false ? '' : value === true ? ` ${name}` : ` ${name}="${esc(value)}"`);

/** 버튼. variant: outline|secondary|ghost|destructive|link, size: sm|lg|icon */
export function button({ label, id, variant, size, attrs = '' }) {
  return `<button type="button" class="btn"${attr('id', id)}${attr('data-variant', variant)}${attr('data-size', size)}${attrs ? ` ${attrs}` : ''}>${esc(label)}</button>`;
}

export function badge({ label, variant }) {
  return `<span class="badge"${attr('data-variant', variant)}>${esc(label)}</span>`;
}

/** 카드: header(h2,p) / section / footer — 비어 있는 부분은 생략 */
export function card({ title, description, html = '', footerHtml, id, className }) {
  const head = title || description ? `<header>${title ? `<h2>${esc(title)}</h2>` : ''}${description ? `<p>${esc(description)}</p>` : ''}</header>` : '';
  return `<div class="card${className ? ` ${esc(className)}` : ''}"${attr('id', id)}>${head}<section>${html}</section>${footerHtml ? `<footer>${footerHtml}</footer>` : ''}</div>`;
}

export function field({ label, forId, controlHtml, hint }) {
  return `<div class="field"><label class="label"${attr('for', forId)}>${esc(label)}</label>${controlHtml}${hint ? `<p class="hint">${esc(hint)}</p>` : ''}</div>`;
}

/** 켜고 끄는 스위치 + 설명 */
export function switchField({ id, label, hint, checked = false }) {
  return `<label class="switch-row"><input class="input" type="checkbox" role="switch" id="${esc(id)}"${checked ? ' checked' : ''}> <span><b>${esc(label)}</b>${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</span></label>`;
}

/** 탭 모양의 단일 선택(패널 없음). 선택이 바뀌면 bindTabs 가 change 이벤트를 보냄 */
export function segmented({ name, options, value }) {
  const btns = options.map((o) => `<button type="button" role="tab" data-value="${esc(o.value)}" aria-selected="${o.value === value}">${esc(o.label)}</button>`).join('');
  return `<div class="tabs segmented" data-name="${esc(name)}"><nav role="tablist" aria-orientation="horizontal">${btns}</nav></div>`;
}

/** 탭 + 패널. 선택 안 된 패널은 hidden(DOM은 유지) */
export function tabs({ id, items, selected }) {
  const tabBtns = items.map((it) => `<button type="button" role="tab" id="${esc(id)}-tab-${esc(it.id)}" aria-controls="${esc(id)}-panel-${esc(it.id)}" aria-selected="${it.id === selected}" tabindex="${it.id === selected ? 0 : -1}">${esc(it.label)}</button>`).join('');
  const panels = items.map((it) => `<div role="tabpanel" id="${esc(id)}-panel-${esc(it.id)}" aria-labelledby="${esc(id)}-tab-${esc(it.id)}"${it.id === selected ? '' : ' hidden'}>${it.html}</div>`).join('');
  return `<div class="tabs" id="${esc(id)}"><nav role="tablist" aria-orientation="horizontal">${tabBtns}</nav>${panels}</div>`;
}

/** root 안의 .tabs 를 동작하게 함(중첩 탭 지원). 이미 연결된 것은 건너뜀 */
export function bindTabs(root) {
  for (const box of root.querySelectorAll('.tabs')) {
    if (box.dataset.bound) continue;
    box.dataset.bound = '1';
    const list = box.querySelector(':scope > [role=tablist], :scope > nav[role=tablist]');
    if (!list) continue;
    const select = (tab) => {
      for (const t of list.querySelectorAll(':scope > [role=tab]')) {
        const on = t === tab;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        const panelId = t.getAttribute('aria-controls');
        const panel = panelId && box.querySelector(`#${CSS.escape(panelId)}`);
        if (panel) panel.hidden = !on;
      }
      if (box.classList.contains('segmented')) box.dispatchEvent(new CustomEvent('change', { detail: { value: tab.dataset.value } }));
    };
    list.addEventListener('click', (e) => {
      const t = e.target.closest('[role=tab]');
      if (t && t.parentElement === list) select(t);
    });
    list.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const all = [...list.querySelectorAll(':scope > [role=tab]')];
      const i = all.indexOf(document.activeElement);
      if (i < 0) return;
      const next = all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
      next.focus(); select(next);
    });
  }
}

/** 아이콘 전용 버튼 — 접근성 이름(aria-label/title) 필수 */
export function iconButton({ iconName, label, id, size = 'md', attrs = '' }) {
  return `<button type="button" class="icon-btn"${attr('id', id)} title="${esc(label)}" aria-label="${esc(label)}"${attrs ? ` ${attrs}` : ''}>${icon(iconName, size)}</button>`;
}

/** 장치 연결 상태 칩 (카메라·마이크) */
export function deviceChip({ id, iconName, label, state = 'idle' }) {
  return `<span class="device-chip"${attr('id', id)} data-state="${esc(state)}">${icon(iconName, 'sm')}<span>${esc(label)}</span></span>`;
}

/** 리포트 상단 핵심 관찰 수치 알약 */
export function kpiPill({ label, value, sub = '' }) {
  const empty = value === '측정 없음';
  return `<div class="kpi-pill"${empty ? ' data-empty="true"' : ''}${sub ? ` title="${esc(sub)}"` : ''}><span class="kpi-label">${esc(label)}</span><b class="stat-value">${esc(value)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
}

/** 2열 키-값 메타 정보 행 */
export function infoRow({ label, value }) {
  return `<div class="rd-info-row"><span>${esc(label)}</span><b>${esc(value)}</b></div>`;
}

/** 개인화 실시간 3×3 화면 응시 미니맵 (setup 3단계 & practice 모니터링 공용) */
export function miniGazeMap({
  id,
  lensId,
  gridId,
  dotId,
  zoneId,
  className = '',
  hidden = false,
  metaLabel = '',
  zoneText = '측정 대기',
}) {
  const cells = Array.from({ length: 9 }, (_, i) => `<span class="mini-cell" data-cell="${(i % 3) - 1},${Math.floor(i / 3) - 1}"></span>`).join('');
  const metaHtml = metaLabel
    ? `<span>${esc(metaLabel)}</span><b${attr('id', zoneId)}>${esc(zoneText)}</b>`
    : `<span${attr('id', zoneId)}>${esc(zoneText)}</span>`;
  return `<div class="mini-gaze-map${className ? ` ${esc(className)}` : ''}"${attr('id', id)}${hidden ? ' hidden' : ''}>
    <div class="mini-lens-bar"${attr('id', lensId)}>카메라 렌즈</div>
    <div class="mini-grid-3x3"${attr('id', gridId)}>${cells}<span class="mini-gaze-dot"${attr('id', dotId)} hidden></span></div>
    <div class="mini-gaze-meta">${metaHtml}</div>
  </div>`;
}

/** 네이티브 <dialog> 모달 마크업 */
export function modal({ id, title, bodyHtml, footerHtml = '' }) {
  return `<dialog class="studio-dialog" id="${esc(id)}" aria-labelledby="${esc(id)}-title">
    <div class="dialog-shell">
      <header class="dialog-head"><h2 id="${esc(id)}-title">${esc(title)}</h2>${iconButton({ iconName: 'close', label: '닫기', size: 'md', attrs: 'data-close-dialog' })}</header>
      <div class="dialog-body">${bodyHtml}</div>
      ${footerHtml ? `<footer class="dialog-foot">${footerHtml}</footer>` : ''}
    </div>
  </dialog>`;
}

/** 파괴적 동작 전 사용자 확인 모달 (네이티브 <dialog>, Esc·배경 클릭 시 취소) */
export function confirmDialog({ title, message, confirmLabel = '확인', cancelLabel = '취소', variant = 'destructive' }) {
  return new Promise((resolve) => {
    const id = `confirm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const wrap = document.createElement('div');
    wrap.innerHTML = modal({
      id,
      title,
      bodyHtml: `<p class="confirm-message">${esc(message)}</p>`,
      footerHtml: `${button({ label: cancelLabel, variant: 'outline', size: 'sm', attrs: 'data-confirm-cancel' })}${button({ label: confirmLabel, variant, size: 'sm', attrs: 'data-confirm-ok' })}`,
    });
    const dialog = wrap.firstElementChild;
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(ok);
    };
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || e.target.closest('[data-close-dialog], [data-confirm-cancel]')) finish(false);
      else if (e.target.closest('[data-confirm-ok]')) finish(true);
    });
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); finish(false); });
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('[data-confirm-cancel]')?.focus();
  });
}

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

/** 모달 닫기(닫기 버튼·백드롭 클릭) 연결 */
export function bindDialogs(root) {
  for (const dialog of root.querySelectorAll('dialog.studio-dialog')) {
    if (dialog.dataset.bound) continue;
    dialog.dataset.bound = '1';
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || e.target.closest('[data-close-dialog]')) dialog.close();
    });
  }
}

/** 관찰 요약 숫자 묶음 */
export function statGrid(items) {
  return `<div class="stat-grid">${items.map((it) => `<div class="stat"><span class="stat-label">${esc(it.label)}</span><b class="stat-value">${esc(it.value)}</b>${it.sub ? `<span class="stat-sub">${esc(it.sub)}</span>` : ''}</div>`).join('')}</div>`;
}

/** 모니터링 중 지표 카드(색 없음, 중립) */
export function metricCard({ id, title, numId, stateId, extraHtml = '' }) {
  return `<div class="card metric" id="${esc(id)}" data-status="idle"><div class="metric-head"><span class="metric-title">${esc(title)}</span><span class="metric-num" id="${esc(numId)}">—</span></div><div class="metric-state" id="${esc(stateId)}">측정 대기</div>${extraHtml}</div>`;
}

/** 준비 확인 단계 목록 (li[data-step] .mark .hint 구조) */
export function checklist(items) {
  return `<ol class="checklist">${items.map((it, i) => `<li data-step="${esc(it.key)}"><span class="mark">${i + 1}</span><div><b>${esc(it.title)}</b>${it.html ?? ''}<p class="hint" aria-live="polite"></p></div></li>`).join('')}</ol>`;
}

export function emptyState({ title, text }) {
  return `<div class="empty"><h3>${esc(title)}</h3><p>${esc(text)}</p></div>`;
}

export function dataTable({ columns, rowsHtml }) {
  return `<div class="table-container"><table class="table"><thead><tr>${columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rowsHtml.join('')}</tbody></table></div>`;
}

// Discord/Zoom 스타일 슬림 아이콘 레일 + 초슬림 작업 헤더 (중복·비활성 버튼 제거)
export function topBar({ step, pageName = step, hasReview = false }) {
  const titles = { setup: '연습 준비', practice: '답변 모니터링', report: '기록 돌아보기', gazetest: '시선 점검' };
  const short = { setup: '준비', report: '리포트', gazetest: '시선' };
  const iconName = { setup: 'setup', report: 'report', gazetest: 'gaze' };
  const current = pageName || 'gazetest';
  const item = (key, enabled, idAttr = '') => `<button type="button" class="nav-item"${idAttr} data-shortcut="${key}" title="${titles[key]}"${current === key ? ' aria-current="step"' : ''}${enabled ? '' : ' disabled'}>${icon(iconName[key], 18)}<span class="nav-short" aria-hidden="true">${short[key]}</span><span class="sr-only">${titles[key]}</span></button>`;
  return `<aside class="studio-sidebar studio-rail" aria-label="스튜디오 메뉴">
    <div class="studio-brand" title="인터뷰 스튜디오"><span class="brand-mark" aria-hidden="true">${icon('studio', 20)}</span></div>
    <nav class="studio-nav" aria-label="연습 화면">${item('setup', current !== 'practice')}${item('report', current !== 'practice' && (hasReview || current === 'report'), ' id="nav-report"')}</nav>
    <div class="rail-spacer"></div>
    <nav class="studio-nav studio-tools" aria-label="점검 도구">${item('gazetest', current !== 'practice', ' id="gaze-test"')}</nav>
  </aside>
  <div class="workspace-toolbar">
    <div class="workspace-breadcrumb"><span class="workspace-app">인터뷰 스튜디오</span><span class="sep" aria-hidden="true">/</span><b>${titles[current]}</b></div>
    <div id="topbar-right"></div>
  </div>`;
}

export function relocateActions(screen) {
  const actions = document.getElementById('topbar-right');
  const slot = screen?.querySelector('.screen-actions-slot');
  if (actions && slot) slot.append(actions);
}

export function bindStudioNavigation(app) {
  const sidebar = document.querySelector('.studio-sidebar');
  sidebar?.addEventListener('click', (event) => {
    const target = event.target.closest('[data-shortcut]');
    if (!target || target.disabled || !sidebar.contains(target)) return;
    const destination = target.dataset.shortcut;
    if (destination === app.current) {
      if (destination === 'setup') document.getElementById('question')?.focus();
      return;
    }
    if (app.current === 'practice') return;
    app.onNavigate?.(destination);
    if (destination === 'setup') {
      const trigger = document.getElementById('setup') || document.getElementById('gt-exit');
      if (trigger) trigger.click(); else app.go('setup');
    } else if (destination === 'report') {
      if (app.lastReview) app.go('report');
    } else if (destination === 'gazetest') {
      app.go('gazetest');
    }
  });
}
