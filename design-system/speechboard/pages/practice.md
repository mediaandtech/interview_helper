# 실시간 모니터링 화면 (`practice`) — MASTER 보충 규칙

- **표면**: **어두운 딥 포레스트 무대**(`.practice` 컨텍스트가 `--background: var(--stage)`, `--card: var(--stage-raise)`, `--primary: var(--live)` 등으로 재바인딩).
- **몰입 레이아웃**: `body[data-screen='practice']`에서 좌측 아이콘 레일과 상단 툴바를 숨기고 100dvh 전체를 통화 무대로 사용합니다.
- **상단 라이브 바(`.live-bar`)**: 연습 제목(한 줄 말줄임), 녹화 상태 배지(녹화 시에만 `destructive`), 상태 문구.
- **본문(`.live-body`)**:
  - **측정값 표시(기본)**: 웹캠 무대(`minmax(0, 1fr)`) | 우측 실시간 관찰 독(`308px`, `.metric-dock`: 말하기 속도·음량·음높이 지표 카드 + 시선 구성 배지 + 개인화 3×3 미니맵).
  - **집중 모드(`.focus-mode`)**: 웹캠만 전체 폭, 우측 독·시선 알약·각도 숨김, 좌상단 안내 알약(`.focus-note`)만 표시.
- **웹캠 위 오버레이**: 좌상단 시선 알약(`.gaze-pill`, `--live` 점 + 누적 비율), 좌하단 고개 각도(`.angles`, 고정폭), 우상단 데모 배지(`.demo-badge`, `--live` / `--live-ink`), 중앙 카운트다운(`.countdown`).
- **하단 플로팅 알약 통화 독(`.session-control`)**: 왼쪽 타이머(`tabular-nums`, 목표 시간 초과 시 `+MM:SS` 중립 표기), 하단 3px 진행 막대(`#pb-time`), 오른쪽 동작(`측정값 보기/숨기기`, 데모 전환, `모니터링 끝내기 (Esc)` `destructive`).
- **데스크톱 1280×800 무스크롤 보장**: `browser-review-smoke.cjs`에서 검증합니다.
