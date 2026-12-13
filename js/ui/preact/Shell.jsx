// 앱 셸: 좌측 아이콘 레일 + 상단 툴바. 툴바 오른쪽 #topbar-right 는 화면별 동작 루트가 렌더링하는 명시적 슬롯입니다
// (셸은 빈 컨테이너만 소유하고 내부는 각 화면 컨트롤러가 mountScreen 으로 채우고 정리합니다).
import { Icon } from './components/primitives.jsx';

const TITLES = { setup: '연습 준비', practice: '답변 모니터링', report: '기록 돌아보기', records: '연습 기록', gazetest: '시선 점검' };
const SHORT = { setup: '준비', report: '리포트', records: '기록', gazetest: '시선' };
const ICON = { setup: 'setup', report: 'report', records: 'records', gazetest: 'gaze' };

/** 레일 이동 규칙(기존 bindStudioNavigation 과 동일) */
export function navigate(app, destination) {
  if (destination === app.current) {
    if (destination === 'setup') document.getElementById('question')?.focus();
    return;
  }
  if (app.current === 'practice') return;
  app.onNavigate?.(destination);
  if (destination === 'setup') {
    const trigger = document.getElementById('setup') || document.getElementById('gt-exit');
    if (trigger) trigger.click(); else app.go('setup');
  } else if (destination === 'records') {
    app.go('records');
  } else if (destination === 'report') {
    if (app.lastReview) app.go('report');
  } else if (destination === 'gazetest') {
    app.go('gazetest');
  }
}

export function Shell({ current, hasReview, onNavigate }) {
  const item = (key, enabled, id) => (
    <button type="button" class="nav-item" id={id} data-shortcut={key} title={TITLES[key]}
      aria-current={current === key ? 'step' : undefined} disabled={!enabled} onClick={() => onNavigate(key)}>
      <Icon name={ICON[key]} size={18} />
      <span class="nav-short" aria-hidden="true">{SHORT[key]}</span>
      <span class="sr-only">{TITLES[key]}</span>
    </button>
  );
  const live = current === 'practice';
  return (
    <>
      <aside class="studio-sidebar studio-rail" aria-label="스튜디오 메뉴">
        <div class="studio-brand" title="인터뷰 스튜디오"><span class="brand-mark" aria-hidden="true"><Icon name="studio" size={20} /></span></div>
        <nav class="studio-nav" aria-label="연습 화면">
          {item('setup', !live)}
          {/* 리포트: 마지막으로 본(또는 방금 끝낸) 기록을 바로 엽니다. 기록: 저장된 기록 목록(언제든 열 수 있음) */}
          {item('report', !live && (hasReview || current === 'report'), 'nav-report')}
          {item('records', !live, 'nav-records')}
        </nav>
        <div class="rail-spacer" />
        <nav class="studio-nav studio-tools" aria-label="점검 도구">{item('gazetest', !live, 'gaze-test')}</nav>
      </aside>
      <div class="workspace-toolbar">
        <div class="workspace-breadcrumb">
          <span class="workspace-app">인터뷰 스튜디오</span>
          <span class="sep" aria-hidden="true">/</span>
          <b>{TITLES[current] ?? TITLES.gazetest}</b>
        </div>
        <div id="topbar-right" />
      </div>
    </>
  );
}
