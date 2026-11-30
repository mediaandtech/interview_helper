import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THEME, SERIES_COLORS } from '../js/config.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// tokens.css 의 :root 테마 토큰 블록 → { 변수: 값 } (var() 는 끝까지 풀기)
function themeTokens() {
  const css = read('../css/tokens.css');
  const start = css.indexOf(':root');
  assert.ok(start >= 0, 'tokens.css 에 :root 토큰 블록이 있어야 함');
  const block = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const raw = Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  const resolve = (v, d = 0) => { const m = /^var\((--[\w-]+)\)$/.exec(v); return m && d < 5 ? resolve(raw[m[1]], d + 1) : v; };
  return Object.fromEntries(Object.keys(raw).map((k) => [k, resolve(raw[k]).toLowerCase()]));
}

test('theme tokens match the JS config used by p5 drawings', () => {
  const t = themeTokens();
  const pairs = {
    '--background': THEME.bg, '--card': THEME.card, '--muted': THEME.muted, '--border': THEME.border,
    '--foreground': THEME.text, '--muted-foreground': THEME.mutedText,
    '--chart-1': SERIES_COLORS.rate, '--chart-2': SERIES_COLORS.volume, '--chart-3': SERIES_COLORS.gazeIn,
  };
  for (const [k, v] of Object.entries(pairs)) assert.equal(t[k], String(v).toLowerCase(), k);
});

test('app.css uses tokens, not raw hex colours', () => {
  const css = read('../css/app.css');
  const screenOnly = css.slice(0, css.indexOf('@media print'));
  assert.deepEqual(screenOnly.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [], []);
});

test('tailwind.css configures v4 @theme tokens and scoped @source', () => {
  const entry = read('../css/tailwind.css');
  assert.match(entry, /@import\s+"tailwindcss"\s+source\(none\);/);
  assert.match(entry, /@import\s+"\.\/tokens\.css";/);
  assert.match(entry, /@import\s+"\.\/app\.css"\s+layer\(components\);/);
  assert.match(entry, /@theme\s+inline\s*\{/);
  for (const token of ['--color-background', '--color-primary', '--color-stage', '--color-live', '--radius-card', '--radius-surface', '--radius-stage', '--shadow-card']) {
    assert.ok(entry.includes(token), `tailwind.css 에 ${token} 매핑이 있어야 함`);
  }
});

test('key UI tokens meet WCAG AA text (4.5:1) and non-text (3:1) contrast', () => {
  const t = themeTokens();
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lum = (h) => rgb(h).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
  const cr = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  assert.ok(cr(t['--warn'], t['--warn-bg']) >= 4.5, '--warn on --warn-bg >= 4.5:1');
  assert.ok(cr(t['--input'], t['--card']) >= 3.0, '--input on --card >= 3:1');
  assert.ok(cr(t['--input'], t['--background']) >= 3.0, '--input on --background >= 3:1');
  assert.ok(cr(t['--stage-line'], t['--stage']) >= 3.0, '--stage-line on --stage >= 3:1');
  assert.ok(cr(t['--stage-line'], t['--stage-raise']) >= 3.0, '--stage-line on --stage-raise >= 3:1');
  assert.ok(cr(t['--chart-3'], t['--chart-4']) >= 2.5, '--chart-3 vs --chart-4 >= 2.5:1');
});

test('compiled tailwind.out.css is valid, non-circular, and linked in HTML', () => {
  const out = read('../css/tailwind.out.css');
  assert.match(out, /tailwindcss v4\./);
  assert.deepEqual([...out.matchAll(/(--[\w-]+):\s*var\(\1\)/g)].map((m) => m[0]), [], '자기참조 CSS 변수가 없어야 함');
  for (const selector of ['.bg-background', '.bg-card', '.bg-stage', '.text-live', '.surface-card']) {
    assert.ok(out.includes(selector), `tailwind.out.css 에 ${selector} 유틸리티가 생성되어야 함`);
  }
  assert.match(read('../index.html'), /href="css\/tailwind\.out\.css"/);
  assert.match(read('../styleguide.html'), /href="css\/tailwind\.out\.css"/);
});
