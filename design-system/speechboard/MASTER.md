# 인터뷰 스튜디오 디자인 시스템 — MASTER (v7 · Preact · Tailwind CSS v4)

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
| 디자인 테마 | **Interview Studio v7** — 펄 화이트 작업 면(준비·리포트·점검) + 잉크 차콜 무대(실시간·보정), 깊은 청록 주 동작 |
| UI 런타임 | **Preact 11 + JSX**(Vite 8 빌드). 화면 컨트롤러(`js/ui/*.js`)가 장치·측정 루프·녹화·세션을 소유하고, Preact 화면(`js/ui/preact/screens/`)은 저장소(`store.js`)를 구독해 그림 |
| 모션 | **Motion 14** JavaScript API(`js/ui/preact/motion.js`) + CSS 전환. transform·opacity만, 상태 변경을 애니메이션 완료에 종속시키지 않음 |
| CSS 시스템 | **Tailwind CSS v4 (`tailwindcss@4.3` + `@tailwindcss/cli`, CSS-first `@theme`)** |
| CSS 파이프라인 | `css/tokens.css` (원본 토큰) + `css/app.css` (`@layer components`) + `css/tailwind.css` (진입점) → **`css/tailwind.out.css`** (`npm run build:css` / `npm run watch:css`) |
| 런타임 자산 | p5.js 1.11.1, MediaPipe 모델·WASM (`public/vendor/`, 번들하지 않고 같은 경로로 복사) — **100% 오프라인·로컬 동작(외부 CDN·Google Fonts 금지)**. `base: './'` 상대 경로 빌드로 하위 경로 배포 지원 |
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
4. **두 표면 분리** — 준비·리포트·시선 점검은 **펄 화이트 면**, 실시간 답변·카메라·10지점 보정은 **잉크 차콜 무대**. 무대 안 패널은 선을 겹치지 않고 밝기 차이(무대 < 패널 < 카드)로 구분합니다.
4-1. **그라데이션은 배경·브랜드에만** — `--wash-*`(민트·시안·라일락)는 준비 화면 배경, `--brand-gradient`는 주 버튼·브랜드 마크에만 씁니다. 데이터 의미 색·녹화 상태 색과 섞지 않습니다.
4-2. **유리 재질은 툴바·일부 조작부만** — 상단 툴바·장치 확인 바에만 `backdrop-filter`를 쓰고, 미지원 환경은 불투명 면(`--glass-solid`)으로 대체합니다. 본문·폼·차트는 불투명.
5. **숫자는 고정폭** — 타이머·KPI·표·원시 수치는 항상 `tabular-nums`.
6. **오프라인·로컬 처리** — 외부 CDN·외부 폰트·서버 전송 금지.
7. **접근성(WCAG 2.2 AA)** — 일반 텍스트 대비 ≥ 4.5:1, 비텍스트 경계/아이콘 ≥ 3:1 목표, `focus-visible` 청록 링, `scroll-padding-top`으로 포커스 가림 방지, 키보드 탭 ←/→ 이동, 터치 환경(`pointer: coarse`) 조작 요소 ≥ 44px, `prefers-reduced-motion` 존중.
8. **장치 점검(`gazetest`)만 예외** — 장치 동작 확인 화면이므로 결과 표에만 ✓/✗ 및 `STATUS_COLORS`를 허용합니다.

---

## 3. 표준 디자인 토큰 & 스케일 (`css/tokens.css` ↔ `css/tailwind.css`)

> `css/tokens.css`의 `:root`가 원본이며 `js/config.js` (`THEME`, `SERIES_COLORS`)와 `tests/tokens.test.js`로 자동 동기화 검증합니다.
> `.practice` / `.precise-dialog` 내부에서는 의미 토큰(`--background`, `--card`, `--foreground`, `--primary`, `--border` 등)이 무대 색으로 재바인딩되므로 Tailwind 시맨틱 유틸리티(`bg-card`, `text-foreground`, `bg-primary`)가 두 표면에서 자동 적응합니다.

### 3.1 컬러 토큰 & 실측 WCAG 대비 (v7)

| 표면 | CSS 변수 | 값 | 실측 대비 | 쓰임 |
|---|---|---|---|---|
| 면 | `--background` | `#f6f8f9` | — | 펄 바탕 |
| 면 | `--rail` / `--card` | `#ffffff` | — | 레일 · 카드 · 패널 |
| 면 | `--foreground` | `#142129` | **15.41:1** (bg) / **16.42:1** (card) | 본문 · 제목 · 숫자 |
| 면 | `--muted` / `--muted-foreground` | `#eef2f4` / `#52606a` | **6.08:1** (bg) / **5.75:1** (muted) / 배경 그라데이션 위 최저 **4.84:1** | 약한 면 / 설명 · 라벨 |
| 면 | `--primary` / `--primary-foreground` | `#0a6b70` / `#ffffff` | **6.27:1** | 주 동작 · 강조 · 포커스 링 |
| 면 | `--accent` / `--accent-foreground` | `#d4efed` / `#08575b` | **6.88:1** | 선택 면 · 토글 켜짐 |
| 면 | `--destructive` / `--danger-bg` | `#c23a30` / `#fbeeea` | **5.33:1** (white) / **4.70:1** | 녹화 중 · 삭제 · 끝내기 |
| 면 | `--warn` / `--warn-bg` | `#845a00` / `#fbf3dc` | **5.50:1** | 경고 상태 칩 |
| 면 | `--border` / `--input` | `#dde4e8` / `#7a8a94` | input **3.57:1** (card) / **3.35:1** (bg) | 외곽선 · 입력 경계 |
| 재질 | `--wash-mint` / `--wash-cyan` / `--wash-lilac` | `#c8f1e2` / `#c4eaf3` / `#e2dbf6` | 글자 배경으로 쓰지 않음 | 준비 화면 배경 |
| 무대 | `--stage` / `--video` | `#14181c` / `#0e1114` | — | 실시간 · 카메라 · 보정 바탕 |
| 무대 | `--stage-raise` / `--stage-hover` | `#1d2228` / `#272d34` | — | 관찰 패널 · 조작부 · 버튼 |
| 무대 | `--stage-line` | `#66737e` | **3.67:1** (stage) / **3.29:1** (raise) | 무대 구분선(최소 사용) |
| 무대 | `--stage-text` / `--stage-muted` | `#eef2f5` / `#a2adb7` | **15.85:1** / **7.81:1** | 무대 주/보조 글자 |
| 무대 | `--live` / `--live-ink` | `#5eead4` / `#042f2e` | **12.06:1** (stage) / **9.78:1** | 라이브 시선 · 진행 강조 |
| 차트 | `--chart-1..5` | `#0a6b70`, `#3f9ea3`, `#1f7f84`, `#c9c2d9`(해치), `#e7ecef` | `SERIES_COLORS` 동기화, chart-3 vs chart-4 **2.76:1** + 사선 해치 | 타임라인 · 시선 띠 · 분포 |

### 3.2 표준 스케일 (신규/리팩토링 시 임의 px 금지)

- **Radius — 역할별**:
  - `--radius-control` (10px) — 버튼, 입력창, 스위치 행, 아이콘 버튼, 브랜드 마크
  - `--radius-panel` (16px) — 카드, 위저드 카드, 지표 카드, 모달, 장치 확인 바
  - `--radius-stage` (22px) — 카메라 무대, 관찰 패널, 스타일 가이드 무대
  - `--radius-pill` (999px) — 칩, 배지, 탭, 세그먼트, 스태퍼, 하단 조작 독
- **Typography**: `text-caption` (13px, 최소 권장 12px) · `text-body` (15px) · `text-lead` (18px) · `text-title` (24px) · `--fs-display` (34px, 준비 화면 제목 · 모바일 28px) · `text-metric` (24px) · `text-stat` (28px) · `text-clock` (28px)
- **Spacing 4px 리듬**: `gap-1`(4) · `gap-2`(8) · `gap-3`(12) · `gap-4`(16) · `gap-5`(20) · `gap-6`(24) · `gap-8`(32) (`--space-1..8`)
- **Icon 3단계 (`ICON_SIZES`)**: `sm` (14px, 인라인 칩·보조 버튼) · `md` (16px, 아이콘 버튼·모달 닫기) · `lg` (20px, 브랜드·주요 앵커) — 선 두께 `stroke-width="1.8"` 통일
- **Z-Index 6계층**: `--z-overlay`(10) · `--z-toolbar`(35) · `--z-rail`(40) · `--z-popover`(60) · `--z-debug`(90) · `--z-skip`(120)
- **Motion**: 버튼 눌림 `--dur-press`(140ms) · 선택/탭 `--dur-base`(200ms) · 단계/모달 `--dur-slow`(280ms) · `--ease-standard`. JS 쪽은 `motion.js`의 `DURATION`(같은 값).
  - 같은 요소의 새 전환은 이전 전환을 즉시 멈추고 마지막 상태로 수렴(`play()`/`stop()`).
  - 준비 화면 배경 이동은 1단계에서만 움직이고 장치 확인·보정·실시간·시선 점검 중에는 정지.
  - 표적·실시간 수치·차트·미니맵 위치에는 보간·카운트업을 쓰지 않음. `prefers-reduced-motion`이면 애니메이션 없이 최종 상태만 표시.
- **Elevation**: `shadow-card`, `shadow-stage`, `shadow-float`
- **App Shell**: `w-rail` (68px), `h-toolbar` (58px), `--touch-min` (44px)

---

## 4. 재사용 컴포넌트 카탈로그 (`js/ui/preact/components/`)

모든 사용자 문자열은 JSX 텍스트로 출력되어 HTML로 해석되지 않습니다. 상태별 예시는 `styleguide.html`, 동작 검증은 `tests/ui/*.test.jsx`.

| 카테고리 | 컴포넌트 | 용도 & 접근성/DOM 계약 |
|---|---|---|
| **Shell** | `Shell` (`preact/Shell.jsx`) | 좌측 레일 + 상단 툴바, `aria-current="step"`, 화면 동작용 빈 슬롯 `#topbar-right`(각 화면이 별도 루트로 렌더링·정리) |
| **Action** | `Button` | `.btn[data-variant][data-size]`, `loading`(aria-busy, 클릭 차단·포커스 유지), `disabled`, 선택 아이콘 |
| **Action** | `IconButton` | `.icon-btn`, `label` → `aria-label`·`title` 필수 |
| **Icon** | `Icon` + `ICON_SIZES` (`icons.js`) | 인라인 SVG, `aria-hidden`. 부족한 아이콘만 Lucide 경로로 보완 |
| **Status** | `Badge`, `DeviceChip` | `.badge[data-variant]`, `.device-chip[data-state=idle|active|ok|warn|off]` — 측정값 판정에는 쓰지 않음 |
| **Surface** | `Card`, `Dialog`, `confirmDialog()` | 네이티브 `<dialog>`: Esc·배경·닫기 버튼, 닫으면 연 요소로 포커스 복원. `confirmDialog`는 Promise<boolean> |
| **Form** | `Field`, `Switch`, `Segmented` | 라벨 연결 · 오류(`role=alert`) / `role=switch` / 라디오 그룹(←/→/Home/End) |
| **Nav** | `Tabs` | 탭 + 패널(숨겨도 DOM 유지 → 입력 보존), ←/→/Home/End |
| **Data** | `KpiPill`, `InfoRow`, `DataTable`, `EmptyState` | 리포트 요약 · 메타 행 · 표(`scope=col`) · 빈 상태 |
| **Telemetry** | `MetricCard`, `Gauge`, `Progress`, `MiniGazeMap`, `Checklist` | 중립 지표 카드 · 범위 밴드 게이지(null이면 마커 숨김) · `role=progressbar` · 3×3 미니맵 · 실패만 `role=alert` |

### 4.1 DOM 소유권 규칙

- 화면 루트(`#screen-*`)와 `#topbar-right` 내부는 Preact만 바꿉니다. 컨트롤러는 `innerHTML`·노드 이동을 하지 않습니다.
- p5 캔버스는 비어 있는 전용 컨테이너(`#setup-preview`, `#cam-canvas`, `#gt-cam-canvas`, `#spark`, `#report-chart`) 안에만 생성합니다. 인쇄용 차트 이미지도 `#report-chart` 안에만 추가합니다.
- 고빈도 값(마이크 레벨, 보정 진행, 10Hz 지표, 재생 위치)은 별도 저장소로 분리해 좁은 부품만 다시 그립니다. `<video>`는 다시 만들지 않습니다.
- 센서·RAF·p5·녹화는 컨트롤러가 `leave()`에서 동기적으로 정리합니다(Preact 11의 unmount effect 정리는 비동기이므로 장치 자원을 effect에 맡기지 않음).
- 10지점 정밀 보정(`precise-calibration.js`)은 body에 붙는 별도 `<dialog>`로 유지해 표적 좌표계를 바꾸지 않습니다.

## 5. Tailwind v4 (`html-tailwind 4.3`) 구현 규칙 & Pre-Delivery 체크리스트

1. **시맨틱 토큰 우선**: `bg-blue-500`·`bg-[#12715b]` 대신 `bg-primary`, `bg-card`, `text-foreground`, `bg-stage`, `text-live` 사용.
2. **완전한 정적 클래스명**: `` `bg-${color}` `` 형태 금지 — 정적 맵으로 완전한 클래스 문자열 작성.
3. **압축 라벨 오버플로우 규칙**: 컬렉션은 `flex flex-wrap gap-2`, 단일 라벨은 `min-w-0 whitespace-nowrap truncate` + 아이콘 `shrink-0`, hover-only `title` 의존 지양.
4. **불필요한 `@apply` 지양**: HTML/JS 템플릿에 유틸리티를 직접 조합하고 반복 표면만 `@utility`로 정의.
5. **CSS 변경 후 빌드 & 검증**: `npm run dev`는 CSS를 자동 감시합니다. 완료 전 `npm test` + `npm run test:browser`(배포 빌드 기준)로 검증.
6. **이모지 아이콘 금지**: 모든 아이콘은 `Icon`(`js/ui/icons.js`) SVG 사용.
7. **테스트·불변식 준수**:
   - `css/app.css` `@media print` 이전 구간 raw hex 0건 (`tests/tokens.test.js`)
   - `css/tokens.css` ↔ `js/config.js` 값 일치
   - 데스크톱 1280×800 무스크롤, 모바일 375px·320px 가로 오버플로우 0, A4 인쇄 검증 통과
