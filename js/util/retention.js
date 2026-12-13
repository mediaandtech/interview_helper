// 기록 보관 규칙(순수 함수): 오래된 기록부터 정리합니다.
// - 기록이 maxSessions 개를 넘으면 가장 오래된 기록을 통째로 지웁니다.
// - 남은 기록 중 녹화가 있는 기록이 maxRecordings 개를 넘으면 오래된 기록의 녹화만 지웁니다.

/**
 * @param {Array<{ media?: { blob?: unknown } }>} sessions 오래된 순서
 * @param {{ maxSessions: number, maxRecordings: number }} limits
 * @returns {{ keep: any[], drop: any[], strip: any[] }} keep: 남길 기록(순서 유지), drop: 통째로 지울 기록, strip: 녹화만 지울 기록
 */
export function planRetention(sessions, { maxSessions, maxRecordings }) {
  const over = Math.max(0, sessions.length - maxSessions);
  const drop = sessions.slice(0, over);
  const keep = sessions.slice(over);
  const recorded = keep.filter((s) => s.media?.blob);
  const strip = recorded.slice(0, Math.max(0, recorded.length - maxRecordings));
  return { keep, drop, strip };
}
