// ③ 분석 리포트 컨트롤러: 로컬 재생, 관찰값, 사용자가 남긴 메모. 자동 평가 없음.
// 세션·녹화 URL·p5 차트·키보드·인쇄 처리는 이 컨트롤러가 소유하고, 화면은 Preact(ReportScreen)가 그립니다.
import { h } from 'preact';
import { buildReview, nearestSample, parseImportedReview } from '../analysis/review.js';
import { GAZE_REASON_TEXT } from '../analysis/gaze-logic.js';
import { formatClock } from '../util/time.js';
import { createReportChart } from './report-sketch.js';
import { showToast } from './toast.js';
import { confirmDialog } from './preact/components/Dialog.jsx';
import { createStore } from './preact/store.js';
import { mountScreen } from './preact/bridges/mount.js';
import { ReportScreen, ReportActions } from './preact/screens/Report.jsx';
import { saveSession, deleteSessions, clearSessions, requestPersistence } from '../util/session-db.js';
import { planRetention } from '../util/retention.js';
import { STORAGE } from '../config.js';

let app, root, chart, current, store, live, unmountMain, unmountActions, printHandlers, menuCloseHandler, keyHandler;
const n = (v, suffix = '', digits = 0) => (v == null ? '측정 없음' : `${v.toFixed(digits)}${suffix}`);
const $ = (id) => root?.querySelector(`#${id}`);
const stopPlayers = () => root?.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); });

export function release(session) {
  if (session?.url) URL.revokeObjectURL(session.url);
  if (session) { session.url = null; session.media.blob = null; }
}

const isStored = (session) => !!session && !session.demo && !!app?.reviewSessions?.includes(session);
const SAVE_FAILED = '이 브라우저에 기록을 저장하지 못했습니다. 탭을 닫으면 사라지니 필요하면 JSON·녹화를 내려받아 두세요.';

/** 기록을 이 브라우저에 저장합니다. 저장 결과에 따라 한 번만 알립니다. */
export async function persist(session) {
  if (!isStored(session)) return;
  const result = await saveSession(session);
  // 저장이 됐으면 브라우저가 공간이 부족할 때 임의로 지우지 않도록 한 번 요청합니다.
  if (result === 'ok' || result === 'no-media') requestPersistence();
  if (result === 'no-media') {
    session.media.message = '저장 공간이 부족해 녹화는 이 브라우저에 저장하지 못했습니다.';
    showToast('저장 공간이 부족해 녹화는 저장하지 못했습니다. 측정값·메모는 저장했고, 녹화는 이 탭을 닫으면 사라집니다.', 4800);
  } else if (result === 'failed') showToast(SAVE_FAILED, 4800);
}

// 메모는 입력할 때마다 바뀌므로 잠깐 모았다가 저장합니다.
let saveTimer = null, pendingSave = null;
function persistSoon(session) {
  pendingSave = session;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 400);
}
function flushSave() {
  clearTimeout(saveTimer); saveTimer = null;
  const session = pendingSave; pendingSave = null;
  if (session) persist(session);
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const DIR = { front: '정면', left: '왼쪽', right: '오른쪽', up: '위', down: '아래', closed: '감김', uncertain: '불확실', mixed: '고개·눈 충돌', none: '없음' };

/** 선택한 시점의 표본 설명(시선·음성) */
export function describeAt(session, t, debug = false) {
  const sample = nearestSample(session.samples, t);
  const match = sample && Math.abs(sample.t - t) <= 0.2;
  const gaze = session.review.gazeTimeline.find((g) => t >= g.start && t < g.end);
  const observed = gaze && t >= gaze.start && t <= gaze.end;
  const gazeDesc = !observed
    ? '시선 미측정'
    : gaze.frontal == null
      ? `시선 판정 불가${gaze.gazeReason ? ` (${GAZE_REASON_TEXT[gaze.gazeReason] ?? gaze.gazeReason})` : ''} · 고개 ${DIR[gaze.head?.dir] ?? '—'} · 눈 ${DIR[gaze.eye?.dir] ?? '—'}`
      : `시선 정면 범위 ${gaze.frontal ? '안' : '밖'}${gaze.screen ? ` (${gaze.screen.zoneLabel})` : ''} · 고개 ${DIR[gaze.head?.dir] ?? '—'} · 눈 ${DIR[gaze.eye?.dir] ?? '—'}${debug ? `${gaze.irisDist != null ? ` · 눈 이동 ${gaze.irisDist.toFixed(2)}` : ''} · 원시 ${DIR[gaze.raw?.dir] ?? '—'} / 안정화 ${DIR[gaze.dir] ?? '—'}` : ''}`;
  const refHz = session.review?.pitchRefHz;
  const pitchDesc = !match || !(sample.hz > 0)
    ? '측정 없음'
    : refHz > 0
      ? (() => {
        const st = 12 * Math.log2(sample.hz / refHz);
        return `중앙 대비 ${st >= 0 ? '+' : ''}${st.toFixed(1)}반음 (${Math.round(sample.hz)}Hz)`;
      })()
      : `${Math.round(sample.hz)}Hz`;
  const volDesc = !match
    ? '측정 없음'
    : sample.speaking && sample.deltaDb != null
      ? `${sample.deltaDb >= 0 ? '+' : ''}${sample.deltaDb.toFixed(1)} dB`
      : '발화 없음';
  const voiceDesc = !match
    ? '음성 표본 없음'
    : `속도 ${n(sample.rate, ' 음절/분')} · 음량 ${volDesc} · 음높이 ${pitchDesc}`;
  return `${gazeDesc} · ${voiceDesc}`;
}

/** 재생 위치 이동: 슬라이더·설명·차트·영상을 같은 시점으로 맞춥니다. */
function seek(t) {
  if (!current || !live) return;
  const position = Math.max(0, Math.min(current.review.durationSec, t));
  live.set({ t: position });
  chart?.setPlayhead?.(position);
  const video = $('answer-player');
  if (video) {
    if (video.readyState) { try { video.currentTime = position; } catch { /* metadata not seekable */ } }
    else video.addEventListener('loadedmetadata', () => { if (root?.contains(video)) video.currentTime = position; }, { once: true });
  }
}

function onVideoTime(t) {
  if (!live) return; // 화면을 떠난 뒤 늦게 도착한 timeupdate 무시
  live.set({ t });
  chart?.setPlayhead?.(t);
}

function syncMarkers() {
  store.set({ markers: current.markers.slice() });
  chart?.setMarkers?.(current.markers);
}

function addMarker(text) {
  const value = text.trim();
  if (!value) return false;
  const at = live.get().t;
  current.markers.push({ t: at, text: value });
  current.markers.sort((a, b) => a.t - b.t);
  syncMarkers();
  persistSoon(current);
  showToast(`${formatClock(at)} 시점에 메모를 추가했습니다.`);
  return true;
}

function removeMarker(index) {
  current.markers.splice(index, 1);
  syncMarkers();
  persistSoon(current);
}

function setReflection(text) {
  current.reflection = text;
  store.set({ reflection: text, noteState: isStored(current) ? '메모를 이 브라우저에 저장했습니다.' : '현재 탭에 메모를 반영했습니다.' });
  persistSoon(current);
}

function setNextFocus(text) {
  current.nextFocus = text;
  store.set({ nextFocus: text, noteState: isStored(current) ? '다음 연습 확인점을 이 브라우저에 저장했습니다.' : '현재 탭에 반영했습니다.' });
  persistSoon(current);
}

/** 구간 선택: 시작 시각이 같은 구간이 있어도 누른 항목만 표시하도록 고유 키로 기억합니다. */
function selectMoment(moment, key) {
  store.set({ selectedMoment: key, selectedMomentItem: moment });
  if (Number.isFinite(moment.end)) chart?.setHighlight?.({ start: moment.start, end: moment.end });
  else chart?.setHighlight?.(null);
  seek(moment.start);
}

function setChartDetail(detail) {
  const next = !!detail;
  store.set({ chartDetail: next });
  chart?.setDetailMode?.(next);
}

function setMomentBucket(bucket) {
  store.set({ momentBucket: bucket, selectedMoment: null, selectedMomentItem: null });
  chart?.setHighlight?.(null);
}

function setPlaybackRate(rate) {
  const video = $('answer-player');
  if (video && Number.isFinite(rate)) video.playbackRate = rate;
  store.set({ playbackRate: rate });
}

function switchSession(id) {
  const target = app.reviewSessions.find((s) => s.id === id);
  if (target && target !== current) {
    app.lastReview = target;
    app.go('report');
  }
}

async function importJson(file) {
  if (!file) return;
  const text = await file.text().catch(() => null);
  const parsed = parseImportedReview(text);
  if (!parsed.ok) { showToast(parsed.error, 3200); return; }
  app.go('report', { importedSession: parsed.session });
}

const closeMenu = () => store?.set({ menuOpen: false });

function downloadMedia() {
  closeMenu();
  download(current.media.blob, `answer-${current.id}.${current.media.blob.type.includes('mp4') ? 'mp4' : 'webm'}`);
  showToast('녹화 파일 다운로드를 시작했습니다.');
}

async function deleteMedia() {
  closeMenu();
  const ok = await confirmDialog({
    title: '녹화 파일을 삭제할까요?',
    message: '현재 기록의 영상·음성만 삭제됩니다. 측정값과 메모는 그대로 유지됩니다.',
    confirmLabel: '녹화 삭제',
    variant: 'destructive',
  });
  if (!ok || !root) return;
  const session = current;
  stopPlayers(); release(session); session.media.message = '사용자가 녹화 파일을 삭제했습니다.';
  persist(session);
  showToast('녹화 파일을 삭제했습니다.');
  app.go('report');
}

function downloadNotes() {
  closeMenu();
  const { id, date, settings, samples, review, reflection, nextFocus, markers, demo, testMode } = current;
  // 원고 자막 전문은 내려받는 리포트에 넣지 않습니다(측정·복기에 쓰이지 않음).
  const { script: _script, ...exportSettings } = settings ?? {};
  download(new Blob([JSON.stringify({ id, date, settings: exportSettings, samples, review, reflection, nextFocus: nextFocus ?? '', markers, demo: !!demo, testMode: !!testMode }, null, 2)], { type: 'application/json' }), `review-${id}.json`);
  showToast('측정값 · 메모 JSON을 저장했습니다.');
}

async function clearHistory() {
  closeMenu();
  const ok = await confirmDialog({
    title: '보관한 기록과 메모를 모두 삭제할까요?',
    message: '이 브라우저에 저장된 모든 기록, 녹화 파일, 메모가 즉시 삭제되며 되돌릴 수 없습니다.',
    confirmLabel: '모두 삭제',
    variant: 'destructive',
  });
  if (!ok || !root) return;
  stopPlayers();
  for (const session of new Set([...app.reviewSessions, current])) release(session);
  app.reviewSessions = []; app.lastReview = null;
  current = null;
  pendingSave = null; clearTimeout(saveTimer);
  await clearSessions();
  showToast('보관한 기록과 메모를 모두 삭제했습니다.');
  app.go('setup');
}

/** 인쇄용 차트 이미지는 화면 진입 때 미리 만들어 beforeprint 디코딩 지연으로 빈 차트가 나오지 않게 합니다. */
function ensurePrintChart() {
  const chartBox = $('report-chart');
  if (!chartBox || chartBox.querySelector('.print-chart')) return;
  const dataUrl = chart?.renderPrintDataUrl?.() || chartBox.querySelector('canvas')?.toDataURL?.();
  if (!dataUrl) return;
  const img = new Image();
  img.decoding = 'sync';
  img.src = dataUrl;
  img.alt = '시간별 시선·고개·눈·속도·음량·음높이 그래프';
  img.className = 'print-chart';
  chartBox.append(img); // #report-chart 내부는 p5·인쇄 이미지 전용(Preact 는 컨테이너만 소유)
}

async function printReport() {
  closeMenu();
  ensurePrintChart();
  const img = root?.querySelector('.print-chart');
  if (img && !img.complete) { try { await img.decode(); } catch { /* fallback to canvas */ } }
  window.print();
}

const actions = {
  seek, onVideoTime, addMarker, removeMarker, setReflection, setNextFocus, selectMoment, setChartDetail, setMomentBucket, setPlaybackRate, switchSession, importJson,
  setFilter: (cat) => store.set({ filter: cat }),
  setTab: (tab) => store.set({ tab }),
  setPrevious: (id) => { $('previous-player')?.pause(); store.set({ previousId: id }); },
  pauseOther: (id) => root?.querySelector(`#${id}`)?.pause(),
  setMenu: (open) => store?.set({ menuOpen: open }), // 닫힌 뒤 도착하는 toggle 이벤트 무시
  downloadMedia, deleteMedia, downloadNotes, clearHistory, printReport,
  retry: () => { app.settings = structuredClone(current.settings); app.go('setup', { step: 2 }); },
  newSetup: () => { closeMenu(); app.go('setup'); },
};

const STRIPPED_MESSAGE = `녹화는 최근 ${STORAGE.maxRecordings}개 기록까지만 보관해 이 기록의 녹화는 지웠습니다. 측정값·메모는 그대로입니다.`;

/**
 * 기록을 보관 목록에 넣고(이 브라우저에도 저장) 보관 규칙에 따라 정리합니다.
 * 기록은 최근 STORAGE.maxSessions 개, 녹화는 그중 최근 STORAGE.maxRecordings 개까지 남깁니다.
 * @returns {{ dropped: number, stripped: number }}
 */
function keepRecent(session) {
  session.savedAt ??= Date.now();
  const { keep, drop, strip } = planRetention([...app.reviewSessions, session], STORAGE);
  app.reviewSessions = keep;
  drop.forEach(release);
  deleteSessions(drop.map((s) => s.id));
  for (const old of strip) { release(old); old.media.message = STRIPPED_MESSAGE; persist(old); }
  persist(session);
  return { dropped: drop.length, stripped: strip.length };
}

/** 정리한 내용을 알리는 문장(없으면 빈 문자열) */
function retentionText({ dropped, stripped }) {
  const parts = [];
  if (dropped) parts.push(`기록은 최근 ${STORAGE.maxSessions}개까지 보관해 가장 오래된 기록을 지웠습니다.`);
  if (stripped) parts.push(`녹화는 최근 ${STORAGE.maxRecordings}개까지만 보관해 오래된 기록의 녹화를 지웠습니다(측정값·메모는 남아 있음).`);
  return parts.join(' ');
}

function resolveSession(payload) {
  app.reviewSessions ??= [];
  if (payload.importedSession) {
    if (app.lastReview?.demo) release(app.lastReview);
    const session = payload.importedSession;
    // 데모 기록은 다시 불러와도 실제 기록 보관·비교 대상에 넣지 않습니다(실시간 데모와 같은 규칙).
    const note = session.demo ? '' : retentionText(keepRecent(session));
    app.lastReview = session;
    showToast(note ? `저장된 리포트 JSON을 불러왔습니다. ${note}` : '저장된 리포트 JSON을 불러왔습니다.', note ? 4800 : undefined);
    return session;
  }
  if (payload.samples) {
    if (app.lastReview?.demo) release(app.lastReview);
    const session = {
      id: crypto.randomUUID(), date: new Date().toLocaleString('ko-KR'), settings: structuredClone(app.settings),
      samples: payload.samples, demo: !!payload.demo, testMode: !!payload.testMode, media: payload.media ?? { blob: null, message: '녹화하지 않은 기록입니다.' }, reflection: '', nextFocus: '',
      markers: (payload.markers ?? []).map((m) => ({ t: Number(m.t) || 0, text: String(m.text || '') })),
    };
    session.url = session.media.blob ? URL.createObjectURL(session.media.blob) : null;
    session.review = buildReview(session.samples, session.settings, payload.durationSec);
    const note = session.demo ? '' : retentionText(keepRecent(session));
    if (note) showToast(note, 4800);
    app.lastReview = session;
    return session;
  }
  return app.lastReview;
}

function onKeyDown(e) {
  // 확인 대화상자 등 모달이 열려 있으면 뒤쪽 재생 단축키를 쓰지 않습니다.
  if (document.activeElement?.closest('dialog[open]') || document.querySelector('dialog[open]')) return;
  const menu = document.getElementById('report-menu');
  const menuOpen = !!menu?.open; // toggle 이벤트보다 먼저 올 수 있으므로 요소 상태를 직접 읽음
  if (e.key === 'Escape' && menuOpen) {
    e.preventDefault();
    menu.open = false;
    closeMenu();
    menu.querySelector('summary')?.focus();
    return;
  }
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return;
  if (menuOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault();
    const items = [...(menu?.querySelectorAll('[role=menuitem]:not(:disabled)') ?? [])];
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement);
    items[(idx + (e.key === 'ArrowDown' ? 1 : items.length - 1) + items.length) % items.length].focus();
    return;
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    if (document.activeElement?.getAttribute('role') === 'tab') return;
    e.preventDefault();
    const delta = (e.shiftKey ? 5 : 1) * (e.key === 'ArrowRight' ? 1 : -1);
    seek(live.get().t + delta);
  } else if (e.key === ' ' && $('answer-player') && tag !== 'BUTTON' && tag !== 'SUMMARY') {
    e.preventDefault();
    const v = $('answer-player');
    if (v.paused) v.play().catch(() => {}); else v.pause();
  }
}

export function enter(appRef, payload = {}) {
  app = appRef; root = document.getElementById('screen-report');
  current = resolveSession(payload);
  if (!current) { app.go('setup'); return; }
  const session = current;
  const previous = session.demo || !session.settings.question ? [] : app.reviewSessions.filter((x) => x !== session && x.settings.question === session.settings.question);
  store = createStore({
    filter: 'all', momentBucket: 'outOfRange', selectedMoment: null, selectedMomentItem: null,
    chartDetail: false, tab: 'moments', menuOpen: false, playbackRate: 1,
    markers: session.markers.slice(), reflection: session.reflection ?? '', nextFocus: session.nextFocus ?? '',
    noteState: isStored(session) ? '메모는 이 브라우저에 자동 저장됩니다.' : '메모는 현재 탭에만 유지됩니다.',
    previousId: '',
  });
  live = createStore({ t: 0 });
  const props = {
    session, allSessions: session.demo ? [] : app.reviewSessions, previous, debug: !!app.debug,
    store, live, actions, describe: (t) => describeAt(session, t, !!app.debug),
  };
  unmountMain = mountScreen(root, h(ReportScreen, props));
  unmountActions = mountScreen(document.getElementById('topbar-right'), h(ReportActions, { session, store, actions }));

  menuCloseHandler = (e) => {
    const menu = document.getElementById('report-menu');
    if (menu?.open && !menu.contains(e.target)) { menu.open = false; closeMenu(); }
  };
  document.addEventListener('click', menuCloseHandler);
  keyHandler = onKeyDown;
  window.addEventListener('keydown', keyHandler);

  chart = createReportChart($('report-chart'), session.samples, session.review, session.settings, seek, { detail: false });
  chart?.setMarkers?.(session.markers);
  ensurePrintChart();
  // 숨겨진 탭 패널은 CSS(@media print)가 인쇄에 포함합니다. 여기서는 차트 이미지만 보장합니다.
  const before = () => { if (root) ensurePrintChart(); };
  window.addEventListener('beforeprint', before);
  printHandlers = { before };
}

export function leave() {
  flushSave();
  stopPlayers(); chart?.remove(); chart = null;
  if (menuCloseHandler) { document.removeEventListener('click', menuCloseHandler); menuCloseHandler = null; }
  if (keyHandler) { window.removeEventListener('keydown', keyHandler); keyHandler = null; }
  if (printHandlers) { window.removeEventListener('beforeprint', printHandlers.before); printHandlers = null; }
  unmountActions?.(); unmountActions = null;
  unmountMain?.(); unmountMain = null;
  store = null; live = null;
  root = null;
}
