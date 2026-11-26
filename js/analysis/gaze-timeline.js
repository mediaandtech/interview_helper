// 다음 표본까지의 실제 시간으로 집계하고 긴 영상·기록 공백은 보간하지 않습니다.
import { SCREEN_ZONE_LABELS } from './gaze-screen-model.js';

export const MAX_HOLD_SEC = 0.15;
export function timedSlices(observations, durationSec, hold = MAX_HOLD_SEC) {
  const out=[];
  for(let i=0;i<observations.length;i++) {
    const s=observations[i], next=observations[i+1]?.t??durationSec;
    const start=Math.max(0,s.t), end=Math.min(durationSec,next,s.t+hold);
    if(Number.isFinite(start) && end>start) out.push({...s,start,end,weight:end-start});
  }
  return out;
}
export function gazeObservations(samples) {
  return samples.some(s=>Array.isArray(s.gazeFrames)) ? samples.flatMap(s=>s.gazeFrames??[]) : samples;
}
export function summarizeGaze(samples,durationSec) {
  const observations=gazeObservations(samples);
  const slices=timedSlices(observations,durationSec);
  const known=slices.filter(s=>s.frontal!=null);
  const total=known.reduce((a,s)=>a+s.weight,0);
  const frontal=known.filter(s=>s.frontal).reduce((a,s)=>a+s.weight,0);
  const reasons={};
  const zoneSec={};
  let zoneTotal=0, irisDistSum=0, irisDistWeight=0;
  for(const s of slices) {
    if(s.gazeReason) reasons[s.gazeReason]=(reasons[s.gazeReason]??0)+s.weight;
    if(s.screen?.zone && s.screen.zone!=='unknown') {
      zoneSec[s.screen.zone]=(zoneSec[s.screen.zone]??0)+s.weight;
      zoneTotal+=s.weight;
    }
    if(s.irisDist!=null && Number.isFinite(s.irisDist)) {
      irisDistSum+=s.irisDist*s.weight;
      irisDistWeight+=s.weight;
    }
  }
  const zones=Object.entries(zoneSec)
    .map(([zone,sec])=>({zone,label:SCREEN_ZONE_LABELS[zone]??zone,sec,pct:zoneTotal?100*sec/zoneTotal:0}))
    .sort((a,b)=>b.sec-a.sec);
  const compared=slices.filter(s=>s.blend?.frontal!=null && s.iris?.frontal!=null);
  const comparedSec=compared.reduce((a,s)=>a+s.weight,0);
  const agreeSec=compared.filter(s=>s.blend.dir===s.iris.dir).reduce((a,s)=>a+s.weight,0);
  return {slices, frontalPct:total?100*frontal/total:null,validSec:total,unknownSec:Math.max(0,durationSec-total),reasons,
    zones, avgIrisDist:irisDistWeight?irisDistSum/irisDistWeight:null,
    comparison:{seconds:comparedSec,agreementPct:comparedSec?100*agreeSec/comparedSec:null}};
}
