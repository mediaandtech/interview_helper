# 인터뷰 스튜디오 UI/UX · 디자인 시스템 진단 리포트 (`AUDIT.md`)

> **v7 갱신(2026-11-30)**: 문자열 마크업(`js/ui/components.js`, `views.js`)은 Preact 컴포넌트(`js/ui/preact/`)로 전환되어 삭제되었습니다. 아래는 v6 시점 진단 기록이며, 현재 카탈로그는 `MASTER.md` §4를 기준으로 합니다.

> **`ui-ux-pro-max` 스킬 + 실제 코드베이스 정적 감사 + Playwright 렌더링 스크린샷 기반 분석**
> 목적: ① 디자인 통일성 확보, ② 컴포넌트 재사용성 강화, ③ 불필요한 디자인·레거시 제거, ④ 개선이 필요한 UI/UX의 우선순위화

---

## 1. 디자인 통일성 진단 (Token & Scale Fragmentation)

`css/tokens.css`(76개 변수)와 `css/app.css`(202개 클래스 셀렉터)를 전수 스캔한 결과입니다.

| 항목 | 현재 실측 현황 | 문제점 | 표준화 기준 (`MASTER.md`) |
|---|---|---|---|
| **Border Radius** | **14종 임의 값 혼재** (`2, 3, 6, 10, 12, 14, 16, 18, 20, 22, 24, 26px`, `50%`, `999px`) | `tokens.css`의 `--radius`를 단 1회, `--radius-sm`을 0회만 사용. 비슷한 카드가 `18/20/22/24/26px`로 미세하게 다름 | **6단계 표준**: `xs(8)` · `control(12)` · `surface(16)` · `card(20)` · `stage(26)` · `pill(999)` |
| **Font Size** | **12종 임의 값 혼재** (`10, 11, 12, 13, 14, 15, 16, 17, 18, 22, 26px`) | `--fs-caption`~`--fs-clock` 7개 토큰이 `app.css`에서 **0회 사용**. `10px`(3곳)·`11px`(14곳) 초소형 텍스트가 많음 | `text-caption`(13) ~ `text-clock`(28) 스케일 통합, 본문 보조 최소 **12px** 보장 |
| **Spacing / Gap** | **12종 혼재** (`2, 3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 18px`) | `--space-1..8` 0회 사용. 4px 리듬을 깨는 홀수/중간값(`3, 5, 7, 10, 14, 18px`)이 절반 이상 | **4px 배수 리듬** (`4 / 8 / 12 / 16 / 20 / 24 / 32`) 통일 |
| **Icon Size** | **5종 혼재** (`14, 15, 16, 18, 20px`) | 같은 `close` 아이콘이 모달은 `16px`, 관찰 독은 `15px`로 불일치 | **`ICON_SIZES` 3단계** (`sm: 14`, `md: 16`, `lg: 20`) 적용 완료 |
| **Z-Index** | **8개 임의 정수** (`0, 2, 3, 35, 40, 60, 90, 120`) | 스택 순서 문서화 부재 | `--z-overlay(10)` ~ `--z-skip(120)` 6계층 토큰 정의 완료 |

---

## 2. 재사용성 진단 & 컴포넌트화 현황

### 이번 디자인 시스템 구축에서 완료한 재사용 프리미티브 추출 (`js/ui/components.js`)
- **`miniGazeMap()`**: `setupView`(3단계 검증)와 `practiceView`(실시간 관찰)에 복사·붙여넣기되어 있던 3×3 개인화 시선 미니맵 마크업을 단일 함수로 통합.
- **`iconButton()`**: `modal()`, `practiceView`(`#close-metrics`) 등의 아이콘 전용 버튼을 통합해 `aria-label`·`title` 누락을 구조적으로 방지.
- **`deviceChip()`**: `setupView`의 카메라·마이크 상태 칩 컴포넌트화.
- **`kpiPill()`**: `reportView` 상단 5개 핵심 지표 알약 컴포넌트화.
- **`infoRow()`**: `reportView` 측정 기준 패널의 6개 반복 행 컴포넌트화.
- **`ICON_SIZES` 토큰 지원**: `icon(name, 'sm' | 'md' | 'lg')` 표준 크기 지원.

### 추가 재사용화 후보 (추후 리팩토링 대상)
1. **`setup.js` / `report.js` 상단 툴바 액션 조립**: `#open-privacy`, `#report-menu`(드롭다운 액션 메뉴) 등을 `components.js`의 `actionMenu()`로 추출.
2. **`reportView`의 `.moment-chip` / `.zone-breakdown`**: 리포트 전용이지만 인쇄·화면 공용 데이터 리스트 프리미티브(`momentList()`, `zoneBreakdown()`)로 분리하면 `views.js` 템플릿 복잡도를 절반 이하로 축소 가능.
3. **`setupView`의 `.wizard-stepper`**: 독립 컴포넌트 `stepper({ steps, current })`로 분리.

---

## 3. 불필요한 디자인 · 레거시 제거 백로그 (Cleanup Backlog)

| 우선순위 | 대상 | 유형 | 근거 및 제거 시 효과 |
|---|---|---|---|
| **정리 완료 ✅** | `vendor/basecoat/basecoat.cdn.min.css` (**236KB**) | 데드 에셋 | 미사용 구 v5 Basecoat 번들 디렉터리 삭제 완료. |
| **정리 완료 ✅** | `css/tokens.css` 중복 별칭 (`--success`, `--success-bg`) | 중복 토큰 | `--ok` / `--ok-bg`와 100% 중복이던 미사용 토큰 삭제 완료. |
| **정리 완료 ✅** | `css/app.css` 내 Tailwind 충돌·중복 유틸리티 (`.inline`, `.sr-only`, `.stack`, `.compact-stack`, `.row2`, `.panel-divider`) | 충돌/중복 CSS | 특히 `.inline`은 Tailwind 기본 유틸리티(`display: inline`)와 충돌 위험이 있어 제거하고 Tailwind 유틸리티(`flex`, `grid`, `h-px bg-border`, 기본 `sr-only`)로 전환 완료. |
| **정리 완료 ✅** | `report` `비교 · 기준` 탭의 `구간 전체 표 보기 (<details>)` | 중복 UI | `주목 구간` 탭의 `.moment-chip` 목록과 중복되던 표를 제거해 탭 역할 분리 완료. |
| **UX 다이어트** | `practice` 데모 모드 중복 안내 | 시각 노이즈 | 우상단 `DEMO 정상 발표` 배지 + 캔버스 하단 `데모 모드 · 가상 얼굴입니다` + 상단 우측 상태 문구 3곳이 동시에 상태 설명. 하나로 간결화 가능. |
| **정리 완료 ✅** | `tests/components.test.js` 및 `README.md`의 Basecoat 레거시 명칭 | 레거시 명칭 | 테스트명 및 `README.md` 디자인 섹션을 v6 + Tailwind CSS v4 기준으로 갱신 완료. |

---

## 4. 개선 필요한 UI/UX 분석 (우선순위 로드맵)

`ui-ux-pro-max` 규칙(`html-tailwind 4.3`, `ux-guidelines`, `charts`, `icons`)과 실제 화면 스크린샷(`1280×800`, `375×812`) 검증 결과입니다.

### P0 — 접근성 · 대비 · 키보드 (전체 해결 완료 ✅)
1. **[해결 완료 ✅] `--warn` 텍스트 대비 미달**: `#9a6700` on `#f8f4de` = **4.40:1** → `#855800` (**5.67:1** WCAG AA 충족) 보정 + 단위 테스트 추가.
2. **[해결 완료 ✅] Focus Not Obscured (`WCAG 2.2 AA`)**: `css/tailwind.css` `@layer base`에 `html { scroll-padding-top: calc(var(--toolbar-h) + var(--space-3)); }` 적용.
3. **[해결 완료 ✅] 비텍스트 UI 경계 대비 (`WCAG 1.4.11`, 기준 3:1)**:
   - `--input`: `#bccac1` (1.70:1) → `#7d9085` (**3.39:1** on card / **3.05:1** on bg ✅) + 단위 테스트 추가.
   - `--stage-line`: `#2c3f37` (1.64:1) → `#577368` (**3.56:1** on stage / **3.14:1** on stage-raise ✅) + 단위 테스트 추가.
4. **[해결 완료 ✅] 모바일 터치 타깃 ≥ 44px (`ui-ux-pro-max` High)**:
   - `@media (max-width: 640px)`에서 `.icon-btn`, `.btn`, `.btn[data-size='sm']`, `.studio-rail .nav-item`, `.tabs [role='tab']`에 `min-height: var(--touch-min)`(44px) 적용, `.stepper-item` `min-height: 40px` 확보.
5. **[해결 완료 ✅] 입력창 포커스 Forced Colors 대응**:
   - `.input:focus`, `.select:focus`, `.textarea:focus`의 `outline: none`을 `outline: 2px solid transparent; outline-offset: 1px;`로 교체해 Windows 고대비 모드 포커스 보존.

### P1 — 모바일 레이아웃 · 정보 가독성 · UX 다이어트 (핵심 해결 완료 ✅)
1. **[해결 완료 ✅] 모바일 `setup` 상단 과다 빈 여백**: `@media (max-width: 1023px)`에서 `#main-content { min-height: 0; }` 및 `.wizard-viewport { align-content: start; padding-top: 6px; }` 적용.
2. **[해결 완료 ✅] 모바일 `setup` 스태퍼·툴바 밀도 개선**: `.workspace-toolbar` 여백 축소 및 `.wizard-stepper` 전폭 균등 배치(`width: 100%; justify-content: space-between;`).
3. **[해결 완료 ✅] 모바일 `report` 5번째 KPI 고아 카드**: `.report-kpi-row > .kpi-pill:last-child:nth-child(odd) { grid-column: 1 / -1; }` 적용.
4. **[해결 완료 ✅] `10px` 초소형 텍스트 상향 & 모바일 `.kpi-pill small` 줄바꿈**: `.kpi-pill small`, `.calib-lens-arrow`, `.mini-lens-bar`를 `11px`로 상향하고 모바일에서 자연 줄바꿈 허용.
5. **[해결 완료 ✅] `report` 중복 구간 표 제거**: `비교 · 기준` 탭의 중복 `구간 전체 표 보기` 제거.

### P2 — 실시간 텔레메트리 · 시각 완성도 · 시스템 완결성 (완료 ✅)
1. **[해결 완료 ✅] 타임라인 시선 띠 색/패턴 구분 강화**: `--chart-3(#237c63)` vs `--chart-4(#c9baa4)` 대비를 1.34:1 → **2.67:1**로 높이고, 화면·인쇄·범례 모두에 사선 해치 패턴을 추가해 색각 이상자도 즉시 구분 가능.
2. **[해결 완료 ✅] Setup 오류 `role="alert"` + 로딩 `aria-busy` + 2단계 빈 스테이지 가이드 + 1단계 `세부 기준`**: 장치 확인 실패 시 `role="alert"`와 고대비 크림 문구 적용, 로딩 중 `aria-busy="true"`, 카메라 전 2단계 절차 가이드 카드 추가, 1단계에서도 세부 기준 모달 접근 가능.
3. **[해결 완료 ✅] Report 접근성·위계·단축키**: `더보기` 메뉴 `role="menuitem"` + `Esc`/화살표 키보드 제어, KPI `측정 없음` 약화(`data-empty="true"`), `#sample-description` 줄바꿈 해제, 타임라인 `←`/`→`(±1초, Shift ±5초)·`Space`(재생/일시정지) 단축키 추가, `report.js` 미사용 import 5건 정리.
4. **[해결 완료 ✅] 정밀 보정 `<progress>` 커스텀 알약 바 & 모바일 상단 3중 헤더 압축**: `.dock-progress` 커스텀 알약 스타일 적용, 모바일 중복 `.workspace-breadcrumb` 제거.
5. **[해결 완료 ✅] `app.css` 표준 토큰 일괄 정규화**: 38개 하드코딩 `border-radius`와 5개 `z-index`를 `tokens.css` 표준 토큰(`--radius-xs..xl`, `--z-toolbar..skip`)으로 일괄 전환.
