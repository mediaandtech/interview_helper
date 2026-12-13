// 원고 자막용 음성 인식: p5.speech(p5.SpeechRec)로 브라우저 음성 인식을 계속 듣습니다.
// 주의: Chrome·Edge 의 음성 인식은 음성을 각 회사 서버(Google·Microsoft)로 보내 처리합니다.
import { SCRIPT } from '../config.js';

export function speechSupported() {
  return typeof window !== 'undefined' && !!window.p5?.SpeechRec && 'webkitSpeechRecognition' in window;
}

const ERROR_TEXT = {
  'not-allowed': '마이크 권한이 없어 음성 인식을 쓸 수 없습니다',
  'service-not-allowed': '이 브라우저에서 음성 인식을 쓸 수 없습니다',
  network: '인터넷 연결이 불안정해 음성 인식을 멈췄습니다 · ←/→ 키로 넘기세요',
  'audio-capture': '마이크를 찾을 수 없어 음성 인식을 쓸 수 없습니다',
  'language-not-supported': '한국어 음성 인식을 지원하지 않습니다',
};

/**
 * @param {{
 *   onText: (transcript: string) => void,
 *   onStatus: (status: { state: 'listening'|'off'|'error', text: string }) => void,
 *   getTrack?: () => MediaStreamTrack | undefined,
 * }} handlers getTrack: 준비 화면에서 고른 마이크의 오디오 트랙. 주면 그 마이크 소리로 인식합니다.
 */
export function createSpeechListener({ onText, onStatus, getTrack }) {
  if (!speechSupported()) {
    onStatus({ state: 'error', text: '이 브라우저는 음성 인식을 지원하지 않습니다 (Chrome·Edge 사용)' });
    return { start() {}, stop() {} };
  }
  const rec = new window.p5.SpeechRec(SCRIPT.lang);
  let active = false;
  let fatal = false;
  let restartTimer = 0;
  let netRetries = 0;      // 연결이 잠깐 끊긴 경우 몇 번은 다시 시도합니다
  const MAX_NET_RETRIES = 3;

  rec.onResult = () => {
    // 이번 인식 세션에서 들은 말 전체(확정 + 중간 결과)를 이어 붙여 넘깁니다.
    const results = rec.resultJSON?.results;
    if (!results) return;
    netRetries = 0;
    let text = '';
    for (let i = 0; i < results.length; i++) text += `${results[i][0]?.transcript ?? ''} `;
    onText(text);
  };
  rec.onStart = () => { if (active) onStatus({ state: 'listening', text: '목소리를 따라 넘기는 중' }); };
  rec.onError = (e) => {
    const code = e?.error ?? '';
    if (code === 'no-speech' || code === 'aborted') return; // 잠깐 조용했을 뿐: 다시 시작
    if (code === 'network' && netRetries < MAX_NET_RETRIES) {
      netRetries++;
      onStatus({ state: 'listening', text: '연결이 불안정해 다시 연결하는 중…' });
      return; // onEnd 에서 조금 기다렸다가 다시 시작
    }
    if (ERROR_TEXT[code]) { fatal = true; onStatus({ state: 'error', text: ERROR_TEXT[code] }); }
  };
  // 브라우저는 조용하거나 일정 시간이 지나면 인식을 스스로 끝냅니다. 연습 중이면 다시 켭니다.
  rec.onEnd = () => {
    if (!active || fatal) return;
    clearTimeout(restartTimer);
    const wait = netRetries ? 1000 * 2 ** (netRetries - 1) : 250; // 연결 오류 뒤에는 1·2·4초 기다림
    restartTimer = setTimeout(() => { if (active && !fatal) safeStart(); }, wait);
  };

  const safeStart = () => {
    // 고른 마이크의 트랙을 넘기면 그 마이크로 인식합니다(최신 Chrome·Edge: start(audioTrack)).
    // 이 기능이 없는 브라우저는 넘긴 트랙을 무시하고 기본 마이크로 듣습니다.
    const track = getTrack?.();
    if (track?.kind === 'audio' && track.readyState === 'live' && rec.rec) {
      try {
        rec.rec.continuous = true;
        rec.rec.interimResults = true;
        rec.rec.start(track);
        return;
      } catch { /* 이미 듣는 중이거나 트랙을 받지 못하면 아래 기본 방식으로 */ }
    }
    try { rec.start(true, true); } catch { /* 이미 듣는 중이면 무시 */ }
  };

  return {
    start() {
      if (active) return;
      active = true; fatal = false; netRetries = 0;
      safeStart();
    },
    stop() {
      active = false;
      clearTimeout(restartTimer);
      try { rec.stop(); } catch { /* 이미 멈춤 */ }
      onStatus({ state: 'off', text: '' });
    },
  };
}
