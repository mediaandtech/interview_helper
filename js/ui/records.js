// ④ 연습 기록 컨트롤러: 이 브라우저에 저장된 기록 목록 · 열기 · 삭제. 화면은 Preact(RecordsScreen)가 그립니다.
import { h } from 'preact';
import { createStore } from './preact/store.js';
import { mountScreen } from './preact/bridges/mount.js';
import { RecordsScreen, RecordsActions } from './preact/screens/Records.jsx';
import { confirmDialog } from './preact/components/Dialog.jsx';
import { showToast } from './toast.js';
import { release } from './report.js';
import { deleteSessions, clearSessions, requestPersistence, storageStatus } from '../util/session-db.js';
import { STORAGE } from '../config.js';

let app, store, unmountMain, unmountActions, generation = 0;

/** 최신 기록이 위로 */
const newestFirst = () => (app.reviewSessions ?? []).slice().reverse();
const refresh = () => {
  store?.set({ sessions: newestFirst(), loading: false });
  // 사용 공간은 비동기로 읽어 따로 갱신합니다.
  const target = store;
  storageStatus().then((storage) => { if (store === target) store.set({ storage }); });
};

function open(id) {
  const session = app.reviewSessions?.find((x) => x.id === id);
  if (!session) return;
  app.lastReview = session;
  app.go('report');
}

async function remove(id) {
  const session = app.reviewSessions?.find((x) => x.id === id);
  if (!session) return;
  const ok = await confirmDialog({
    title: '이 기록을 삭제할까요?',
    message: `${session.settings?.question || '제목 없는 연습'} · ${session.date} 기록의 측정값, 녹화, 메모가 이 브라우저에서 삭제되며 되돌릴 수 없습니다.`,
    confirmLabel: '기록 삭제',
    variant: 'destructive',
  });
  if (!ok || !store) return;
  app.reviewSessions = app.reviewSessions.filter((x) => x !== session);
  if (app.lastReview === session) app.lastReview = app.reviewSessions.at(-1) ?? null;
  release(session);
  await deleteSessions([session.id]);
  refresh();
  app.renderShell(); // 마지막 리포트가 지워졌으면 리포트 버튼 상태를 바꿉니다
  showToast('기록을 삭제했습니다.');
}

async function clearAll() {
  const ok = await confirmDialog({
    title: '저장된 기록을 모두 삭제할까요?',
    message: '이 브라우저에 저장된 모든 기록, 녹화 파일, 메모가 즉시 삭제되며 되돌릴 수 없습니다.',
    confirmLabel: '모두 삭제',
    variant: 'destructive',
  });
  if (!ok || !store) return;
  for (const session of app.reviewSessions ?? []) release(session);
  if (app.lastReview && !app.lastReview.demo) app.lastReview = null;
  app.reviewSessions = [];
  await clearSessions();
  refresh();
  app.renderShell();
  showToast('저장된 기록을 모두 삭제했습니다.');
}

export function enter(appRef) {
  const gen = ++generation;
  app = appRef;
  store = createStore({ sessions: newestFirst(), loading: !!app.sessionsReady, limits: STORAGE, storage: null });
  const actions = { open, remove, clearAll, newPractice: () => app.go('setup') };
  unmountMain = mountScreen(document.getElementById('screen-records'), h(RecordsScreen, { store, actions }));
  unmountActions = mountScreen(document.getElementById('topbar-right'), h(RecordsActions, { store, actions }));
  // 저장된 기록을 아직 불러오는 중이면 끝난 뒤 목록을 다시 그립니다.
  Promise.resolve(app.sessionsReady).then(async () => {
    if (gen !== generation) return;
    // 예전에 저장한 기록이 있으면 보호 요청을 한 번 더 시도합니다(이미 허용됐으면 그대로).
    if (app.reviewSessions?.length) await requestPersistence();
    if (gen === generation) refresh();
  });
}

export function leave() {
  generation++;
  unmountActions?.(); unmountActions = null;
  unmountMain?.(); unmountMain = null;
  store = null;
}
