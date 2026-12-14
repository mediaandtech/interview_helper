// 웹캠 + MediaPipe Face Landmarker → 측정 프레임(고개 각도, 눈별 상태, 홍채 위치, 제외 사유)
import { createGazeFrameBuilder, frameFreshness } from '../analysis/gaze-frame.js';
import { mediaErrorReason } from './audio.js';

// MediaPipe 자산은 public/vendor 에서 번들 없이 제공됩니다. 문서 기준 상대 경로라 하위 경로 배포에서도 동작합니다.
const vendorUrl = (path) => new URL(`vendor/mediapipe/${path}`, document.baseURI).href;
let visionModule = null;
const loadVision = () => (visionModule ??= import(/* @vite-ignore */ vendorUrl('vision_bundle.mjs')).catch((err) => { visionModule = null; throw err; }));

async function createLandmarker(delegate) {
  const { FilesetResolver, FaceLandmarker } = await loadVision();
  const WASM = vendorUrl('wasm');
  const MODEL = vendorUrl('face_landmarker.task');
  const fileset = await FilesetResolver.forVisionTasks(WASM);
  return FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: MODEL, delegate },
    runningMode: 'VIDEO',
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
}

/**
 * @returns {Promise<{ video: HTMLVideoElement,
 *   detect(nowMs:number): GazeFrame, setBase(base:{aperture:{L:number,R:number}}|null): void, stop(): void }>}
 * GazeFrame = { t, fresh, ageMs, face|null, landmarks|null, quality:{ reason, eyes:{L,R} } }
 *   - fresh: 이번 호출에서 새 영상 프레임을 분석했는지 (같은 프레임을 다시 세지 않기 위해)
 *   - quality.reason: null | 'no-face' | 'stale'(영상 정지) | 'no-video' | 'detect-error'
 * 실패하면 'denied' | 'nodevice' | 'busy' | 'error' | 'model' 로 reject
 */
export async function initGaze({ deviceId } = {}) {
  let stream;
  try {
    const video = { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' };
    if (deviceId) video.deviceId = { ideal: deviceId };
    stream = await navigator.mediaDevices.getUserMedia({ video });
  } catch (err) {
    const r = mediaErrorReason(err);
    throw r;
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  try { await video.play(); } catch { stream.getTracks().forEach(t => t.stop()); throw 'error'; }

  let landmarker;
  try {
    landmarker = await createLandmarker('GPU');
  } catch {
    try { landmarker = await createLandmarker('CPU'); } catch {
      stream.getTracks().forEach((t) => t.stop());
      throw 'model';
    }
  }

  // 첫 추론은 모델 그래프를 처음 준비하느라 수 초(실측 약 8초) 걸립니다. 정면 보정 5초를 잡아먹지 않도록
  // '장치 켜는 중' 단계에서 한 번 미리 돌려 둡니다. 실패해도 이후 detect()가 다시 시도하므로 무시합니다.
  let lastTs = 0;
  try {
    if (video.readyState < 2) await Promise.race([new Promise((ok) => video.addEventListener('loadeddata', ok, { once: true })), new Promise((ok) => setTimeout(ok, 2000))]);
    if (video.readyState >= 2) { lastTs = performance.now(); landmarker.detectForVideo(video, lastTs); }
  } catch { /* 미리 돌리기 실패는 무시 */ }

  let base = null;
  const builder = createGazeFrameBuilder(() => base);
  let lastVideoTime = -1;
  let lastFreshMs = -Infinity;
  let last = builder.build({ landmarks: null, matrix: null, nowMs: 0 });
  const blank = (nowMs, reason) => ({ t: nowMs, fresh: false, ageMs: 0, face: null, landmarks: null, quality: { reason, eyes: { L: 'missing', R: 'missing' } } });

  return {
    video,
    setBase(b) { base = b; builder.reset(); },
    detect(nowMs) {
      if (!stream.getVideoTracks().some(t => t.readyState === 'live' && !t.muted)) { builder.reset(); return blank(nowMs, 'no-video'); }
      if (video.readyState < 2) return blank(nowMs, 'no-video');
      const fr = frameFreshness({ videoTime: video.currentTime, lastVideoTime, nowMs, lastFreshMs });
      if (!fr.fresh) {
        // 같은 프레임: 새 판정 아님. 오래되면 마지막 얼굴을 쓰지 않음
        return fr.stale ? { ...blank(nowMs, 'stale'), ageMs: fr.ageMs } : { ...last, fresh: false, ageMs: fr.ageMs };
      }
      lastVideoTime = video.currentTime;
      lastFreshMs = nowMs;
      const ts = Math.max(nowMs, lastTs + 1);
      lastTs = ts;
      let res;
      try { res = landmarker.detectForVideo(video, ts); } catch (err) {
        console.warn('[gaze] detect failed:', err);
        last = builder.build({ error: true, nowMs });
        return last;
      }
      last = builder.build({
        landmarks: res.faceLandmarks?.[0] ?? null,
        matrix: res.facialTransformationMatrixes?.[0]?.data ?? null,
        blendshapes: res.faceBlendshapes?.[0]?.categories ?? null,
        nowMs, aspect: video.videoWidth / video.videoHeight, imageHeight:video.videoHeight,
      });
      return last;
    },
    stop() {
      stream.getTracks().forEach((t) => t.stop());
      try { landmarker.close(); } catch { /* noop */ }
    },
  };
}
