// 실시간 모니터링(Preact) 회귀: 반복 진입·종료 자원 정리 · 재렌더링으로 녹화가 재시작되지 않음 · Esc 동작 ·
// 목표 초과 시 자동 종료 없음 · 녹화 실패 · 오디오 전용 · 데모→실제 장치 전환. 실제 장치는 사용하지 않습니다.
const {launchBrowser,artifactPath}=require('./browser-support.cjs');
(async()=>{
 const browser=await launchBrowser();
 const errors=[];
 try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  page.on('pageerror',e=>errors.push(e.stack||e.message));
  page.on('console',m=>{if(m.type()==='error'||(m.type()==='warning'&&m.text().includes('frame skipped')))errors.push(m.text());});
  await page.addInitScript(()=>{
   // 리스너·RAF·MediaRecorder 사용량 계측
   const listeners=window.__listeners={keydown:0,resize:0};
   const add=window.addEventListener.bind(window),remove=window.removeEventListener.bind(window);
   window.addEventListener=(type,fn,opts)=>{if(type in listeners)listeners[type]++;return add(type,fn,opts);};
   window.removeEventListener=(type,fn,opts)=>{if(type in listeners)listeners[type]--;return remove(type,fn,opts);};
   const raf=window.requestAnimationFrame.bind(window);
   window.__rafCalls=0;window.requestAnimationFrame=(cb)=>{window.__rafCalls++;return raf(cb);};
   window.__recorders=0;window.__recorderFail=false;
   const Real=window.MediaRecorder;
   window.MediaRecorder=class extends Real{constructor(...a){if(window.__recorderFail)throw new Error('synthetic failure');super(...a);window.__recorders++;}};
   window.makeSensors=({video=true,audio=true}={})=>{
    const out={};window.__tracks=[];
    if(video){const c=document.createElement('canvas');c.width=160;c.height=120;c.getContext('2d').fillRect(0,0,160,120);const s=c.captureStream(10);const v=document.createElement('video');v.muted=true;v.srcObject=s;v.play();window.__tracks.push(...s.getTracks());
     out.gaze={video:v,detect:()=>({face:{yaw:0,pitch:0,eye:{}},landmarks:null}),stop(){s.getTracks().forEach(t=>t.stop());}};}
    if(audio){const ac=new AudioContext();const o=ac.createOscillator();const d=ac.createMediaStreamDestination();o.connect(d);o.start();window.__tracks.push(...d.stream.getTracks());
     out.audio={stream:d.stream,read:()=>({db:-25,speaking:true,hz:180}),stop(){d.stream.getTracks().forEach(t=>t.stop());ac.close();}};}
    return out;
   };
   window.startPractice=(opts={},extra={})=>{
    app.go('setup');
    app.sensors={audio:null,gaze:null,...makeSensors(opts)};
    app.settings={presetKey:'interview',question:'반복 점검',durationSec:60,rateMin:260,rateMax:320,focusMode:false,recordAnswer:true,calib:{baseDb:-25,baseHz:180,yaw0:0,pitch0:0,eye0:{}},...extra};
    app.go('practice');
   };
  });
  await page.goto(process.env.REVIEW_URL||'http://127.0.0.1:8081');
  await page.locator('#question').waitFor();
  const baseline=await page.evaluate(()=>({...window.__listeners,canvases:document.querySelectorAll('canvas').length}));

  // 1) 반복 진입·종료 10회 (카운트다운 중 Esc 종료 → 리포트 → 준비)
  for(let i=0;i<10;i++){
   await page.evaluate(()=>startPractice({},{recordAnswer:false}));
   await page.locator('#countdown').waitFor();
   await page.keyboard.press('Escape');
   await page.locator('#review-time').waitFor();
   await page.evaluate(()=>app.go('setup'));
  }
  await page.waitForTimeout(300);
  const after=await page.evaluate(()=>({...window.__listeners,canvases:document.querySelectorAll('canvas').length,live:window.__tracks.filter(t=>t.readyState==='live').length}));
  if(after.keydown!==baseline.keydown) throw Error(`keydown listeners leaked: ${baseline.keydown} → ${after.keydown}`);
  if(after.canvases!==baseline.canvases) throw Error(`p5 canvases leaked: ${baseline.canvases} → ${after.canvases}`);
  if(after.live) throw Error('sensor tracks left open after exit');
  const rafRate=async()=>{const a=await page.evaluate(()=>window.__rafCalls);await page.waitForTimeout(500);return (await page.evaluate(()=>window.__rafCalls))-a;};
  const rafSetup=await rafRate();
  await page.evaluate(()=>{startPractice({},{recordAnswer:false});});await page.keyboard.press('Escape');await page.locator('#review-time').waitFor();
  await page.evaluate(()=>app.go('setup'));
  const rafSetupAgain=await rafRate();
  if(rafSetupAgain>rafSetup*1.5+10) throw Error(`RAF loops accumulate: ${rafSetup} → ${rafSetupAgain} per 500ms`);

  // 2) 녹화 시작 후 측정값 토글·원고 자막 넘기기를 반복해도 녹화·카메라 재시작 없음
  await page.evaluate(()=>{window.__recorders=0;startPractice({},{script:'첫 번째 줄을 읽습니다.\n두 번째 줄을 읽습니다.',scriptFollow:false});});
  await page.locator('#rec-badge').waitFor({state:'visible',timeout:6000});
  for(let i=0;i<6;i++){await page.locator('#toggle-metrics').click();await page.keyboard.press(i%2?'ArrowLeft':'ArrowRight');}
  const rec=await page.evaluate(()=>({recorders:window.__recorders,canvases:document.querySelectorAll('#cam canvas').length}));
  if(rec.recorders!==1) throw Error('recording restarted by re-render: '+rec.recorders);
  if(rec.canvases!==1) throw Error('camera canvas recreated: '+rec.canvases);
  // 3) Esc 한 번은 안내만, 두 번째에 종료
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  if(!await page.locator('#end-answer').isVisible()) throw Error('single Esc must not end live monitoring');
  await page.keyboard.press('Escape');
  await page.locator('#answer-player').waitFor();

  // 4) 목표 시간을 넘어도 자동 종료하지 않음 (설정 1초)
  await page.evaluate(()=>startPractice({},{durationSec:1,recordAnswer:false}));
  await page.waitForFunction(()=>document.querySelector('#t-time')?.textContent==='설정 시간 이후',null,{timeout:8000});
  await page.waitForTimeout(800);
  if(!await page.locator('#end-answer').isVisible()) throw Error('monitoring ended automatically after target');
  await page.locator('#end-answer').click();await page.locator('#review-time').waitFor();

  // 5) 녹화 실패: 측정은 계속, 상태 문구 안내
  await page.evaluate(()=>{window.__recorderFail=true;startPractice();});
  await page.waitForFunction(()=>(document.querySelector('#v-time')?.textContent??'').includes('00:5'),null,{timeout:8000});
  const failState=await page.evaluate(()=>({badge:!document.querySelector('#rec-badge')||document.querySelector('#rec-badge').hidden,status:document.querySelector('#record-state').textContent}));
  if(!failState.badge) throw Error('REC badge shown although recording failed');
  if(!failState.status.includes('녹화를 시작하지 못했습니다')) throw Error('recording failure not announced: '+failState.status);
  await page.locator('#end-answer').click();await page.locator('#review-time').waitFor();
  await page.evaluate(()=>{window.__recorderFail=false;});

  // 6) 오디오 전용: 녹음 중으로 안내
  await page.evaluate(()=>startPractice({video:false}));
  await page.waitForFunction(()=>(document.querySelector('#record-state')?.textContent??'').startsWith('녹음 중'),null,{timeout:6000});
  await page.screenshot({path:artifactPath('practice-audio-only.png')});
  await page.locator('#end-answer').click();await page.locator('#review-time').waitFor();

  // 7) 데모 → 실제 카메라 전환
  await page.goto((process.env.REVIEW_URL||'http://127.0.0.1:8081')+'/?demo=1');
  await page.locator('#real-camera').click();
  await page.locator('#question').waitFor();
  if(page.url().includes('demo')) throw Error('demo flag kept after switching to real camera');
  if(await page.evaluate(()=>app.testMode||app.demo)) throw Error('test/demo mode kept');
  console.log(JSON.stringify({errors,rafSetup,rafSetupAgain,completed:'10x enter/exit cleanup (listeners, canvases, tracks, RAF), no recording/camera restart on re-render, Esc countdown/live, no auto-stop past target, recording failure, audio-only, demo→real camera'}));
 } finally {await browser.close();}
 if(errors.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exit(1);});
