import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitScript, normalizeText, readNumberKo, fuzzyFind, createScriptFollower, decodeTextFile } from '../js/analysis/script-follow.js';

const SCRIPT_TEXT = `안녕하세요, 지원자 홍길동입니다.
저는 3년 동안 고객 데이터를 분석하며 서비스 개선 업무를 해 왔습니다.

이 회사에 지원한 이유는 두 가지입니다. 첫째, 데이터로 사람을 돕는 일을 하고 싶기 때문입니다.`;

test('splitScript: 빈 줄을 버리고 문장 끝에서 나누며 짧은 조각은 붙인다', () => {
  const lines = splitScript(SCRIPT_TEXT);
  assert.deepEqual(lines, [
    '안녕하세요, 지원자 홍길동입니다.',
    '저는 3년 동안 고객 데이터를',          // 긴 문장은 약 36자 안쪽으로 나눔
    '분석하며 서비스 개선 업무를 해 왔습니다.',
    '이 회사에 지원한 이유는 두 가지입니다.',
    '첫째, 데이터로 사람을 돕는 일을 하고 싶기 때문입니다.',
  ]);
  assert.deepEqual(splitScript('﻿  \r\n\r\n'), []);
  assert.deepEqual(splitScript('네. 좋습니다.'), ['네. 좋습니다.']);
});

test('splitScript: 긴 문장은 쉼표·띄어쓰기 자리에서 나누고, 띄어쓰기 없는 긴 글은 글자 수로 자른다', () => {
  const long = '저는 지난 삼 년 동안 고객 데이터를 분석하며 결제 단계의 이탈 원인을 찾고, 디자인팀과 함께 단계를 줄이는 실험을 반복해 전환율을 끌어올렸습니다.';
  const lines = splitScript(long);
  assert.ok(lines.length >= 3);
  assert.ok(lines.every((l) => l.length <= 40), JSON.stringify(lines));
  assert.equal(lines.join(' '), long);
  assert.ok(lines.some((l) => l.endsWith('찾고,')));
  const noSpace = '가'.repeat(80);
  assert.ok(splitScript(noSpace).every((l) => l.length <= 36));
  assert.equal(splitScript(noSpace).join(''), noSpace);
});

test('normalizeText: 띄어쓰기·문장부호 제거', () => {
  assert.equal(normalizeText(' 안녕하세요, 지원자 Hong!  '), '안녕하세요지원자hong');
});

test('normalizeText: 숫자는 한글 읽기로 맞춘다(인식 결과 15% ↔ 원고 십오 퍼센트)', () => {
  assert.equal(normalizeText('15%'), normalizeText('십오 퍼센트'));
  assert.equal(normalizeText('3년'), normalizeText('삼 년'));
  assert.equal(normalizeText('1,500명'), '천오백명');
  assert.equal(normalizeText('3.5점'), '삼점오점');
  assert.deepEqual(['0', '10', '11', '101', '1000', '10000', '20000', '100000000', '2026'].map(readNumberKo),
    ['영', '십', '십일', '백일', '천', '만', '이만', '일억', '이천이십육']);
});

test('fuzzyFind: 조금 틀려도 가장 가까운 끝 위치를 찾는다', () => {
  const hay = normalizeText('저는 3년 동안 고객 데이터를 분석하며');
  const exact = fuzzyFind('고객데이터', hay);
  assert.equal(exact.dist, 0);
  assert.equal(hay.slice(0, exact.end), '저는삼년동안고객데이터');
  const typo = fuzzyFind('고객대이터', hay);
  assert.equal(typo.dist, 1);
  assert.equal(typo.end, exact.end);
});

test('follower: 들은 말을 따라 줄이 넘어가고, 앞으로만 간다', () => {
  const lines = splitScript(SCRIPT_TEXT);
  const f = createScriptFollower(lines);
  assert.equal(f.index, 0);
  f.hear('안녕하세요 지원자');
  assert.equal(f.index, 0);
  assert.equal(f.hear('안녕하세요 지원자 홍길동입니다'), true);
  assert.equal(f.index, 1);
  // 인식이 숫자를 한글로 바꾸거나 조금 틀려도 따라온다
  f.hear('저는 삼 년 동안 고객 데이터를 분석하며 서비스 개선 업무를 해 왔습니다');
  assert.equal(f.index, 3);
  // 이미 읽은 앞부분을 다시 말해도 뒤로 가지 않는다
  f.hear('안녕하세요 지원자 홍길동입니다');
  assert.equal(f.index, 3);
  f.hear('이 회사에 지원한 이유는 두 가지입니다');
  assert.equal(f.index, 4);
  f.hear('첫째 데이터로 사람을 돕는 일을 하고 싶기 때문입니다');
  assert.equal(f.index, 5);
  assert.equal(f.done, true);
});

test('follower: 원고와 상관없는 말(애드리브)에는 움직이지 않는다', () => {
  const f = createScriptFollower(splitScript(SCRIPT_TEXT));
  assert.equal(f.hear('오늘 날씨가 정말 좋네요 잠깐만요'), false);
  assert.equal(f.index, 0);
});

test('follower: 원고는 한글로, 인식은 숫자로 적어도 줄 끝에서 넘어간다', () => {
  const f = createScriptFollower(['전환율이 십오 퍼센트 올랐습니다.', '감사합니다.']);
  f.hear('전환율이 15% 올랐습니다');
  assert.equal(f.index, 1);
});

test('follower: 원고에 있는 짧고 흔한 말 한마디로는 다음 줄로 앞지르지 않는다', () => {
  const f = createScriptFollower(splitScript(SCRIPT_TEXT));
  let heard = '';
  for (const w of '데이터를 보면서'.split(' ')) { heard += `${w} `; f.hear(heard); }
  assert.equal(f.index, 0);
});

test('follower: ←로 되돌린 뒤 다시 읽으면 앞서 들은 말 때문에 바로 앞으로 튀지 않는다', () => {
  const lines = splitScript(SCRIPT_TEXT);
  const f = createScriptFollower(lines);
  let heard = '';
  for (const w of `${lines[0]} ${lines[1]}`.split(' ')) { heard += `${w} `; f.hear(heard); }
  assert.equal(f.index, 2);
  assert.equal(f.step(-1), 1);
  const words = lines[1].split(' ');
  for (const w of words.slice(0, 4)) { heard += `${w} `; f.hear(heard); assert.equal(f.index, 1); }
  for (const w of words.slice(4)) { heard += `${w} `; f.hear(heard); }
  assert.equal(f.index, 2);
});

test('follower: 멀리 떨어진 뒷부분으로는 한 번에 건너뛰지 않는다', () => {
  const filler = '그 과정에서 여러 부서와 협업하며 문제를 정의하고 해결책을 찾았습니다.\n'.repeat(4);
  const f = createScriptFollower(splitScript(`안녕하세요, 지원자 홍길동입니다.\n${filler}마지막으로 꼭 함께 일하고 싶습니다.`));
  f.hear('마지막으로 꼭 함께 일하고 싶습니다');
  assert.equal(f.index, 0);
});

test('follower: 키보드로 다음·이전 줄 이동', () => {
  const lines = splitScript(SCRIPT_TEXT);
  const f = createScriptFollower(lines);
  assert.equal(f.step(1), 1);
  assert.equal(f.index, 1);
  assert.equal(f.step(-1), 0);
  assert.equal(f.step(-1), 0);
  f.step(10);
  assert.equal(f.index, lines.length);
  assert.equal(f.done, true);
});

test('decodeTextFile: UTF-8(BOM 포함)과 윈도우 한글(CP949) 모두 읽는다', () => {
  const utf8 = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('안녕하세요')]);
  assert.equal(decodeTextFile(utf8.buffer), '안녕하세요');
  const cp949 = new Uint8Array([0xbe, 0xc8, 0xb3, 0xe7]); // '안녕'
  assert.equal(decodeTextFile(cp949.buffer), '안녕');
});
