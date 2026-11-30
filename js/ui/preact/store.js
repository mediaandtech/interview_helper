// 화면 컨트롤러 ↔ Preact 뷰 사이의 최소 상태 저장소(전역 상태 라이브러리 대신).
// 컨트롤러는 set() 으로 바꾸고, 뷰는 useStore() 로 구독합니다. 고빈도 값은 별도 저장소로 나눠 좁은 부품만 다시 그립니다.
import { useLayoutEffect, useState } from 'preact/hooks';

export function createStore(initial) {
  let state = initial;
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      const next = typeof patch === 'function' ? patch(state) : patch;
      let changed = false;
      for (const k in next) if (!Object.is(state[k], next[k])) { changed = true; break; }
      if (!changed) return;
      state = { ...state, ...next };
      for (const fn of subs) fn(state);
    },
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
}

/** 저장소 구독. 레이아웃 효과로 연결해 첫 렌더 직후부터 갱신을 놓치지 않습니다. */
export function useStore(store) {
  const [state, setState] = useState(store.get());
  useLayoutEffect(() => {
    setState(store.get());
    return store.subscribe(setState);
  }, [store]);
  return state;
}
