// 모든 임계값과 프리셋을 이 파일 한 곳에서 관리합니다.
// 팀원은 코드를 몰라도 여기 숫자만 바꿔서 조정할 수 있습니다.

/** 발표 유형별 참고 범위 (평가 기준이 아님)
 * 속도(음절/분, 쉼 포함):
 * - 박경희(2010, 한국소통학회): 같은 뉴스를 300·360·420으로 들려준 실험(312명). 300에서 이해도가 가장 높고 420이 가장 나쁨.
 * - 전은빈 외(2024, Commun Sci Disord 29(2)): 약 263·329·395 중 보통(329)의 호감도가 가장 높음.
 * - 김국환 외(2021, 언어치료연구 30(3)): TV 뉴스 아나운서 평균 약 355.
 * 음량(준비 때 읽은 내 목소리 대비 dB):
 * - Pearsons 외(1977, EPA-600/1-77-025): 1m에서 대면 대화 약 55dB, 강의하는 교사 67–78dB.
 *   여럿에게 말하는 수업 발표는 평소보다 크게, 마이크가 가까운 화상 면접은 평소 목소리 근처를 참고 범위로 둡니다.
 */
export const PRESETS = {
  class:     { label: '수업 발표',   rateMin: 290, rateMax: 340, volMin: 0,  volMax: 10 },
  interview: { label: '화상 면접',   rateMin: 300, rateMax: 350, volMin: -4, volMax: 6 },
  pitch:     { label: '피칭·공모전', rateMin: 310, rateMax: 360, volMin: -2, volMax: 8 },
};

/** 준비 확인 때 잰 내 읽기 속도로 속도 참고 범위를 맞출 때: 유형 범위 안에서 내 속도를 가운데에 두고 ±rateHalfWidth */
export const PERSONAL = {
  rateHalfWidth: 15,
  minReadSec: 2,          // 이보다 짧게 읽으면 읽기 속도를 재지 않음
  rateScale: [0.5, 3],    // 음절 추정값 보정 배율의 허용 범위(벗어나면 보정하지 않음)
};

/** 시선 판정 */
export const GAZE = {
  yawDeg: 15,          // 정면 기준 대비 좌우 고개 허용 각도
  headCompMax: 2,      // 고개가 허용 각도의 이 배수 안이면 눈이 반대로 돌아 정면을 볼 때 정면으로 인정(고개+눈 합산)
  pitchDeg: 12,        // 정면 기준 대비 위아래 고개 허용 각도
  eyeThreshold: 0.5,   // 눈 방향 blendshape(기준 대비) 임계값
  eyeThresholdUp: 0.12, // 위 보기 값은 작게 나와(확실히 올려도 +0.15, 정면 흔들림 ±0.07) 따로 낮춤. 정밀 보정이 있으면 개인 경계가 우선
  flipYaw: true,       // MediaPipe 변환 행렬 부호가 반대: 고개를 왼쪽으로 돌리면 '오른쪽'으로 나왔음(실제 카메라·공개 영상으로 확인, 2026-12-14)
  flipPitch: true,     // 위아래도 같음: 고개를 숙이면 '위'로 나왔음(공개 영상의 코 위치와 대조해 확인, 2026-12-14)
  flipIrisX: false,    // 홍채 좌우가 반대로 나오면 true

  // ── 측정 유효성 ──
  minEyeWidthPx: 12,   // 눈 너비가 이보다 작으면 세밀한 눈 추정을 보류
  staleMs: 500,        // 새 영상 프레임이 이만큼 없으면 '영상 정지'로 보고 판정하지 않음
  eyeClosedAbs: 0.12,  // 눈 열림(세로/가로) 이보다 좁고 감김 신호가 있으면 감김 (개인 기준이 없을 때)
  eyeClosedRatio: 0.5, // 보정 때 눈 열림의 이 비율보다 좁으면 '좁음' (개인 기준이 있을 때)
  blinkScore: 0.5,     // 눈 감김 blendshape 기준
  eyeMinWidthRatio: 0.6, // 한쪽 눈 너비가 다른 눈의 이 비율보다 작으면 가림·옆모습으로 보고 제외
  irisJitter: 0.12,    // 최근 프레임 사이 홍채 이동량의 중앙값이 이보다 크면 불안정(눈 너비 단위). 한 번 크게 옮겨 가는 시선 이동은 해당 없음
  irisMaxOffset: 0.6,  // 홍채가 눈 중심에서 이보다 멀면(눈 밖) 검출 오류로 봄

  // ── 홍채 방식(실험) ──
  eyeMethod: 'blendshape',             // 기본 계산 방식. 'iris'는 비교 확인 후에만 선택
  irisSpanDefault: { x: 0.12, y: 0.08 }, // 정밀 보정이 없을 때 정면→경계 거리(눈 너비 단위)
  outOfRangeScale: 3,                  // 경계 거리의 이 배수를 넘으면 보정 범위 밖으로 표시

  // ── 시간 안정화 ──
  smoothTauSec: 0.08,  // 각도 평활화 시간상수
  switchHoldSec: 0.15, // 방향이 이만큼 이어져야 표시 방향을 바꿈. 0.3s+0.15s 일 때 시선 변화를 평균 0.43s 늦게 따라가 줄임(영상 측정: 0.21s, 깜빡임 +15%)
  gapResetSec: 0.5,    // 측정 공백이 이보다 길면 필터 초기화

  // ── 재보정 안내 ──
  recalibSizeRatio: 0.25, // 얼굴 크기(눈 사이 거리)가 보정 때보다 이 비율 이상 달라지면
  recalibSec: 3,          // 이 시간 이상 이어질 때 재보정 안내

  // ── 2D 화면 매핑 · 고개 보상 ──
  headFovXDeg: 40,        // 일반 노트북 화면 가로 시야각 근사(도) — 고개 회전에 따른 시선 이동 보상
  headFovYDeg: 28,        // 일반 노트북 화면 세로 시야각 근사(도)
};

/** 정밀 보정(선택) */
export const PRECISE = {
  settleSec: 0.7,      // 점이 옮겨진 뒤 시선이 자리 잡는 시간(표본 제외)
  minSamples: 15,      // 방향마다 필요한 유효·안정 표본 수
  maxSec: 8,           // 이 시간 안에 모이지 않으면 그 방향은 실패
  windowSize: 8,       // 안정성 판정 창(표본 수)
  maxHeadStdDeg: 2,    // 창 안 고개 각도 표준편차가 이보다 크면 '움직임'
  maxIrisStd: 0.04,    // 창 안 홍채 위치 표준편차가 이보다 크면 '움직임'
  minSeparation: 2,    // 방향 간 거리/표준편차가 이보다 작으면 구분 어려움
  valSettleSec: 0.5,   // 검증 지점 안정 대기 시간
  valMinSamples: 10,   // 검증 지점당 표본 수
  valMaxSec: 5,        // 검증 지점 제한 시간
};

/** 목소리 크기 (보정 때 잰 기준 음량 대비 dB) */
/** 리포트에서 참고 범위 밖을 '조금'과 '많이'로 나누는 거리. 범위 끝에서 이만큼까지는 '조금'.
 *  속도 30음절/분 ≈ 기준 300의 10%, 음량 3 dB ≈ 사람이 크기 차이를 겨우 알아채는 정도. */
export const REVIEW = { reviewVersion: 3, slightRate: 30, slightDb: 3 };

export const AUDIO = {
  okRangeDb: [-6, 8],   // 유형별 음량 범위(volMin·volMax)가 없는 예전 기록에만 씀
  silenceBelowBaseDb: 18, // 기준보다 이만큼 작으면 '말 안 함'
  fftSize: 2048,
  calibAboveNoiseDb: 10, // 보정 때 주변 소음보다 이만큼 커야 목소리로 인정
  calibMinFrames: 30,
};

/** 음성 높낮이 */
export const PITCH = {
  minHz: 75,
  maxHz: 400,
  windowSec: 10,
};

/** 말하기 속도 */
export const RATE = {
  windowSec: 10,
  minSpeakingSecForRate: 3,   // 최근 구간에 이만큼 말해야 속도 표시
};

/** 소리 크기 봉우리로 음절을 추정할 때 */
export const SYLLABLE = {
  minGapMs: 120,
  riseDb: 3,
};

/** 원고 자막(연습 중 읽을 원고 · 목소리로 넘기기) */
/**
 * 이 브라우저(IndexedDB)에 남기는 연습 기록 수. 측정값·메모는 가벼워 넉넉히 남기고,
 * 용량이 큰 녹화는 최근 기록에만 남깁니다(오래된 기록은 녹화만 지우고 측정값·메모는 유지).
 */
export const STORAGE = { maxSessions: 200, maxRecordings: 20 };

export const SCRIPT = {
  maxChars: 20000,      // 원고 최대 길이
  maxFileBytes: 1024 * 1024, // 불러올 txt 파일 최대 크기
  minLineChars: 8,      // 이보다 짧은 문장 조각은 앞 문장에 붙임
  maxLineChars: 36,     // 한 줄이 이보다 길면 쉼표·띄어쓰기 자리에서 나눔(눈이 좌우로 크게 움직이지 않도록)
  lang: 'ko-KR',        // 음성 인식 언어
  matchChars: 12,       // 최근에 들은 말 중 비교에 쓰는 글자 수
  minMatchChars: 6,     // 이만큼은 들어야 위치를 옮김(짧고 흔한 말에 앞질러 넘어가지 않도록)
  maxErrorRatio: 0.35,  // 비교 글자 중 이 비율까지 틀려도 같은 부분으로 봄
  lookBackChars: 6,     // 현재 위치보다 조금 앞부터 찾음(같은 말 반복 대비)
  lookAheadChars: 90,   // 한 번에 이보다 멀리 건너뛰지 않음
  lineEndSlack: 3,      // 줄 끝에서 이 글자 수 안으로 오면 다음 줄 표시(마지막 낱말을 읽는 중이면 넘김)
};

/** 보정 단계 */
export const CALIB = {
  faceSec: 5,
  gapSec: 1,   // 정면 확인이 끝나고 목소리 확인을 시작하기 전 쉬는 시간
  readSec: 6,
  sentence: '안녕하세요, 오늘 면접에 지원한 지원자입니다. 잘 부탁드립니다.', // 글자 수(음절)를 알아 실제 읽기 속도를 잽니다
};

/** 화면 */
export const UI = {
  sampleHz: 10,
  countdownSec: 3,
  rateGaugePad: 90,   // 속도 게이지: 목표 범위 양옆으로 이만큼(음절/분) 더 보여 줌
  volumeGaugeDb: 15,  // 크기 게이지: 기준 대비 ±15 dB
};

/** 디자인 토큰 — css/tokens.css 의 :root 값과 같아야 합니다(p5 그림용). tests/tokens.test.js 가 확인 */
export const THEME = {
  bg: '#f6f8f9',
  card: '#ffffff',
  muted: '#eef2f4',      // 면(배지·트랙)
  border: '#dde4e8',
  text: '#142129',
  mutedText: '#52606a',  // 보조 글자
  video: '#0e1114',
  accent: '#0a6b70',     // 밝은 면 위의 강조색 (= --chart-1)
  live: '#5eead4',       // 어두운 무대(카메라 화면) 위의 강조색 (= --live)
  stageMuted: '#a2adb7', // 무대 위 보조 글자 (= --stage-muted)
  tooltipBg: '#142129',
  tooltipSub: '#d4efed',
};

/** 상태색 — 시선 인식 테스트(장치 점검) 화면에서만 사용. 측정값 화면은 중립 */
export const STATUS_COLORS = {
  ok: '#4ade80',
  warn: '#fbbf24',
  bad: '#ff6467',
  idle: '#a1a1a1',
};

/** 그래프 색 (= tokens.css --chart-*) */
export const SERIES_COLORS = {
  rate: '#0a6b70',
  volume: '#3f9ea3',
  pitch: '#0a6b70',
  gazeIn: '#1f7f84',
  gazeOut: '#c9c2d9',
  gazeNone: '#e7ecef',
  yaw: '#1f7f84',
  pitchAngle: '#3a7f8a',
};
