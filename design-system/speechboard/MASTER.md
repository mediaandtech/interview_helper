# 인터뷰 스튜디오 디자인 시스템 — MASTER (v6 · Tailwind CSS v4 · `ui-ux-pro-max`)

> 모든 화면 설계·리팩토링·UI/UX 개선의 전역 기준(Single Source of Truth)입니다.
> - 화면별 세부 규칙: `design-system/speechboard/pages/{setup,practice,report,gazetest}.md`
> - 통일성·재사용성·불필요 요소 제거·UI/UX 개선 분석: `design-system/speechboard/AUDIT.md`
> - 살아 있는 토큰·컴포넌트 카탈로그: `styleguide.html`

---

## 1. 아키텍처 & 기술 스택

| 항목 | 내용 |
|---|---|
| 제품 | 화상 면접·발표 중 목소리·시선을 모니터링하고 **스스로** 복기하는 비평가 셀프 모니터 스튜디오 (점수·합격 판정 없음) |
| UX 패턴 (`ui-ux-pro-max`) | **Real-Time / Operations Studio** — 실시간 텔레메트리는 실제 프레임 기반일 때만 live 표시(stale 분리), 집중 모드(측정값 숨김), 키보드 제어 및 `prefers-reduced-motion` 준수 |
| 디자인 테마 | **Interview Studio v6 Dual-Surface** — 밝은 면(Warm Cream & Forest) + 어두운 무대(Deep Forest Stage) |
| CSS 시스템 | **Tailwind CSS v4 (`tailwindcss@4.3` + `@tailwindcss/cli`, CSS-first `@theme`)** |
| CSS 파이프라인 | `css/tokens.css` (원본 토큰) + `css/app.css` (`@layer components`) + `css/tailwind.css` (진입점) → **`css/tailwind.out.css`** (`npm run build:css` / `npm run watch:css`) |
| 런타임 | 빌드 없는 ES 모듈(`js/`), p5.js 1.11.1, MediaPipe 로컬 자산 — **100% 오프라인·로컬 동작(외부 CDN·Google Fonts 금지)** |
| 글꼴 | `Pretendard`, `'Pretendard Variable'`, `Inter`, 시스템 고딕 (`Apple SD Gothic Neo`, `Noto Sans KR`, `Malgun Gothic`) / 모노스페이스 `ui-monospace` |

### Cascade Layer 계층 구조 (`css/tailwind.css`)
1. `@layer theme` — Tailwind v4 테마 변수 (`@theme inline` + `@theme`)
2. `@layer base` — Tailwind Preflight + 접근성 기본 보정 (`scroll-padding-top`, `dialog.studio-dialog { margin: auto }`, 목록 불릿)
3. `@layer components` — 앱 셸 및 컴포넌트 스타일 (`css/app.css`)
4. `@layer utilities` — Tailwind 유틸리티 클래스 및 커스텀 `@utility` (`surface-card`, `surface-stage`, `focus-ring`)

---

## 2. 핵심 디자인 원칙 (Non-Negotiable)

1. **측정값은 판정하지 않는다** — 속도·음량·음높이·시선 값이 참고 범위 밖이어도 초록/빨강 판정 색을 칠하지 않고 중립 문구(`참고 범위 안/위/아래`, `기준 대비 변화`, `○○ 응시`)로만 표시합니다.
2. **참고 범위는 위치만** — 게이지·그래프의 옅은 띠(`--range-band`)로 위치만 보여 줍니다.
3. **빨강(`--destructive`)은 두 곳에만** — ① 녹화 중 표시, ② 삭제·끝내기 같은 되돌리기 어려운 동작.
4. **이중 표면(Dual-Surface) 분리** — 준비·리포트·시선 점검은 **밝은 웜 크림 면**, 실시간 답변·카메라·10지점 보정은 **어두운 딥 포레스트 무대**.
5. **숫자는 고정폭** — 타이머·KPI·표·원시 수치는 항상 `tabular-nums`.
6. **오프라인·로컬 처리** — 외부 CDN·외부 폰트·서버 전송 금지.
7. **접근성(WCAG 2.2 AA)** — 일반 텍스트 대비 ≥ 4.5:1, 비텍스트 경계/아이콘 ≥ 3:1 목표, `focus-visible` 포레스트 링, `scroll-padding-top`으로 포커스 가림 방지, 키보드 탭 ←/→ 이동, 모바일 터치 타깃 ≥ 44px, `prefers-reduced-motion` 존중.
8. **장치 점검(`gazetest`)만 예외** — 장치 동작 확인 화면이므로 결과 표에만 ✓/✗ 및 `STATUS_COLORS`를 허용합니다.

---

## 3. 표준 디자인 토큰 & 스케일 (`css/tokens.css` ↔ `css/tailwind.css`)

> `css/tokens.css`의 `:root`가 원본이며 `js/config.js` (`THEME`, `SERIES_COLORS`)와 `tests/tokens.test.js`로 자동 동기화 검증합니다.
> `.practice` / `.precise-dialog` 내부에서는 의미 토큰(`--background`, `--card`, `--foreground`, `--primary`, `--border` 등)이 무대 색으로 재바인딩되므로 Tailwind 시맨틱 유틸리티(`bg-card`, `text-foreground`, `bg-primary`)가 두 표면에서 자동 적응합니다.

### 3.1 컬러 토큰 & 실측 WCAG 2.1 대비

| 표면 | CSS 변수 | Tailwind 유틸리티 | 값 | 실측 대비 (배경 기준) | 쓰임 |
|---|---|---|---|---|---|
| 면 | `--background` | `bg-background` | `#f4f3ee` | — | 페이지 웜 크림 바탕 |
| 면 | `--rail` / `--card` | `bg-rail` / `bg-card` | `#ffffff` | — | 레일 · 카드 · 패널 |
| 면 | `--foreground` | `text-foreground` | `#153831` | **11.51:1** (bg) / **12.79:1** (card) ✅ | 본문 · 제목 · 숫자 |
| 면 | `--muted` / `--muted-foreground` | `bg-muted` / `text-muted-foreground` | `#edf1ec` / `#54665f` | **5.49:1** (bg) / **6.10:1** (card) ✅ | 약한 면 / 설명 · 라벨 |
| 면 | `--primary` / `--primary-foreground` | `bg-primary` / `text-primary-foreground` | `#12715b` / `#ffffff` | **5.93:1** ✅ | 주 버튼 · 강조 · 포커스 링 |
| 면 | `--accent` / `--accent-foreground` | `bg-accent` / `text-accent-foreground` | `#d3f1de` / `#0d5946` | **6.87:1** ✅ | 활성 칩 · 토글 켜짐 |
| 면 | `--destructive` / `--danger-bg` | `bg-destructive` / `bg-danger-bg` | `#c23a30` / `#fbeeea` | **5.33:1** (white) / **4.70:1** (bg) ✅ | 녹화 중 · 삭제 · 끝내기 |
| 면 | `--warn` / `--warn-bg` | `text-warn` / `bg-warn-bg` | `#855800` / `#f8f4de` | **5.67:1** ✅ (AA 보정 완료) | 경고 상태 칩 |
| 면 | `--border` / `--input` | `border-border` / `border-input` | `#dce3dc` / `#7d9085` | **3.39:1** (card) / **3.05:1** (bg) ✅ (WCAG 1.4.11) | 외곽선 · 입력 경계 |
| 무대 | `--stage` / `--video` | `bg-stage` / `bg-video` | `#0c1613` | — | 통화 · 카메라 · 보정 바탕 |
| 무대 | `--stage-raise` / `--stage-hover` | `bg-stage-raise` / `bg-stage-hover` | `#16231e` / `#1f3029` | — | 관찰 독 · 플로팅 독 · 버튼 |
| 무대 | `--stage-line` | `border-stage-line` | `#577368` | **3.56:1** (stage) / **3.14:1** (raise) ✅ (WCAG 1.4.11) | 무대 내부 구분선 |
| 무대 | `--stage-text` / `--stage-muted` | `text-stage-text` / `text-stage-muted` | `#eaf4ef` / `#96aea4` | **16.39:1** / **7.80:1** ✅ | 무대 주/보조 글자 |
| 무대 | `--live` / `--live-ink` | `bg-live` / `text-live-ink` | `#6ee7b7` / `#06291e` | **12.09:1** (stage) / **10.25:1** ✅ | 라이브 시선 · 진행 강조 |
| 차트 | `--chart-1..5` | `bg-chart-1..5` | `#12715b`, `#429b82`, `#237c63`, `#c9baa4` (해치 패턴), `#e5eae5` | `SERIES_COLORS` 동기화 (`chart-3` vs `chart-4` 2.67:1 + 사선 해치) | 타임라인 · 시선 띠 · 분포 막대 |

### 3.2 표준 스케일 (신규/리팩토링 시 임의 px 금지)

- **Radius 6단계**:
  - `rounded-xs` (`--radius-xs: 8px`) — 내부 미니 셀, 작은 태그
  - `rounded-control` (`--radius-sm: 12px`) — 입력창, 브랜드 마크, 리스트 항목
  - `rounded-surface` (`--radius-md: 16px`) — 서브 패널, 스위치 행, 드롭다운 메뉴
  - `rounded-card` (`--radius-lg: 20px`) — 표준 카드, 위저드 카드
  - `rounded-stage` (`--radius-xl: 26px`) — 대형 카메라 스테이지, 모달
  - `rounded-pill` (`--radius-pill: 999px`) — 버튼, 배지, 알약 독, 세그먼트, 스태퍼
- **Typography 7단계**: `text-caption` (13px, 최소 권장 12px) · `text-body` (15px) · `text-lead` (18px) · `text-title` (22px) · `text-metric` (24px) · `text-stat` (28px) · `text-clock` (28px)
- **Spacing 4px 리듬**: `gap-1`(4) · `gap-2`(8) · `gap-3`(12) · `gap-4`(16) · `gap-5`(20) · `gap-6`(24) · `gap-8`(32) (`--space-1..8`)
- **Icon 3단계 (`ICON_SIZES`)**: `sm` (14px, 인라인 칩·보조 버튼) · `md` (16px, 아이콘 버튼·모달 닫기) · `lg` (20px, 브랜드·주요 앵커) — 선 두께 `stroke-width="1.8"` 통일
- **Z-Index 6계층**: `--z-overlay`(10) · `--z-toolbar`(35) · `--z-rail`(40) · `--z-popover`(60) · `--z-debug`(90) · `--z-skip`(120)
- **Motion**: `--dur-fast`(150ms) · `--dur-base`(200ms) · `--dur-slow`(320ms) · `--ease-standard` (`prefers-reduced-motion` 시 0ms)
- **Elevation**: `shadow-card`, `shadow-stage`, `shadow-float`
- **App Shell**: `w-rail` (68px), `h-toolbar` (58px), `--touch-min` (44px)

---

## 4. 재사용 컴포넌트 카탈로그 (`js/ui/components.js`)

문자열 인자는 자동 HTML 이스케이프, `*html` / `*Html` 인자는 안전한 마크업으로 삽입합니다.

| 카테고리 | 함수 | 용도 & 접근성/DOM 계약 |
|---|---|---|
| **Shell** | `topBar({ step, pageName, hasReview })` | 좌측 레일(`.studio-rail`) + 상단 툴바(`.workspace-toolbar`), `aria-current="step"`, `#topbar-right` |
| **Action** | `button({ label, id, variant, size, attrs })` | 알약형 버튼 `.btn[data-variant][data-size]` |
| **Action** | `iconButton({ iconName, label, id, size, attrs })` | 아이콘 전용 버튼 `.icon-btn` — `aria-label`·`title` 필수 |
| **Icon** | `icon(name, size)` + `ICON_SIZES` | 인라인 SVG (`sm`/`md`/`lg` 또는 px), `aria-hidden="true"`, 명시적 `width`/`height` |
| **Status** | `badge({ label, variant })` | 분류·녹화 배지 `.badge[data-variant]` |
| **Status** | `deviceChip({ id, iconName, label, state })` | 카메라·마이크 상태 칩 `.device-chip[data-state]` |
| **Surface** | `card({ title, description, html, footerHtml, id, className })` | 구조화 카드 `.card > header / section / footer` |
| **Surface** | `modal({ id, title, bodyHtml, footerHtml })` + `bindDialogs(root)` | 네이티브 `<dialog class="studio-dialog">`, `[data-close-dialog]` |
| **Form** | `field({ label, forId, controlHtml, hint })` | 라벨 + 입력 + 힌트 `.field > .label` |
| **Form** | `switchField({ id, label, hint, checked })` | 포레스트 토글 스위치 `input.input[role=switch]` |
| **Form** | `segmented({ name, options, value })` | 단일 선택 세그먼트 `.tabs.segmented [role=tab]` |
| **Nav** | `tabs({ id, items, selected })` + `bindTabs(root)` | 탭 + 패널(숨겨도 DOM 유지, ←/→ 키보드 지원) |
| **Data** | `kpiPill({ label, value, sub })` | 리포트 상단 핵심 수치 알약 `.kpi-pill` |
| **Data** | `statGrid(items)` / `infoRow({ label, value })` | 2열 요약 지표 그리드 / 2열 메타 행 |
| **Data** | `dataTable({ columns, rowsHtml })` / `emptyState({ title, text })` | 표 `.table-container > .table` / 빈 상태 `.empty` |
| **Telemetry** | `metricCard({ id, title, numId, stateId, extraHtml })` | 실시간 중립 지표 카드 `.card.metric[data-status]` |
| **Telemetry** | `miniGazeMap({ id, lensId, gridId, dotId, zoneId, ... })` | 3×3 개인화 시선 미니맵 (`setup`·`practice` 공용) |
| **Telemetry** | `checklist(items)` / `createGauge(el, opt)` / `createProgress(el)` | 장치 확인 체크리스트 / 범위 밴드 게이지 / 진행 막대 |

---

## 5. Tailwind v4 (`html-tailwind 4.3`) 구현 규칙 & Pre-Delivery 체크리스트

1. **시맨틱 토큰 우선**: `bg-blue-500`·`bg-[#12715b]` 대신 `bg-primary`, `bg-card`, `text-foreground`, `bg-stage`, `text-live` 사용.
2. **완전한 정적 클래스명**: `` `bg-${color}` `` 형태 금지 — 정적 맵으로 완전한 클래스 문자열 작성.
3. **압축 라벨 오버플로우 규칙**: 컬렉션은 `flex flex-wrap gap-2`, 단일 라벨은 `min-w-0 whitespace-nowrap truncate` + 아이콘 `shrink-0`, hover-only `title` 의존 지양.
4. **불필요한 `@apply` 지양**: HTML/JS 템플릿에 유틸리티를 직접 조합하고 반복 표면만 `@utility`로 정의.
5. **CSS 변경 후 빌드 & 검증**: 새 Tailwind 클래스 추가 시 `npm run build:css` 실행 후 `npm test` + `npm run test:browser`로 검증.
6. **이모지 아이콘 금지**: 모든 아이콘은 `components.js`의 `icon()` SVG 사용.
7. **테스트·불변식 준수**:
   - `css/app.css` `@media print` 이전 구간 raw hex 0건 (`tests/tokens.test.js`)
   - `css/tokens.css` ↔ `js/config.js` 값 일치
   - 데스크톱 1280×800 무스크롤, 모바일 375px·320px 가로 오버플로우 0, A4 인쇄 검증 통과
