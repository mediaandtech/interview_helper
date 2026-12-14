import * as setup from './setup.js';
import * as practice from './practice.js';
import * as report from './report.js';
import * as gazetest from './gazetest.js';
import * as records from './records.js';
import { render, h } from 'preact';
import { Shell, navigate } from './preact/Shell.jsx';
import { startAudio } from '../sensors/audio.js';
import { initGaze } from '../sensors/gaze.js';
import { loadSessions } from '../util/session-db.js';
import { buildReview } from '../analysis/review.js';
import { REVIEW } from '../config.js';
// 색·간격 등 디자인 토큰은 css/tokens.css 가 원본입니다(p5 그림용 값은 js/config.js, 테스트로 일치 확인).

const screens = { setup, practice, report, gazetest, records };

/** 화면 사이에 공유하는 상태 */
export const app = {
  settings: null,      // Settings (setup이 채움)
  sensors: { audio: null, gaze: null },
  /** 실제 장치를 여는 서비스. 브라우저 검증에서는 합성 센서로 교체합니다(window.app.services). */
  services: { startAudio, initGaze },
  demo: new URLSearchParams(location.search).has('demo'),
  testMode: new URLSearchParams(location.search).has('test'),
  current: null,
  debug: new URLSearchParams(location.search).has('debug'),

  go(name, payload) {
    if (this.current) screens[this.current].leave?.(name);
    document.querySelectorAll('.screen').forEach((el) => el.classList.toggle('active', el.id === `screen-${name}`));
    document.body.dataset.screen = name;
    // 셸은 동기 렌더링되므로 다음 화면이 #topbar-right 슬롯에 바로 동작 버튼을 붙일 수 있습니다.
    this.current = name;
    this.renderShell();
    screens[name].enter(this, payload);
    // 데모 자동 전환 중에는 더 최근 화면의 초점을 덮어쓰지 않습니다.
    if (this.current === name) {
      const screen = document.getElementById(`screen-${name}`);
      screen.setAttribute('tabindex', '-1');
      screen.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
      const titles = { setup: '연습 준비', practice: '실시간 모니터링', report: '분석 리포트', gazetest: '시선 감지 테스트', records: '연습 기록' };
      document.title = `${titles[name]} | 인터뷰 스튜디오`;
    }
  },

  renderShell() {
    render(h(Shell, { current: this.current, hasReview: !!this.lastReview, onNavigate: (dest) => navigate(this, dest) }), document.getElementById('app-top'));
  },
};

/** 이 브라우저에 저장된 기록을 불러옵니다(기록 화면은 이 약속이 끝난 뒤 목록을 그립니다). */
app.sessionsReady = loadSessions().then((saved) => {
  const inTab = app.reviewSessions ?? [];
  const ids = new Set(inTab.map((x) => x.id));
  // 계산 방식이 바뀌기 전에 저장한 기록은 표본으로 다시 계산합니다(저장값은 그대로).
  for (const x of saved) if (x.review?.reviewVersion !== REVIEW.reviewVersion && x.samples?.length) x.review = buildReview(x.samples, x.settings, x.review?.durationSec);
  app.reviewSessions = [...saved.filter((x) => !ids.has(x.id)), ...inTab];
  app.lastReview ??= app.reviewSessions.at(-1) ?? null;
  if (app.current && app.current !== 'practice') app.renderShell();
});

if (app.debug) document.getElementById('debug').hidden = false;

/** ?debug=1 일 때 화면 구석에 원시 값을 보여 줍니다 */
export function debugLine(obj) {
  if (!app.debug) return;
  document.getElementById('debug').textContent = Object.entries(obj)
    .map(([k, v]) => `${k}: ${typeof v === 'number' ? v.toFixed(2) : v}`)
    .join('\n');
}

window.addEventListener('beforeunload', (e) => {
  // 실제 기록은 이 브라우저에 저장되므로 경고하지 않습니다. 데모 기록의 메모만 저장되지 않습니다.
  const hasUnsavedDemoNote = !!app.lastReview && (!!app.lastReview.reflection?.trim() || (app.lastReview.markers?.length ?? 0) > 0);
  if (app.current === 'practice' || hasUnsavedDemoNote) {
    e.preventDefault();
    e.returnValue = '';
  }
});

window.app = app; // 콘솔 디버깅용
app.go(new URLSearchParams(location.search).has('gazetest') ? 'gazetest' : 'setup');
