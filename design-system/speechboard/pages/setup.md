# 연습 준비 화면 (`setup`) — MASTER 보충 규칙

- **표면**: 펄 화이트 면(`bg-background` / `bg-card`) 위에 민트·시안·라일락의 넓고 옅은 배경(`.setup-ambient`, `--wash-field`). 2단계 카메라 스테이지 내부만 어두운 무대(`bg-video`, `.calib-overlay`).
- **배경 모션**: 1단계에서만 36초 주기로 느리게 이동하고(`data-ambient="on"`), 장치 확인 중에는 사라지며 3단계·측정 중에는 정지합니다. `pointer-events: none`, 모션 감소 시 정지.
- **구현**: `js/ui/setup.js`(장치·보정·세대 처리) + `js/ui/preact/screens/Setup.jsx`(표시). 질문·키워드 메모는 비제어 입력이라 한글 IME 조합이 재렌더링에 흔들리지 않습니다(`browser-setup-smoke.cjs`에서 검증).
- **3단계 위저드 흐름**:
  1. **연습 설정 (`data-panel="1"`)**: 단일 집중 카드(`.wizard-card`, 최대 560px) — 헤더 `세부 기준` 버튼, 면접 질문(선택 · 동일 질문 비교 키 안내 포함), 목표 답변 시간 빠른 칩(`1분/2분/3분/5분`) + 분 입력, 녹화·집중 모드 스위치, 하단 `다음: 장치 확인`(화살표 아이콘). (혼란을 주던 `연습 유형`·`초` 단위 입력 제거)
  2. **장치 확인 (`data-panel="2"`)**: Google Meet 스타일 단일 카메라 스테이지(`.wizard-stage`, 최대 840px) — 반전 웹캠 미리보기 + 하단 반투명 체크리스트 오버레이(`.calib-overlay`) + 알약형 장치 상태 바(`.device-bar`, 카메라/마이크 칩 + 확인/다음 동작).
  3. **시선 개인화 · 시작 (`data-panel="3"`)**: 최대 640px 카드 — `세부 기준` 모달 버튼(`#open-settings`), 10지점 시선 개인화 보정(`.personalize-box`), 실시간 3×3 검증 미니맵(`#setup-gaze-verify`), 로컬 프로필 저장 체크박스, 단일 시작 CTA(`#start`).
- **상단 툴바 오른쪽(`#topbar-right`)**: 테스트 모드 토글(`#test-mode-toggle`, 단일 통합), 로컬 처리 안내(`#open-privacy`). 테스트 모드를 켜면 1·2단계에서 `바로 모니터링 체험`과 가상 장치 확인·10지점 개인화·시선 점검을 모두 사용할 수 있습니다.
- **데스크톱 1280×800 무스크롤 보장**: `browser-review-smoke.cjs`가 1·2단계에서 페이지 세로 스크롤 없음(`scrollHeight <= innerHeight + 2`)을 검증합니다.
- **모바일 375px / 320px**: 가로 오버플로우 0(`scrollWidth <= innerWidth`), 좌측 레일이 상단 스티키 바 형태로 전환됩니다.
