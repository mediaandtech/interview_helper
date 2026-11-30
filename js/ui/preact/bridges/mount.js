// 화면별 Preact 루트 연결. 한 화면 루트는 Preact만 소유하며 정리 시 render(null) 로 해제합니다.
import { render } from 'preact';

/**
 * @param {HTMLElement} root  Preact가 단독으로 소유할 컨테이너
 * @param {import('preact').VNode} vnode
 * @returns {() => void} 정리 함수(구독·리스너·p5 등 컴포넌트 effect 정리 포함). 여러 번 불러도 안전합니다.
 */
export function mountScreen(root, vnode) {
  render(vnode, root);
  let mounted = true;
  return () => {
    if (!mounted) return;
    mounted = false;
    render(null, root);
  };
}
