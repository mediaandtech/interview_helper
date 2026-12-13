// 원고 자막: 원고를 줄로 나누고, 음성 인식으로 들은 말을 원고와 비교해 지금 읽는 줄을 찾습니다.
// 인식 결과가 조금 틀려도 따라오도록 띄어쓰기·문장부호를 빼고 '비슷한 부분'을 찾습니다.
import { SCRIPT } from '../config.js';

/**
 * 긴 문장을 화면에 보기 좋은 길이로 나눕니다.
 * 쉼표 같은 쉬는 자리에서 먼저 나누고, 그래도 길면 띄어쓰기 자리에서 비슷한 길이로 나눕니다.
 */
export function wrapLongLine(line, max = SCRIPT.maxLineChars) {
  if (line.length <= max) return [line];
  // 1) 쉬는 자리(쉼표 등) 기준 조각을 max 안에서 이어 붙임
  const clauses = line.split(/(?<=[,，、;；:：])\s+/);
  const merged = [];
  for (const c of clauses) {
    const last = merged.at(-1);
    if (last != null && last.length + 1 + c.length <= max) merged[merged.length - 1] = `${last} ${c}`;
    else merged.push(c);
  }
  // 2) 아직 긴 조각은 단어 단위로 비슷한 길이가 되게 나눔
  const out = [];
  for (const piece of merged) {
    if (piece.length <= max) { out.push(piece); continue; }
    const words = piece.split(/\s+/);
    const parts = Math.ceil(piece.length / max);
    const target = piece.length / parts;
    let buf = '', made = 0;
    for (const w of words) {
      const next = buf ? `${buf} ${w}` : w;
      // 목표 길이를 넘기면 끊되, 마지막 조각은 남은 말을 모두 받습니다.
      if (buf && next.length > target && made < parts - 1) { out.push(buf); made++; buf = w; }
      else buf = next;
    }
    if (buf) out.push(buf);
  }
  // 띄어쓰기 없이 아주 긴 조각은 글자 수로 자릅니다.
  for (let i = 0; i < out.length; i++) {
    if (out[i].length > max * 1.5 && !/\s/.test(out[i])) out.splice(i, 1, ...out[i].match(new RegExp(`.{1,${max}}`, 'gu')));
  }
  // 3) 너무 짧게 남은 끝 조각은 앞 조각에 붙임
  if (out.length > 1 && out.at(-1).length < SCRIPT.minLineChars) {
    const tail = out.pop();
    out[out.length - 1] += ` ${tail}`;
  }
  return out;
}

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
  return lines.flatMap((l) => wrapLongLine(l));
}

const DIGIT_KO = '영일이삼사오육칠팔구';
const SMALL_UNITS = ['', '십', '백', '천'];
const BIG_UNITS = ['', '만', '억', '조', '경'];

/** 정수(숫자 문자열)를 한자어 읽기로: 15 → 십오, 2026 → 이천이십육, 10000 → 만 */
export function readNumberKo(digits) {
  const str = String(digits).replace(/^0+/, '');
  if (!str) return '영';
  if (str.length > 20) return [...str].map((d) => DIGIT_KO[d]).join(''); // 아주 긴 숫자는 한 자리씩
  let out = '';
  const groups = [];
  for (let end = str.length; end > 0; end -= 4) groups.unshift(str.slice(Math.max(0, end - 4), end));
  groups.forEach((group, gi) => {
    const big = groups.length - 1 - gi;
    let part = '';
    [...group.padStart(4, '0')].forEach((d, i) => {
      const n = Number(d);
      if (!n) return;
      const unit = SMALL_UNITS[3 - i];
      part += (n === 1 && unit ? '' : DIGIT_KO[n]) + unit; // 10 → 십 (일십 아님)
    });
    if (!part) return;
    if (big === 1 && part === '일') part = ''; // 10000 → 만 (일만 아님)
    out += part + BIG_UNITS[big];
  });
  return out;
}

/**
 * 비교용: 띄어쓰기·문장부호를 없애고 소문자로.
 * 음성 인식은 숫자를 '15%', '3년'처럼 적고 원고는 '십오 퍼센트', '삼 년'일 수 있어 숫자는 한글 읽기로 맞춥니다.
 */
export function normalizeText(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')          // 1,000 → 1000
    .replace(/%/g, '퍼센트')
    .replace(/(\d+)\.(\d+)/g, (_, a, b) => `${readNumberKo(a)}점${[...b].map((d) => DIGIT_KO[d]).join('')}`)
    .replace(/\d+/g, (d) => readNumberKo(d))
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/** 비교 글자 수에 따라 허용하는 틀린 글자 수. 짧게 들었을 때는 더 엄격하게 봅니다. */
export function allowedErrors(len) {
  return Math.max(0, Math.floor(len * SCRIPT.maxErrorRatio) - 1);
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
  let skip = 0;           // 키로 줄을 옮긴 뒤에는 그 전에 들은 말을 비교에서 뺍니다(들은 말 기준 글자 수)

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
      // 음성 인식이 새로 시작되면 들은 말이 처음부터 다시 쌓이므로 건너뛸 부분도 없어집니다.
      if (heard.length < skip || !heard.startsWith(lastHeard.slice(0, Math.min(skip, 4)))) skip = 0;
      lastHeard = heard;
      const tail = heard.slice(skip).slice(-SCRIPT.matchChars);
      if (tail.length < SCRIPT.minMatchChars) return false;
      const from = Math.max(0, pos - SCRIPT.lookBackChars);
      const to = Math.min(joined.length, pos + SCRIPT.lookAheadChars);
      const { end, dist } = fuzzyFind(tail, joined.slice(from, to));
      if (end < 0 || dist > allowedErrors(tail.length)) return false;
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
      skip = lastHeard.length;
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
