// p5 인스턴스: 같은 시간축에 쌓은 그래프(기본 3줄: 시선/속도/크기, 상세 6줄: +고개/눈/높낮이) + 단위·기준선·재생 헤드·마우스 툴팁
import { AUDIO, THEME, SERIES_COLORS } from '../config.js';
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
  zeroLine: 'rgba(82,96,106,0.45)',
};
const ALL_LANES = [
  { key: 'gaze', label: '시선', unit: '정면 범위', h: 0.65, basic: true },
  { key: 'head', label: '고개', unit: '방향', h: 0.42, basic: false },
  { key: 'eye', label: '눈', unit: '방향', h: 0.42, basic: false },
  { key: 'rate', label: '속도', unit: '음절/분', h: 1.05, basic: true },
  { key: 'vol', label: '크기', unit: '기준 대비 dB', h: 1.05, basic: true },
  { key: 'pitch', label: '높낮이', unit: '중앙 대비 반음', h: 1.0, basic: false },
];
const LEFT = 82, RIGHT = 12, TOP = 10, BOTTOM = 24, GAP = 7;
const DIR = { down: '아래', up: '위', left: '왼쪽', right: '오른쪽', none: '얼굴 없음', front: '정면' };
const signed = (v, digits = 0) => `${v > 0 ? '+' : ''}${v.toFixed(digits)}`;

/**
 * @param {HTMLElement} parentEl
 * @param {object[]} samples
 * @param {object} report  buildReview 결과
 * @param {object} settings
 * @param {(t:number)=>void} onSeek
 * @param {{ detail?: boolean }} [opts]
 */
export function createReportChart(parentEl, samples, report, settings, onSeek = () => {}, opts = {}) {
  const dur = Math.max(0.1, report.durationSec);
  const speakHz = samples.filter((s) => s.hz > 0).map((s) => s.hz).sort((a, b) => a - b);
  const refHz = report.pitchRefHz ?? (speakHz.length ? speakHz[Math.floor(speakHz.length / 2)] : 200);
  const rates = samples.map((s) => s.rate).filter((r) => r != null);
  const rateMax = Math.max((settings.rateMax ?? 350) + 80, ...rates);
  const volMin = settings.volMin ?? report.ranges?.volume?.lo ?? AUDIO.okRangeDb[0];
  const volMax = settings.volMax ?? report.ranges?.volume?.hi ?? AUDIO.okRangeDb[1];
  const ranges = (report.intervals ?? []).map((e) => ({ a: e.start, b: e.start + e.dur, text: e.label }));

  let detailMode = !!opts.detail;
  let playheadSec = 0;
  let markersList = [];
  let highlightRange = null;
  let resizeObserver = null;
  let rebuildFn = null;

  const activeLaneDefs = (detail) => (detail ? ALL_LANES : ALL_LANES.filter((l) => l.basic));

  const instance = new p5((p) => {
    const size = () => [Math.max(10, parentEl.clientWidth), Math.max(170, parentEl.clientHeight)];
    let lanes = [];

    function layout() {
      const defs = activeLaneDefs(detailMode);
      const total = defs.reduce((a, l) => a + l.h, 0);
      const avail = p.height - TOP - BOTTOM - GAP * (defs.length - 1);
      let y = TOP;
      lanes = defs.map((l) => { const h = (avail * l.h) / total; const o = { ...l, y, h }; y += h + GAP; return o; });
    }
    const X = (t) => LEFT + (Math.max(0, Math.min(dur, t)) / dur) * (p.width - LEFT - RIGHT);
    const lane = (k) => lanes.find((l) => l.key === k);

    function series(key, value, lo, hi, color) {
      const l = lane(key);
      if (!l) return;
      p.noFill(); p.stroke(color); p.strokeWeight(2);
      let prev = null;
      const clipped = [];
      for (const s of samples) {
        const v = value(s);
        if (v == null) { prev = null; continue; }
        const clamped = Math.max(lo, Math.min(hi, v));
        const y = p.map(clamped, lo, hi, l.y + l.h - 4, l.y + 4);
        const x = X(s.t);
        if (prev && s.t - prev.t < 0.35) p.line(prev.x, prev.y, x, y);
        if (v > hi || v < lo) clipped.push({ x, y });
        prev = { t: s.t, x, y };
      }
      if (clipped.length) {
        p.noStroke(); p.fill(color);
        for (const pt of clipped) p.circle(pt.x, pt.y, 3.5);
      }
    }

    function band(key, a, b, lo, hi, tag) {
      const l = lane(key);
      if (!l || a == null || b == null) return;
      const ca = Math.max(lo, Math.min(hi, a)), cb = Math.max(lo, Math.min(hi, b));
      const y1 = p.map(cb, lo, hi, l.y + l.h - 2, l.y + 2);
      const y2 = p.map(ca, lo, hi, l.y + l.h - 2, l.y + 2);
      p.noStroke(); p.fill(C.band); p.rect(LEFT + 1, y1, p.width - LEFT - RIGHT - 2, Math.max(1, y2 - y1));
      if (tag && l.h >= 34) {
        p.fill(C.muted); p.textSize(9.5); p.textAlign(p.RIGHT, p.TOP);
        p.text(tag, p.width - RIGHT - 5, l.y + 2);
      }
    }

    function zeroBaseline(key, lo, hi, label) {
      const l = lane(key);
      if (!l) return;
      const y = p.map(0, lo, hi, l.y + l.h - 4, l.y + 4);
      const ctx = p.drawingContext;
      ctx.save();
      ctx.strokeStyle = C.zeroLine;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(LEFT + 1, y);
      ctx.lineTo(p.width - RIGHT - 1, y);
      ctx.stroke();
      ctx.restore();
      if (label && l.h >= 34) {
        p.noStroke(); p.fill(C.muted); p.textSize(9.5); p.textAlign(p.LEFT, p.BOTTOM);
        p.text(label, LEFT + 18, y - 2);
      }
    }

    function axisTicks(key, topText, midText, botText) {
      const l = lane(key);
      if (!l || l.h < 28) return;
      p.noStroke(); p.fill(C.muted); p.textSize(9.5); p.textAlign(p.LEFT, p.TOP);
      p.text(topText, LEFT + 4, l.y + 2);
      if (midText && l.h >= 42) {
        p.textAlign(p.LEFT, p.CENTER);
        p.text(midText, LEFT + 4, l.y + l.h / 2);
      }
      p.textAlign(p.LEFT, p.BOTTOM);
      p.text(botText, LEFT + 4, l.y + l.h - 2);
    }

    function drawStatic() {
      p.background(C.panel);
      p.textFont('sans-serif');
      for (const l of lanes) {
        const isGazeBand = l.key === 'gaze' || l.key === 'head' || l.key === 'eye';
        p.noStroke(); p.fill(C.text); p.textSize(11); p.textAlign(p.RIGHT, p.CENTER);
        if (!isGazeBand && l.h >= 34) {
          p.text(l.label, LEFT - 8, l.y + l.h / 2 - 6);
          p.fill(C.muted); p.textSize(9);
          p.text(l.unit, LEFT - 8, l.y + l.h / 2 + 6);
        } else {
          p.text(l.label, LEFT - 8, l.y + l.h / 2);
        }
        p.fill(isGazeBand ? THEME.muted : THEME.card);
        p.rect(LEFT, l.y, p.width - LEFT - RIGHT, l.h, 4);
        p.stroke(THEME.border); p.strokeWeight(1); p.noFill(); p.rect(LEFT, l.y, p.width - LEFT - RIGHT, l.h, 4);
      }

      for (const [key, read] of [
        ['gaze', (s) => s.frontal],
        ['head', (s) => (s.head?.yaw == null ? null : s.head.ok)],
        ['eye', (s) => (['closed', 'uncertain', 'none'].includes(s.eye?.dir) || !s.eye ? null : s.eye.ok)],
      ]) {
        const g = lane(key);
        if (!g) continue;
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

      band('rate', settings.rateMin, settings.rateMax, 0, rateMax, `참고 ${settings.rateMin}–${settings.rateMax}`);
      axisTicks('rate', `${Math.round(rateMax)}`, null, '0');
      series('rate', (s) => s.rate, 0, rateMax, C.rate);

      band('vol', volMin, volMax, -20, 20, `참고 ${signed(volMin)}~${signed(volMax)}dB`);
      zeroBaseline('vol', -20, 20, '0 평소 목소리');
      axisTicks('vol', '+20', '0', '-20');
      series('vol', (s) => (s.speaking ? s.deltaDb : null), -20, 20, C.volume);

      if (lane('pitch')) {
        zeroBaseline('pitch', -8, 8, `0 중앙(${Math.round(refHz)}Hz)`);
        axisTicks('pitch', '+8', '0', '-8');
        series('pitch', (s) => (s.hz > 0 && refHz > 0 ? 12 * Math.log2(s.hz / refHz) : null), -8, 8, C.pitch);
      }

      const step = dur > 600 ? 120 : dur > 240 ? 60 : dur > 90 ? 30 : 10;
      p.fill(C.muted); p.noStroke(); p.textSize(10); p.textAlign(p.CENTER, p.TOP);
      for (let t = 0; t <= dur; t += step) {
        p.text(formatStamp(t), X(t), p.height - BOTTOM + 6);
        p.stroke(THEME.border); p.strokeWeight(1); p.line(X(t), TOP, X(t), p.height - BOTTOM); p.noStroke();
      }
    }

    let staticImg = null;
    function rebuild() { layout(); drawStatic(); staticImg = p.get(); }
    rebuildFn = rebuild;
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

      // 선택한 구간 하이라이트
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

      const relSt = s.hz > 0 && refHz > 0 ? 12 * Math.log2(s.hz / refHz) : null;
      const pitchText = relSt != null ? `중앙 대비 ${signed(relSt, 1)}반음 (${Math.round(s.hz)}Hz)` : '—';
      const volText = s.speaking && s.deltaDb != null
        ? `${signed(s.deltaDb, 1)}dB${Math.abs(s.deltaDb) > 20 ? '(축 밖)' : ''}`
        : '쉼';
      const lines = [
        `${formatStamp(t)} · 시선 ${g?.gazeReason ? GAZE_REASON_TEXT[g.gazeReason] ?? g.gazeReason : g?.frontal == null ? '미측정' : DIR[g.dir] ?? g.dir}`,
        `속도 ${s.rate == null ? '—' : `${Math.round(s.rate)}음절/분`} · 크기 ${volText}`,
        ...(detailMode || relSt != null ? [`높낮이 ${pitchText}`] : []),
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
  instance.setDetailMode = (detail) => {
    const next = !!detail;
    if (next === detailMode) return;
    detailMode = next;
    rebuildFn?.();
  };

  /** 흰 종이(A4 인쇄/PDF)용 고해상도 라이트 테마 정적 그래프 이미지를 생성합니다. */
  instance.renderPrintDataUrl = (printOpts = {}) => {
    const showDetail = printOpts.detail ?? true;
    const defs = activeLaneDefs(showDetail);
    const W = 920, H = showDetail ? 280 : 210, dpr = 2;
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
      text: THEME.text,
      rate: SERIES_COLORS.rate,
      volume: SERIES_COLORS.volume,
      pitch: SERIES_COLORS.pitch,
      gazeIn: SERIES_COLORS.gazeIn,
      gazeOut: SERIES_COLORS.gazeOut,
      gazeNone: SERIES_COLORS.gazeNone,
      band: 'rgba(10, 107, 112, 0.10)',
      zeroLine: 'rgba(82, 96, 106, 0.45)',
    };

    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, W, H);
    const fontSans = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

    const total = defs.reduce((a, l) => a + l.h, 0);
    const avail = H - TOP - BOTTOM - GAP * (defs.length - 1);
    let y = TOP;
    const printLanes = defs.map((l) => { const h = (avail * l.h) / total; const o = { ...l, y, h }; y += h + GAP; return o; });
    const px = (t) => LEFT + (Math.max(0, Math.min(dur, t)) / dur) * (W - LEFT - RIGHT);
    const getLane = (k) => printLanes.find((l) => l.key === k);
    const mapY = (v, lo, hi, yTop, yBot) => yBot - ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (yBot - yTop);

    for (const l of printLanes) {
      const isGazeBand = l.key === 'gaze' || l.key === 'head' || l.key === 'eye';
      ctx.fillStyle = P.text;
      ctx.font = `600 11px ${fontSans}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      if (!isGazeBand && l.h >= 34) {
        ctx.fillText(l.label, LEFT - 8, l.y + l.h / 2 - 6);
        ctx.fillStyle = P.label;
        ctx.font = `9px ${fontSans}`;
        ctx.fillText(l.unit, LEFT - 8, l.y + l.h / 2 + 6);
      } else {
        ctx.fillText(l.label, LEFT - 8, l.y + l.h / 2);
      }
      ctx.fillStyle = isGazeBand ? P.gazeTrack : P.track;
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
      if (!g) continue;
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

    const drawBand = (key, a, b, lo, hi, tag) => {
      const l = getLane(key);
      if (!l || a == null || b == null) return;
      const y1 = mapY(b, lo, hi, l.y + 2, l.y + l.h - 2);
      const y2 = mapY(a, lo, hi, l.y + 2, l.y + l.h - 2);
      ctx.fillStyle = P.band;
      ctx.fillRect(LEFT + 1, y1, W - LEFT - RIGHT - 2, Math.max(1, y2 - y1));
      if (tag) {
        ctx.fillStyle = P.label;
        ctx.font = `9.5px ${fontSans}`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'top';
        ctx.fillText(tag, W - RIGHT - 5, l.y + 2);
      }
    };
    const drawZero = (key, lo, hi, label) => {
      const l = getLane(key);
      if (!l) return;
      const zy = mapY(0, lo, hi, l.y + 4, l.y + l.h - 4);
      ctx.save();
      ctx.strokeStyle = P.zeroLine;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(LEFT + 1, zy);
      ctx.lineTo(W - RIGHT - 1, zy);
      ctx.stroke();
      ctx.restore();
      if (label) {
        ctx.fillStyle = P.label;
        ctx.font = `9.5px ${fontSans}`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(label, LEFT + 18, zy - 2);
      }
    };
    const drawTicks = (key, topText, midText, botText) => {
      const l = getLane(key);
      if (!l) return;
      ctx.fillStyle = P.label;
      ctx.font = `9.5px ${fontSans}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(topText, LEFT + 4, l.y + 2);
      if (midText) {
        ctx.textBaseline = 'middle';
        ctx.fillText(midText, LEFT + 4, l.y + l.h / 2);
      }
      ctx.textBaseline = 'bottom';
      ctx.fillText(botText, LEFT + 4, l.y + l.h - 2);
    };

    const drawSeries = (key, getter, lo, hi, color) => {
      const l = getLane(key);
      if (!l) return;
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

    drawBand('rate', settings.rateMin, settings.rateMax, 0, rateMax, `참고 ${settings.rateMin}–${settings.rateMax}`);
    drawTicks('rate', `${Math.round(rateMax)}`, null, '0');
    drawSeries('rate', (s) => s.rate, 0, rateMax, P.rate);

    drawBand('vol', volMin, volMax, -20, 20, `참고 ${signed(volMin)}~${signed(volMax)}dB`);
    drawZero('vol', -20, 20, '0 평소 목소리');
    drawTicks('vol', '+20', '0', '-20');
    drawSeries('vol', (s) => (s.speaking ? s.deltaDb : null), -20, 20, P.volume);

    if (getLane('pitch')) {
      drawZero('pitch', -8, 8, `0 중앙(${Math.round(refHz)}Hz)`);
      drawTicks('pitch', '+8', '0', '-8');
      drawSeries('pitch', (s) => (s.hz > 0 && refHz > 0 ? 12 * Math.log2(s.hz / refHz) : null), -8, 8, P.pitch);
    }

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
