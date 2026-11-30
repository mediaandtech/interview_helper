# 시선 인식 점검 화면 (`gazetest`) — MASTER 보충 규칙

- **표면**: 밝은 면 2단 워크스페이스(`.gaze-workspace`, `1.25fr : 0.9fr`) — 왼쪽 다크 카메라 스테이지(`.cam`), 오른쪽 밝은 점검 패널(`.gaze-panel`).
- **예외 규칙**: 장치 동작 점검 화면이므로 단계별 결과 표에만 ✓/✗ 및 `STATUS_COLORS`를 허용합니다. 실시간 측정 막대와 원시 수치 패널(`.gaze-values`, `bg-stage text-live font-mono`)은 읽기 쉬운 고대비를 유지합니다.
- **구성 요소**:
  - 현재 단계 안내 카드(`.gt-now`, `bg-accent text-accent-foreground`)
  - 시작/중단 동작 버튼(`.gt-start-actions`)
  - 단계별 결과 요약 표(`.gt-result-box`)
  - 실시간 고개/눈 원시 수치 콘솔(`.gaze-values`)
- **반응형**: 1023px 이하에서 1열 스택 전환, 모바일 375px·320px 가로 오버플로우 0.
