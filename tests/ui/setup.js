import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/preact';

// happy-dom 의 Web Animations 는 취소 시 처리되지 않은 AbortError 를 남기므로, 컴포넌트 테스트는
// 모션 감소 환경(애니메이션 없이 최종 상태만 표시)에서 실행합니다. 실제 모션은 브라우저 검증에서 확인합니다.
const realMatchMedia = globalThis.matchMedia?.bind(globalThis);
globalThis.matchMedia = (query) => (query.includes('prefers-reduced-motion')
  ? { matches: true, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false }
  : realMatchMedia(query));

afterEach(() => cleanup());
