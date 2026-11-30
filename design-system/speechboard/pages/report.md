# 분석 리포트 화면 (`report`) — MASTER 보충 규칙

- **표면**: 밝은 웜 크림·화이트 면(`bg-background` / `bg-card`), 녹화 영상 프레임(`.rd-video-frame`)만 어두운 비디오 바탕(`bg-video`).
- **상단 요약 스트립(`.report-strip`)**: 연습 제목 + 메타(날짜·시간·비평가 안내) | 오른쪽 5개 KPI 알약(`.kpi-pill`, `tabular-nums`, 중립 색).
- **2단 워크스페이스(`.report-workspace`, `1.35fr : 0.95fr`)**:
  - **왼쪽 스테이지 열(`.report-stage-col`)**: 녹화 영상 재생기(`.rd-video-frame`, 녹화 없으면 빈 상태) + 시간 흐름 타임라인 패널(`.rd-timeline-panel`: 범례, p5 4줄 그래프, 스크럽 슬라이더, 현재 시점 설명).
  - **오른쪽 3탭 인스펙터(`.report-inspector`)**:
    1. `주목 구간`: 영역별 시선 분포(`.zone-breakdown`) + 클릭 시 해당 시점으로 이동하는 모멘트 칩(`.moment-chip`) + 상세 표(`.intervals`).
    2. `메모`: 중첩 탭(`현재 위치` 시점 마커 목록 / `전체 메모` 자유 기록).
    3. `비교 · 기준`: 동일 제목 이전 기록 비교(`.comparison`) + 측정 기준 정보(`.rd-calibration-panel`).
- **상단 툴바 오른쪽(`#topbar-right`)**: `같은 조건으로 다시 하기` + 드롭다운 액션 메뉴(`#report-menu`: 다운로드·인쇄/PDF·설정 변경·녹화/기록 삭제).
- **인쇄 / A4 PDF (`@media print`)**: 흰 종이(`#ffffff`), 포레스트 잉크(`#153831`), 라이트 차트 이미지(`.print-chart`), 숨겨진 탭의 전체 메모(`.print-note`)·시점 마커·주목 구간을 중복 없이 출력. `npm run test:browser:print`로 검증.
