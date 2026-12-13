// 원고 자막: 원고를 줄로 나누고, 음성 인식으로 들은 말을 원고와 비교해 지금 읽는 줄을 찾습니다.
// 인식 결과가 조금 틀려도 따라오도록 띄어쓰기·문장부호를 빼고 '비슷한 부분'을 찾습니다.
import { SCRIPT } from '../config.js';

/** 원고 텍스트 → 화면에 한 번에 보여 줄 줄 목록 */
export function splitScript(text) {
  const src = String(text ?? '').replace(/^﻿/, '').replace(/\r\n?/g, '\n').slice(0, SCRIPT.maxChars);
  const lines = [];
  for (const raw of src.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    // 문장 끝(. ? ! … 。)에서 한 번 더 나눕니다. 짧은 조각은 앞 문장에 붙입니다.
    const parts = line.split(/(?<=[.?!…。？！])\s+/);
    let buf = '';
    for (const part of parts) {
      buf = buf ? `${buf} ${part}` : part;
      if (buf.length >= SCRIPT.minLineChars) { lines.push(buf); buf = ''; }
    }
    if (buf) {
      if (lines.length && buf.length < SCRIPT.minLineChars && parts.length > 1) lines[lines.length - 1] += ` ${buf}`;
      else lines.push(buf);
    }
  }
  return lines;
}

/** 비교용: 띄어쓰기·문장부호를 없애고 소문자로 */
export function normalizeText(s) {
  return String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

/**
 * needle 이 hay 안 어디쯤에 '비슷하게' 들어 있는지 찾습니다(편집 거리 기반 부분 일치).
 * @returns {{ end: number, dist: number }} end: hay 에서 일치가 끝나는 위치(그 글자 다음 칸), dist: 틀린 글자 수
 */
export function fuzzyFind(needle, hay) {
  const m = needle.length, n = hay.length;
  if (!m || !n) return { end: -1, dist: Infinity };
  let prev = new Array(n + 1).fill(0); // 어디서 시작해도 되므로 첫 줄은 0
  let cur = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = needle[i - 1] === hay[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j - 1] + cost, prev[j] + 1, cur[j - 1] + 1);
    }
    [prev, cur] = [cur, prev];
  }
  let best = { end: -1, dist: Infinity };
  // 같은 거리면 앞쪽(가까운 쪽)을 고릅니다.
  for (let j = 1; j <= n; j++) if (prev[j] < best.dist) best = { end: j, dist: prev[j] };
  return best;
}

/**
 * 들은 말을 따라 원고 위치를 옮기는 추적기.
 * 위치는 앞으로만 가고, 한 번에 SCRIPT.lookAheadChars 보다 멀리 건너뛰지 않습니다.
 */
export function createScriptFollower(lines) {
  const norm = lines.map(normalizeText);
  const starts = [];
  let total = 0;
  for (const l of norm) { starts.push(total); total += l.length; }
  const joined = norm.join('');
  let pos = 0;            // 원고에서 지금까지 읽은 위치(정규화 글자 기준)
  let lastHeard = '';

  const lineAt = (p) => {
    for (let i = norm.length - 1; i >= 0; i--) {
      // 줄 끝에 거의 다 왔으면 다음 줄을 보여 줍니다.
      if (p >= starts[i] + Math.max(0, norm[i].length - SCRIPT.lineEndSlack)) return Math.min(i + 1, norm.length);
      if (p >= starts[i]) return i;
    }
    return 0;
  };

  return {
    get index() { return Math.min(lineAt(pos), lines.length); },
    get done() { return lineAt(pos) >= lines.length; },
    /** 음성 인식이 돌려준 지금까지의 말(중간 결과 포함). 줄이 바뀌면 true */
    hear(transcript) {
      const heard = normalizeText(transcript);
      if (heard === lastHeard) return false;
      lastHeard = heard;
      const tail = heard.slice(-SCRIPT.matchChars);
      if (tail.length < SCRIPT.minMatchChars) return false;
      const from = Math.max(0, pos - SCRIPT.lookBackChars);
      const to = Math.min(joined.length, pos + SCRIPT.lookAheadChars);
      const { end, dist } = fuzzyFind(tail, joined.slice(from, to));
      if (end < 0 || dist > Math.floor(tail.length * SCRIPT.maxErrorRatio)) return false;
      const next = from + end;
      if (next <= pos) return false;
      const before = this.index;
      pos = next;
      return this.index !== before;
    },
    /** 키보드로 다음/이전 줄 */
    step(delta) {
      const target = Math.max(0, Math.min(lines.length, this.index + delta));
      pos = target >= lines.length ? joined.length : starts[target];
      lastHeard = '';
      return target;
    },
  };
}

/** txt 파일 내용 → 문자열. UTF-8 이 아니면 윈도우 한글(CP949/EUC-KR)로 읽습니다. */
export function decodeTextFile(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('euc-kr').decode(buffer);
  }
}
