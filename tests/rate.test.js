import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRateTracker, readingRate, personalRateRange, hangulSyllables } from '../js/analysis/rate.js';

test('rate: estimates syllables per minute', () => {
  const r = createRateTracker();
  for (let i = 0; i < 50; i++) r.addEstimated(i * 0.2);
  assert.ok(Math.abs(r.rate(10, 10) - 300) < 10, String(r.rate(10, 10)));
});

test('rate: null when speaking too little', () => {
  assert.equal(createRateTracker().rate(5, 1), null);
});

test('rate: early in the session divides by elapsed time, not the full window', () => {
  const r = createRateTracker();
  for (let i = 0; i < 15; i++) r.addEstimated(i * 0.2);   // 3초에 15음절 = 300/분
  assert.ok(Math.abs(r.rate(3, 3) - 300) < 25, String(r.rate(3, 3)));
});

test('readingRate: real rate from known syllables, and a scale for the peak estimator', () => {
  const frames = [];
  for (let ms = 0; ms < 6000; ms += 1000 / 60) {
    const sec = (ms - 1000) / 1000; // 1초 쉬고 4초 읽고 1초 쉼
    const voiced = sec >= 0 && sec < 4;
    frames.push({ t: ms, db: voiced ? -30 + 6 * Math.abs(Math.sin(Math.PI * 5 * sec)) : -70 });
  }
  // 4초 동안 26음절을 읽음 → 390음절/분. 봉우리는 약 20개(5개/초)만 셈 → 보정 배율 약 1.3
  const r = readingRate(frames, -40, 26);
  assert.ok(Math.abs(r.readRate - 390) < 15, String(r.readRate));
  assert.ok(Math.abs(r.rateScale - 1.3) < 0.15, String(r.rateScale));
  assert.equal(readingRate(frames.slice(0, 90), -40, 26), null); // 2초 미만 읽기는 버림
  assert.equal(readingRate(frames, -40, 200).rateScale, null);   // 배율이 지나치면 보정하지 않음
});

test('personalRateRange: centres on my reading speed inside the preset band', () => {
  const band = { rateMin: 300, rateMax: 350 };
  assert.deepEqual(personalRateRange(band, 320), { rateMin: 305, rateMax: 335 });
  assert.deepEqual(personalRateRange(band, 250), { rateMin: 300, rateMax: 330 }); // 느리면 범위 아래쪽에 붙임
  assert.deepEqual(personalRateRange(band, 420), { rateMin: 320, rateMax: 350 });
  assert.deepEqual(personalRateRange(band, null), band);
});

test('hangulSyllables counts Hangul only', () => {
  assert.equal(hangulSyllables('안녕하세요, 오늘 면접에 지원한 지원자입니다. 잘 부탁드립니다.'), 26);
});

test('rate counts from the first syllable, so silence before speaking does not slow it', () => {
  const r = createRateTracker();
  for (let t = 5; t < 10; t += 0.2) r.addEstimated(t); // 5초 동안 조용하다가 300음절/분
  assert.ok(Math.abs(r.rate(10, 5) - 300) < 15, String(r.rate(10, 5)));
});
