import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitScript, normalizeText, fuzzyFind, createScriptFollower, decodeTextFile } from '../js/analysis/script-follow.js';

const SCRIPT_TEXT = `안녕하세요, 지원자 홍길동입니다.
저는 3년 동안 고객 데이터를 분석하며 서비스 개선 업무를 해 왔습니다.

이 회사에 지원한 이유는 두 가지입니다. 첫째, 데이터로 사람을 돕는 일을 하고 싶기 때문입니다.`;

test('splitScript: 빈 줄을 버리고 문장 끝에서 나누며 짧은 조각은 붙인다', () => {
  const lines = splitScript(SCRIPT_TEXT);
  assert.deepEqual(lines, [
    '안녕하세요, 지원자 홍길동입니다.',
    '저는 3년 동안 고객 데이터를 분석하며 서비스 개선 업무를 해 왔습니다.',
    '이 회사에 지원한 이유는 두 가지입니다.',
    '첫째, 데이터로 사람을 돕는 일을 하고 싶기 때문입니다.',
  ]);
  assert.deepEqual(splitScript('﻿  \r\n\r\n'), []);
  assert.deepEqual(splitScript('네. 좋습니다.'), ['네. 좋습니다.']);
});

test('normalizeText: 띄어쓰기·문장부호 제거', () => {
  assert.equal(normalizeText(' 안녕하세요, 지원자 Hong!  '), '안녕하세요지원자hong');
});

test('fuzzyFind: 조금 틀려도 가장 가까운 끝 위치를 찾는다', () => {
  const hay = normalizeText('저는 3년 동안 고객 데이터를 분석하며');
  const exact = fuzzyFind('고객데이터', hay);
  assert.equal(exact.dist, 0);
  assert.equal(hay.slice(0, exact.end), '저는3년동안고객데이터');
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
  assert.equal(f.index, 2);
  // 이미 읽은 앞부분을 다시 말해도 뒤로 가지 않는다
  f.hear('안녕하세요 지원자 홍길동입니다');
  assert.equal(f.index, 2);
  f.hear('이 회사에 지원한 이유는 두 가지입니다');
  assert.equal(f.index, 3);
  f.hear('첫째 데이터로 사람을 돕는 일을 하고 싶기 때문입니다');
  assert.equal(f.index, 4);
  assert.equal(f.done, true);
});

test('follower: 원고와 상관없는 말(애드리브)에는 움직이지 않는다', () => {
  const f = createScriptFollower(splitScript(SCRIPT_TEXT));
  assert.equal(f.hear('오늘 날씨가 정말 좋네요 잠깐만요'), false);
  assert.equal(f.index, 0);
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
