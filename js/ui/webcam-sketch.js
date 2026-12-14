// p5 인스턴스: 좌우 반전된 웹캠 영상 + 방향 표시판(고개 방향 민트 점 · 시선 노란 원).
// 실제 카메라는 판정 결과(고개 각도·눈 방향)로, 카메라 없는 가상 얼굴은 landmarks.pose 로 그립니다.
// 방향을 알 수 없을 때만 예전처럼 얼굴 점·화살표를 그립니다.
// 얼굴 위 그래픽은 최소한으로: 고개 방향 1개, 눈 방향 2개, 점은 1/4만.
import { STATUS_COLORS, THEME } from '../config.js';

const NOSE = 1;
const IRIS = [468, 473];
const VEC = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const VIRTUAL = { w: 640, h: 480 }; // 영상이 없을 때(데모) 기준 크기
const DEG = Math.PI / 180;
const EYE_SHIFT = 0.7; // 실제 카메라의 눈 방향(앞·좌·우·위·아래)을 표시판에서 옮기는 정도

/**
 * 표시판에 그릴 방향(화면 기준, 오른쪽·아래가 +).
 * - 가상 얼굴: landmarks.pose (sensors/demo.js)
 * - 실제 카메라: 판정 결과의 고개 각도(보정 기준 대비)와 눈 방향
 */
export function poseOf(st) {
  if (st.landmarks?.pose) return st.landmarks.pose;
  const h = st.head;
  if (!st.landmarks || !Number.isFinite(h?.yaw) || !Number.isFinite(h?.pitch)) return null;
  // 연속 눈 방향(임계값 = 1)이 있으면 그것을, 없으면(예전 판정) 방향 이름만으로 옮깁니다.
  const c = (x) => Math.max(-1.3, Math.min(1.3, x));
  const vec = st.eye?.vec;
  const v = vec && Number.isFinite(vec.x) && Number.isFinite(vec.y) ? [c(vec.x), c(vec.y)] : VEC[st.eye?.dir] ?? [0, 0];
  return { head: { x: Math.sin(h.yaw * DEG), y: -Math.sin(h.pitch * DEG) }, eye: { x: v[0] * EYE_SHIFT, y: v[1] * EYE_SHIFT } };
}

/**
 * @param {HTMLElement} parentEl
 * @param {() => {
 *   video: HTMLVideoElement|null, landmarks: {x,y}[]|null, status: string,
 *   head?: {ok:boolean, dir:string}, eye?: {ok:boolean, dir:string},
 *   grid?: {col:number,row:number}|null, demo?: boolean }} getState
 */
export function createWebcamSketch(parentEl, getState) {
  let resizeObserver = null;
  const instance = new p5((p) => {
    const size = () => [Math.max(10, parentEl.clientWidth), Math.max(10, parentEl.clientHeight)];
    const syncSize = () => {
      const [w, h] = size();
      if (w !== p.width || h !== p.height) p.resizeCanvas(w, h);
    };

    p.setup = () => {
      const [w, h] = size();
      p.createCanvas(w, h).parent(parentEl);
      p.pixelDensity(Math.min(2, window.devicePixelRatio || 1));
      p.frameRate(30);
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(syncSize);
        resizeObserver.observe(parentEl);
      }
    };
    p.windowResized = syncSize;

    function arrow(x, y, dir, len, weight, col) {
      const v = VEC[dir];
      if (!v) return;
      const tx = x + v[0] * len, ty = y + v[1] * len;
      p.stroke(col); p.strokeWeight(weight); p.line(x, y, tx, ty);
      p.push(); p.translate(tx, ty); p.rotate(Math.atan2(v[1], v[0]));
      p.noStroke(); p.fill(col); p.triangle(0, 0, -weight * 3.2, -weight * 2, -weight * 3.2, weight * 2); p.pop();
    }

    let anchor = null; // 표시판 중심(코 위치를 부드럽게 따라감)

    // 방향 표시판: 고개(민트 점)·시선(노란 원). onVideo 면 카메라 영상 위에서도 보이도록 대비를 높입니다.
    // 얼굴(코)이 보이면 그 위치를 중심으로, 아니면 화면 가운데에 그립니다.
    function drawPoseBoard(pose, fit, onVideo, nose) {
      const target = nose ? { x: p.width - (fit.x + nose.x * fit.w), y: fit.y + nose.y * fit.h } : { x: p.width / 2, y: fit.y + fit.h / 2 };
      anchor = anchor ? { x: anchor.x + (target.x - anchor.x) * 0.3, y: anchor.y + (target.y - anchor.y) * 0.3 } : target; // 떨림 완화
      const cx = anchor.x, cy = anchor.y;
      const R = Math.min(fit.w, fit.h) * 0.3;
      const guide = p.color(onVideo ? '#ffffff' : THEME.stageMuted); guide.setAlpha(onVideo ? 150 : 90);
      p.noFill(); p.stroke(guide); p.strokeWeight(1);
      p.drawingContext.setLineDash([5, 6]); p.circle(cx, cy, R * 2.1); p.drawingContext.setLineDash([]);
      p.circle(cx, cy, R * 0.7);
      p.line(cx - 7, cy, cx + 7, cy); p.line(cx, cy - 7, cx, cy + 7);

      // 고개를 크게 돌려도 점이 화면 밖으로 나가지 않게 바깥 원 근처에서 멈춥니다.
      const reach = Math.min(1.35, Math.hypot(pose.head.x, pose.head.y) * 2.2);
      const ang = Math.atan2(pose.head.y, pose.head.x);
      const hx = cx + (reach ? Math.cos(ang) * reach * R : 0), hy = cy + (reach ? Math.sin(ang) * reach * R : 0);
      p.stroke(THEME.live); p.strokeWeight(2.5); p.line(cx, cy, hx, hy);
      p.noStroke(); p.fill(THEME.live); p.circle(hx, hy, Math.max(12, R * 0.13));
      const gx = hx + pose.eye.x * R * 0.6, gy = hy + pose.eye.y * R * 0.5;
      p.noFill(); p.stroke(STATUS_COLORS.warn); p.strokeWeight(2.5); p.circle(gx, gy, Math.max(24, R * 0.26)); // 고개 점보다 크게: 눈이 정면이면 점을 감쌉니다

      p.noStroke(); p.textSize(12); p.textAlign(p.LEFT, p.CENTER);
      const ly = Math.min(p.height - 40, cy + R * 1.05 + 28), lx = cx - 62;
      if (onVideo) { p.fill(0, 0, 0, 150); p.rect(lx - 12, ly - 12, 136, 24, 12); }
      p.fill(THEME.live); p.circle(lx, ly, 9);
      p.fill(THEME.stageMuted); p.text('고개 방향', lx + 9, ly);
      p.noFill(); p.stroke(STATUS_COLORS.warn); p.strokeWeight(2); p.circle(lx + 74, ly, 9);
      p.noStroke(); p.fill(THEME.stageMuted); p.text('시선', lx + 83, ly);
    }

    function drawGrid(cell) {
      const s = 54, x0 = p.width - s - 12, y0 = 36;
      p.noFill(); p.stroke(THEME.border); p.strokeWeight(1);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) p.rect(x0 + (i * s) / 3, y0 + (j * s) / 3, s / 3, s / 3);
      if (cell) {
        p.noStroke(); p.fill(cell.col === 0 && cell.row === 0 ? STATUS_COLORS.ok : STATUS_COLORS.bad);
        p.rect(x0 + ((cell.col + 1) * s) / 3 + 2, y0 + ((cell.row + 1) * s) / 3 + 2, s / 3 - 4, s / 3 - 4);
      }
      p.noStroke(); p.fill(THEME.mutedText); p.textSize(10); p.textAlign(p.CENTER, p.TOP); p.text('3×3 시선', x0 + s / 2, y0 + s + 3);
    }

    p.draw = () => {
      const st = getState();
      p.background(THEME.video);
      const v = st.video;
      const vw = v?.videoWidth || VIRTUAL.w, vh = v?.videoHeight || VIRTUAL.h;
      // 자르지 않고 전체가 보이게(contain). 꽉 채우면(cover) 넓은 칸에서 얼굴이 잘려 나감
      const sc = Math.min(p.width / vw, p.height / vh);
      const fit = { w: vw * sc, h: vh * sc };
      fit.x = (p.width - fit.w) / 2; fit.y = (p.height - fit.h) / 2;

      if (v && v.videoWidth) {
        const ctx = p.drawingContext;
        ctx.save(); ctx.translate(p.width, 0); ctx.scale(-1, 1);
        ctx.drawImage(v, fit.x, fit.y, fit.w, fit.h);
        ctx.restore();
      } else if (!st.demo && !parentEl.parentElement?.querySelector('.preview-guide')) {
        p.noStroke(); p.fill(THEME.stageMuted); p.textAlign(p.CENTER, p.CENTER); p.textSize(13);
        p.text('카메라를 켜면 여기에 내 모습이 표시됩니다', p.width / 2, p.height / 2);
      }

      const col = STATUS_COLORS[st.status] ?? STATUS_COLORS.idle;
      const lm = st.hideOverlay ? null : st.landmarks;
      const pose = st.hideOverlay ? null : poseOf(st);
      if (pose) drawPoseBoard(pose, fit, !!(v && v.videoWidth), Number.isFinite(lm?.[NOSE]?.x) ? lm[NOSE] : null);
      else if (lm) {
        const X = (pt) => p.width - (fit.x + pt.x * fit.w);
        const Y = (pt) => fit.y + pt.y * fit.h;
        const dot = p.color(col); dot.setAlpha(st.demo ? 150 : 90);
        p.noStroke(); p.fill(dot);
        for (let i = 0; i < lm.length; i += st.demo ? 1 : 4) p.circle(X(lm[i]), Y(lm[i]), st.demo ? 3 : 2);

        const L = Math.min(p.width, p.height);
        // 고개: 코에서 굵은 화살표(정면이면 작은 민트 원)
        const nx = X(lm[NOSE]), ny = Y(lm[NOSE]);
        if (st.head && !st.head.ok) arrow(nx, ny, st.head.dir, L * 0.13, 4, col);
        else { p.noFill(); p.stroke(st.neutral ? THEME.live : STATUS_COLORS.ok); p.strokeWeight(2); p.circle(nx, ny, 12); }
        // 눈: 두 눈동자에서 가는 화살표(고개와 구분되는 색)
        if (st.eye && !st.eye.ok && lm[IRIS[0]] && lm[IRIS[1]]) {
          for (const i of IRIS) arrow(X(lm[i]), Y(lm[i]), st.eye.dir, L * 0.05, 2, THEME.live);
        }
      }
      if (st.demo && st.demoHint) {
        p.noStroke(); p.fill(THEME.live); p.textAlign(p.CENTER, p.BOTTOM); p.textSize(13); p.textStyle(p.BOLD);
        p.text(st.demoHint, p.width / 2, p.height - 14);
        p.textStyle(p.NORMAL);
      }
      if (st.grid !== undefined) drawGrid(st.grid);
    };
  });
  const origRemove = instance.remove.bind(instance);
  instance.remove = () => { resizeObserver?.disconnect(); resizeObserver = null; origRemove(); };
  return instance;
}
