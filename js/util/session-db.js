// 연습 기록을 이 브라우저(IndexedDB)에 저장합니다. 서버로 보내지 않습니다.
// 측정값·메모와 녹화 파일(Blob)을 함께 보관하고, 보관 개수는 config.js(STORAGE)·retention.js 규칙을 따릅니다.
// IndexedDB 를 쓸 수 없는 환경(사생활 보호 창 등)에서는 조용히 저장을 건너뛰고 탭 메모리로만 동작합니다.

const DB_NAME = 'interview-studio';
const STORE = 'sessions';
const VERSION = 1;

let dbPromise = null;

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  dbPromise ??= new Promise((resolve) => {
    let req;
    try { req = indexedDB.open(DB_NAME, VERSION); } catch { resolve(null); return; }
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
  return dbPromise;
}

/** 저장소 작업 한 번. 저장소가 없으면 null, 실패하면 예외(오류 이름 유지). */
async function run(mode, work) {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = work(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req && 'result' in req ? req.result : true);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/**
 * 세션 → 저장할 값. 화면 전용 값(url)과 원고 전문은 넣지 않습니다.
 * @param {{ withoutMedia?: boolean }} [opts] 용량이 모자랄 때 녹화를 빼고 저장
 */
export function toRecord(session, { withoutMedia = false } = {}) {
  const { script: _script, ...settings } = session.settings ?? {};
  const blob = withoutMedia ? null : session.media?.blob ?? null;
  return {
    id: session.id,
    sourceId: session.sourceId ?? null,
    date: session.date,
    savedAt: session.savedAt ?? Date.now(),
    settings,
    samples: session.samples,
    review: session.review,
    reflection: session.reflection ?? '',
    nextFocus: session.nextFocus ?? '',
    markers: session.markers ?? [],
    testMode: !!session.testMode,
    imported: !!session.imported,
    media: {
      blob,
      message: blob ? '' : withoutMedia && session.media?.blob ? '저장 공간이 부족해 녹화는 이 브라우저에 저장하지 못했습니다.' : session.media?.message || '녹화하지 않은 기록입니다.',
    },
  };
}

/** 저장된 값 → 세션(재생용 url 은 여기서 만듭니다). */
export function fromRecord(record, createUrl = (b) => URL.createObjectURL(b)) {
  const blob = record.media?.blob ?? null;
  return {
    ...record,
    demo: false,
    settings: record.settings ?? {},
    markers: record.markers ?? [],
    reflection: record.reflection ?? '',
    nextFocus: record.nextFocus ?? '',
    media: { blob, message: record.media?.message ?? '' },
    url: blob ? createUrl(blob) : null,
  };
}

/**
 * 세션 저장. 결과: 'ok' | 'no-media'(용량 부족으로 녹화 없이 저장) | 'unavailable' | 'failed'
 */
export async function saveSession(session) {
  try {
    const done = await run('readwrite', (store) => store.put(toRecord(session)));
    return done === null ? 'unavailable' : 'ok';
  } catch (err) {
    if (session.media?.blob && err?.name === 'QuotaExceededError') {
      try { await run('readwrite', (store) => store.put(toRecord(session, { withoutMedia: true }))); return 'no-media'; } catch { /* 아래 */ }
    }
    return 'failed';
  }
}

export async function deleteSessions(ids) {
  if (!ids.length) return;
  try { await run('readwrite', (store) => { ids.forEach((id) => store.delete(id)); return null; }); } catch { /* 탭 메모리에서는 이미 지움 */ }
}

export async function clearSessions() {
  try { await run('readwrite', (store) => store.clear()); } catch { /* 무시 */ }
}

let persistAsked = false;

/**
 * 공간이 부족할 때 브라우저가 이 사이트의 저장 기록을 임의로 지우지 않도록 요청합니다(한 번만).
 * Chrome·Edge 는 묻지 않고 사이트 사용 정도로 허용 여부를 정합니다. 결과: true | false | null(지원 안 함)
 */
export async function requestPersistence() {
  const storage = typeof navigator !== 'undefined' ? navigator.storage : null;
  if (!storage?.persist) return null;
  try {
    if (await storage.persisted?.()) return true;
    if (persistAsked) return false;
    persistAsked = true;
    return await storage.persist();
  } catch {
    return null;
  }
}

/** 이 사이트가 쓰는 저장 공간과 보호 여부. 지원하지 않으면 null */
export async function storageStatus() {
  const storage = typeof navigator !== 'undefined' ? navigator.storage : null;
  if (!storage?.estimate) return null;
  try {
    const [{ usage = 0, quota = 0 }, persisted] = await Promise.all([storage.estimate(), storage.persisted?.() ?? false]);
    return { usage, quota, persisted: !!persisted };
  } catch {
    return null;
  }
}

/** 저장된 기록을 오래된 순서로 돌려줍니다. */
export async function loadSessions() {
  try {
    const records = (await run('readonly', (store) => store.getAll())) ?? [];
    return records.sort((a, b) => (a.savedAt ?? 0) - (b.savedAt ?? 0)).map((r) => fromRecord(r));
  } catch {
    return [];
  }
}
