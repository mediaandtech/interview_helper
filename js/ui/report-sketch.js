// p5 인스턴스: 같은 시간축에 쌓은 6줄 그래프(시선/고개/눈/속도/크기/높낮이) + 재생 헤드 + 마우스 툴팁
import { THEME, SERIES_COLORS } from '../config.js';
import { GAZE_REASON_TEXT } from '../analysis/gaze-logic.js';
import { nearestSample } from '../analysis/review.js';
import { formatStamp } from '../util/time.js';

const C = {
  grid: THEME.border,
  muted: THEME.mutedText,
  text: THEME.text,
  panel: THEME.card,
  rate: SERIES_COLORS.rate,
  volume: SERIES_COLORS.volume,
  pitch: SERIES_COLORS.pitch,
  gazeIn: SERIES_COLORS.gazeIn,
  gazeOut: SERIES_COLORS.gazeOut,
  gazeNone: SERIES_COLORS.gazeNone,
  band: 'rgba(18,113,91,0.10)',
};
const LANES = [
  { key: 'gaze', label: '시선', h: 0.6 },
  { key: 'head', label: '고개', h: 0.4 },
  { key: 'eye', label: '눈', h: 0.4 },
  { key: 'rate', label: '속도', h: 1 },
  { key: 'vol', label: '크기', h: 1 },
  { key: 'pitch', label: '높낮이', h: 1 },
];
const LEFT = 56, RIGHT = 12, TOP = 8, BOTTOM = 24, GAP = 6;
const DIR = { down: '아래', up: '위', left: '왼쪽', right: '오른쪽', none: '얼굴 없음', front: '정면' };

/**
 * @param {HTMLElement} parentEl
 * @param {object[]} samples
 * @param {object} report  buildReview 결과
 * @param {object} settings
 * @param {(t:number)=>void} onSeek
 */
export function createReportChart(parentEl, samples, report, settings, onSeek = () => {}) {
  const dur = Math.max(0.1, report.durationSec);
  const speakHz = samples.filter((s) => s.hz).map((s) => s.hz).sort((a, b) => a - b);
  const refHz = speakHz.length ? speakHz[Math.floor(speakHz.length / 2)] : 200;
  const rates = samples.map((s) => s.rate).filter((r) => r != null);
  const rateMax = Math.max(settings.rateMax + 80, ...rates);
  const ranges = report.intervals.map((e) => ({ a: e.start, b: e.start + e.dur, text: e.label }));

  let playheadSec = 0;
  let markersList = [];
  let highlightRange = null;
  let resizeObserver = null;

  const instance = new p5((p) => {
    const size = () => [Math.max(10, parentEl.clientWidth), Math.max(160, parentEl.clientHeight)];
    let lanes = [];

    function layout() {
      const total = LANES.reduce((a, l) => a + l.h, 0);
      const avail = p.height - TOP - BOTTOM - GAP * (LANES.length - 1);
      let y = TOP;
      lanes = LANES.map((l) => { const h = (avail * l.h) / total; const o = { ...l, y, h }; y += h + GAP; return o; });
    }
    const X = (t) => LEFT + (Math.max(0, Math.min(dur, t)) / dur) * (p.width - LEFT - RIGHT);
    const lane = (k) => lanes.find((l) => l.key === k);

    function series(key, value, lo, hi, color) {
      const l = lane(key);
      p.noFill(); p.stroke(color); p.strokeWeight(2);
      let prev = null;
      for (const s of samples) {
        const v = value(s);
        if (v == null) { prev = null; continue; }
        const y = p.map(Math.max(lo, Math.min(hi, v)), lo, hi, l.y + l.h - 4, l.y + 4);
        const x = X(s.t);
        if (prev && s.t - prev.t < 0.35) p.line(prev.x, prev.y, x, y);
        prev = { t: s.t, x, y };
      }
    }
    function band(key, a, b, lo, hi) {
      const l = lane(key);
      const y1 = p.map(b, lo, hi, l.y + l.h, l.y), y2 = p.map(a, lo, hi, l.y + l.h, l.y);
      p.noStroke(); p.fill(C.band); p.rect(LEFT, y1, p.width - LEFT - RIGHT, y2 - y1);
    }

    function drawStatic() {
      p.background(C.panel);
      p.textFont('sans-serif');
      for (const l of lanes) {
        p.noStroke(); p.fill(C.muted); p.textSize(11); p.textAlign(p.RIGHT, p.CENTER);
        p.text(l.label, LEFT - 8, l.y + l.h / 2);
        p.fill(l.key === 'gaze' || l.key === 'head' || l.key === 'eye' ? THEME.muted : THEME.card);
        p.rect(LEFT, l.y, p.width - LEFT - RIGHT, l.h, 4);
        p.stroke(THEME.border); p.strokeWeight(1); p.noFill(); p.rect(LEFT, l.y, p.width - LEFT - RIGHT, l.h, 4);
      }
      for (const [key, read] of [
        ['gaze', (s) => s.frontal],
        ['head', (s) => (s.head?.yaw == null ? null : s.head.ok)],
        ['eye', (s) => (['closed', 'uncertain', 'none'].includes(s.eye?.dir) || !s.eye ? null : s.eye.ok)],
      ]) {
        const g = lane(key);
        const ctx = p.drawingContext;
        for (const s of report.gazeTimeline ?? []) {
          const value = read(s), x = X(s.start), w = Math.max(0.5, X(s.end) - x);
          p.noStroke();
          p.fill(value == null ? C.gazeNone : value ? C.gazeIn : C.gazeOut);
          p.rect(x, g.y + 1, w, g.h - 2);
          // 색각 이상자·저대비 환경을 위해 '범위 밖' 구간에 사선 해치 패턴 추가
          if (value === false && w >= 3) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(x, g.y + 1, w, g.h - 2);
            ctx.clip();
            ctx.strokeStyle = 'rgba(21, 56, 49, 0.34)';
            ctx.lineWidth = 1.2;
            const h = g.h - 2;
            for (let sx = x - h; sx < x + w; sx += 6) {
              ctx.beginPath();
              ctx.moveTo(sx, g.y + 1 + h);
              ctx.lineTo(sx + h, g.y + 1);
              ctx.stroke();
            }
            ctx.restore();
          }
        }
      }
      band('rate', settings.rateMin, settings.rateMax, 0, rateMax);
      series('rate', (s) => s.rate, 0, rateMax, C.rate);
      series('vol', (s) => (s.speaking ? s.deltaDb : null), -20, 20, C.volume);
      series('pitch', (s) => (s.hz ? 12 * Math.log2(s.hz / refHz) : null), -8, 8, C.pitch);

      const step = dur > 600 ? 120 : dur > 240 ? 60 : dur > 90 ? 30 : 10;
      p.fill(C.muted); p.noStroke(); p.textSize(10); p.textAlign(p.CENTER, p.TOP);
      for (let t = 0; t <= dur; t += step) {
        p.text(formatStamp(t), X(t), p.height - BOTTOM + 6);
        p.stroke(THEME.border); p.strokeWeight(1); p.line(X(t), TOP, X(t), p.height - BOTTOM); p.noStroke();
      }
    }

    let staticImg = null;
    function rebuild() { layout(); drawStatic(); staticImg = p.get(); }
    const syncSize = () => {
      const [w, h] = size();
      if (w !== p.width || h !== p.height) { p.resizeCanvas(w, h); rebuild(); }
    };

    p.setup = () => {
      const [w, h] = size();
      p.createCanvas(w, h).parent(parentEl);
      p.pixelDensity(Math.min(2, window.devicePixelRatio || 1));
      p.frameRate(30);
      rebuild();
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(syncSize);
        resizeObserver.observe(parentEl);
      }
    };
    p.windowResized = syncSize;

    p.mousePressed = () => {
      if (p.mouseX >= LEFT && p.mouseX <= p.width - RIGHT && p.mouseY >= 0 && p.mouseY <= p.height) {
        onSeek(((p.mouseX - LEFT) / (p.width - LEFT - RIGHT)) * dur);
      }
    };

    p.draw = () => {
      if (staticImg) p.image(staticImg, 0, 0, p.width, p.height);

      // 선택한 주목 구간 하이라이트
      if (highlightRange) {
        const hx1 = X(highlightRange.start);
        const hx2 = Math.max(hx1 + 3, X(highlightRange.end));
        p.noStroke();
        p.fill('rgba(10, 107, 112, 0.14)');
        p.rect(hx1, TOP, hx2 - hx1, p.height - TOP - BOTTOM);
      }

      // 사용자 시점 메모 핀
      if (markersList.length) {
        for (const m of markersList) {
          const mx = X(m.t);
          p.stroke(THEME.accent); p.strokeWeight(1);
          p.drawingContext.setLineDash([2, 3]);
          p.line(mx, TOP + 6, mx, p.height - BOTTOM);
          p.drawingContext.setLineDash([]);
          p.noStroke(); p.fill(THEME.accent);
          p.circle(mx, TOP + 2, 7);
          p.fill(THEME.card);
          p.circle(mx, TOP + 2, 2.5);
        }
      }

      // 현재 재생 위치 헤드
      const px = X(playheadSec);
      p.stroke(THEME.accent); p.strokeWeight(1.8);
      p.line(px, TOP, px, p.height - BOTTOM);
      p.noStroke(); p.fill(THEME.accent);
      p.triangle(px - 4, TOP - 2, px + 4, TOP - 2, px, TOP + 5);

      const inside = p.mouseX >= LEFT && p.mouseX <= p.width - RIGHT && p.mouseY >= 0 && p.mouseY <= p.height;
      if (!inside || !samples.length) return;
      const t = ((p.mouseX - LEFT) / (p.width - LEFT - RIGHT)) * dur;
      const found = nearestSample(samples, t);
      const s = found && Math.abs(found.t - t) <= 0.2 ? found : {};
      const g = report.gazeTimeline?.find((item) => t >= item.start && t < item.end);
      p.stroke(THEME.mutedText); p.strokeWeight(1);
      p.drawingContext.setLineDash([4, 4]);
      p.line(p.mouseX, TOP, p.mouseX, p.height - BOTTOM);
      p.drawingContext.setLineDash([]);

      const lines = [
        `${formatStamp(t)} · 시선 ${g?.gazeReason ? GAZE_REASON_TEXT[g.gazeReason] ?? g.gazeReason : g?.frontal == null ? '측정 불확실' : DIR[g.dir] ?? g.dir}`,
        `속도 ${s.rate == null ? '—' : Math.round(s.rate)} · 크기 ${s.speaking && s.deltaDb != null ? `${s.deltaDb >= 0 ? '+' : ''}${s.deltaDb.toFixed(0)}dB` : '쉼'} · ${s.hz ? `${Math.round(s.hz)}Hz` : '—'}`,
      ];
      const hit = ranges.find((r) => t >= r.a && t <= r.b);
      if (hit) lines.push(hit.text);
      const pin = markersList.find((m) => Math.abs(X(m.t) - p.mouseX) <= 8);
      if (pin) lines.push(`메모: ${pin.text}`);

      p.textSize(12); p.textAlign(p.LEFT, p.TOP);
      const w = Math.min(p.width - 20, Math.max(...lines.map((l) => p.textWidth(l))) + 18);
      const h = lines.length * 17 + 12;
      let x = p.mouseX + 12; if (x + w > p.width - 4) x = p.mouseX - 12 - w;
      const y = Math.min(p.height - h - 4, Math.max(4, p.mouseY - h / 2));
      p.noStroke(); p.fill(THEME.tooltipBg); p.rect(x, y, w, h, 8);
      p.stroke(THEME.border); p.strokeWeight(1); p.noFill(); p.rect(x, y, w, h, 8);
      p.noStroke();
      lines.forEach((l, i) => {
        p.fill(i >= 2 ? THEME.tooltipSub : THEME.card);
        p.text(l, x + 9, y + 6 + i * 17, w - 18);
      });
    };
  });

  const origRemove = instance.remove.bind(instance);
  instance.setPlayhead = (t) => { playheadSec = Number.isFinite(t) ? t : 0; };
  instance.setMarkers = (list) => { markersList = Array.isArray(list) ? list : []; };
  instance.setHighlight = (range) => { highlightRange = range && Number.isFinite(range.start) && Number.isFinite(range.end) ? range : null; };
  /** 흰 종이(A4 인쇄/PDF)용 고해상도 라이트 테마 정적 그래프 이미지를 생성합니다. */
  instance.renderPrintDataUrl = () => {
    const W = 920, H = 250, dpr = 2;
    const canvas = document.createElement('canvas');
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(dpr, dpr);

    // 화면 그래프와 같은 토큰(js/config.js ↔ css/tokens.css)을 흰 종이 배경에 맞춰 사용합니다.
    const P = {
      bg: '#ffffff',
      track: '#ffffff',
      gazeTrack: THEME.muted,
      border: THEME.border,
      grid: THEME.border,
      label: THEME.mutedText,
      rate: SERIES_COLORS.rate,
      volume: SERIES_COLORS.volume,
      pitch: SERIES_COLORS.pitch,
      gazeIn: SERIES_COLORS.gazeIn,
      gazeOut: SERIES_COLORS.gazeOut,
      gazeNone: SERIES_COLORS.gazeNone,
      band: 'rgba(10, 107, 112, 0.10)',
    };

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.font = '11px -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

    const total = LANES.reduce((a, l) => a + l.h, 0);
    const avail = H - TOP - BOTTOM - GAP * (LANES.length - 1);
    let y = TOP;
    const printLanes = LANES.map((l) => { const h = (avail * l.h) / total; const o = { ...l, y, h }; y += h + GAP; return o; });
    const px = (t) => LEFT + (Math.max(0, Math.min(dur, t)) / dur) * (W - LEFT - RIGHT);
    const getLane = (k) => printLanes.find((l) => l.key === k);
    const mapY = (v, lo, hi, yTop, yBot) => yBot - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (yBot - yTop);

    for (const l of printLanes) {
      ctx.fillStyle = P.label;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(l.label, LEFT - 8, l.y + l.h / 2);
      ctx.fillStyle = l.key === 'gaze' || l.key === 'head' || l.key === 'eye' ? P.gazeTrack : P.track;
      ctx.fillRect(LEFT, l.y, W - LEFT - RIGHT, l.h);
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.strokeRect(LEFT + 0.5, l.y + 0.5, W - LEFT - RIGHT - 1, l.h - 1);
    }

    for (const [key, read] of [
      ['gaze', (s) => s.frontal],
      ['head', (s) => (s.head?.yaw == null ? null : s.head.ok)],
      ['eye', (s) => (['closed', 'uncertain', 'none'].includes(s.eye?.dir) || !s.eye ? null : s.eye.ok)],
    ]) {
      const g = getLane(key);
      for (const s of report.gazeTimeline ?? []) {
        const val = read(s), x = px(s.start), w = Math.max(0.8, px(s.end) - x);
        ctx.fillStyle = val == null ? P.gazeNone : val ? P.gazeIn : P.gazeOut;
        ctx.fillRect(x, g.y + 1, w, g.h - 2);
        if (val === false && w >= 3) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(x, g.y + 1, w, g.h - 2);
          ctx.clip();
          ctx.strokeStyle = 'rgba(21, 56, 49, 0.34)';
          ctx.lineWidth = 1.2;
          const h = g.h - 2;
          for (let sx = x - h; sx < x + w; sx += 6) {
            ctx.beginPath();
            ctx.moveTo(sx, g.y + 1 + h);
            ctx.lineTo(sx + h, g.y + 1);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
    }

    // 속도 참고 범위 음영
    const rateLane = getLane('rate');
    const ry1 = mapY(settings.rateMax, 0, rateMax, rateLane.y, rateLane.y + rateLane.h);
    const ry2 = mapY(settings.rateMin, 0, rateMax, rateLane.y, rateLane.y + rateLane.h);
    ctx.fillStyle = P.band;
    ctx.fillRect(LEFT, ry1, W - LEFT - RIGHT, ry2 - ry1);

    const drawSeries = (key, getter, lo, hi, color) => {
      const l = getLane(key);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      let prevT = null;
      for (const s of samples) {
        const v = getter(s);
        if (v == null) { prevT = null; continue; }
        const sx = px(s.t), sy = mapY(v, lo, hi, l.y + 4, l.y + l.h - 4);
        if (prevT != null && s.t - prevT < 0.35) ctx.lineTo(sx, sy);
        else ctx.moveTo(sx, sy);
        prevT = s.t;
      }
      ctx.stroke();
    };
    drawSeries('rate', (s) => s.rate, 0, rateMax, P.rate);
    drawSeries('vol', (s) => (s.speaking ? s.deltaDb : null), -20, 20, P.volume);
    drawSeries('pitch', (s) => (s.hz ? 12 * Math.log2(s.hz / refHz) : null), -8, 8, P.pitch);

    // 시간축
    const step = dur > 600 ? 120 : dur > 240 ? 60 : dur > 90 ? 30 : 10;
    ctx.font = '10px ui-monospace, Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let t = 0; t <= dur; t += step) {
      const tx = px(t);
      ctx.strokeStyle = P.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx, TOP);
      ctx.lineTo(tx, H - BOTTOM);
      ctx.stroke();
      ctx.fillStyle = P.label;
      ctx.fillText(formatStamp(t), tx, H - BOTTOM + 6);
    }

    return canvas.toDataURL('image/png');
  };
  instance.remove = () => { resizeObserver?.disconnect(); resizeObserver = null; origRemove(); };
  return instance;
}
