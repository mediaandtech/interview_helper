// Synthetic eye features only; never requests access to the user's camera or microphone.
const {launchBrowser,artifactPath}=require('./browser-support.cjs');
(async()=>{
 const browser=await launchBrowser();
 try {
  const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
  page.on('pageerror',e=>errors.push(e.stack||e.message));
  page.on('console',m=>{if(m.type()==='warning' && m.text().includes('frame skipped'))errors.push(m.text());});
  const openSettings = async () => {
    const dlg = page.locator('#setup-settings-modal');
    if (!await dlg.evaluate(el => el.open)) await page.locator('#open-settings').click();
  };
  const closeSettings = async () => {
    const dlg = page.locator('#setup-settings-modal');
    if (await dlg.evaluate(el => el.open)) await dlg.locator('[data-close-dialog]').first().click();
  };
  // 앱의 센서 서비스 계약(app.services.initGaze)을 합성 시선 센서로 교체합니다.
  await page.addInitScript(()=>{
   navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('Synthetic test: devices disabled','NotAllowedError'));
   window.gazeTest={closed:false,frozen:false,bad:false,stops:0,liveTarget:'lens'};
   const TARGET_POS={
    lens:[0.5,-0.05], center:[0.5,0.5],
    'top-left':[0.08,0.1], up:[0.5,0.1], 'top-right':[0.92,0.1],
    left:[0.06,0.5], right:[0.94,0.5],
    'bottom-left':[0.08,0.9], down:[0.5,0.9], 'bottom-right':[0.92,0.9],
    'val-tl':[0.26,0.28], 'val-tr':[0.74,0.28], 'val-bc':[0.5,0.76],
   };
   window.makeTestGaze=()=>{
    let last=-1,base=null,stopped=false;
    return {video:null,setBase(b){base=b;},stop(){if(!stopped)window.gazeTest.stops++;stopped=true;},detect(now){
     const ctl=window.gazeTest;
     if(ctl.frozen)return {fresh:false,face:null,landmarks:null,quality:{reason:'stale'}};
     const dialogTarget=document.querySelector('.precise-dialog')?.dataset.target;
     const target=ctl.bad?'lens':(dialogTarget||ctl.liveTarget||'lens');
     const pos=TARGET_POS[target]||TARGET_POS.lens;
     const ix=(pos[0]-0.5)*0.24, iy=(pos[1]-0.5)*0.16;
     const blend={
      left:Math.max(0,-(pos[0]-0.5)*1.2),
      right:Math.max(0,(pos[0]-0.5)*1.2),
      up:Math.max(0,-(pos[1]-0.5)*1.1),
      down:Math.max(0,(pos[1]-0.5)*1.3),
      blink:ctl.closed?.95:0,
     };
     const eye=()=>({state:ctl.closed?'closed':'ok',aperture:ctl.closed?.02:.3,width:.06,iris:{x:ix,y:iy},blend});
     const n=Math.floor(now/33),fresh=n!==last;last=n;
     return {t:now,fresh,face:{yaw:0,pitch:0,size:.16,eye:blend,eyes:{L:eye(),R:eye()}},landmarks:null,quality:{reason:null}};
    }};
   };
  });
  await page.goto(process.env.REVIEW_URL||'http://127.0.0.1:8081');
  await page.waitForFunction(()=>!!window.app?.services);
  await page.evaluate(()=>{window.app.services.initGaze=async()=>window.makeTestGaze();});
  // 1단계: 연습 설정
  await page.locator('#question').fill('시선 인식 복기');
  await page.locator('#focus-mode').uncheck();
  await page.locator('#step-next-1').click();
  // 2단계: 장치 확인
  await page.locator('#calib-run').click();
  await page.waitForFunction(()=>!document.querySelector('#step-next-2').hidden);
  await page.locator('#step-next-2').click();
  // 3단계: 시선 개인화 & 시작 (모달 없이 바로 보정 및 미니맵 확인!)
  await page.locator('#precise-run').click();await page.locator('.precise-dialog').waitFor();
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('.precise-dialog'));
  if(!await page.locator('#precise-status').textContent().then(t=>t.includes('취소')))throw Error('cancel missing');
  await page.locator('#precise-run').click();
  await page.waitForFunction(()=>document.querySelector('.precise-dialog')?.dataset.target==='right',{},{timeout:20000});
  await page.waitForTimeout(900);
  await page.screenshot({path:artifactPath('studio-calib-right.png')});
  await page.waitForFunction(()=>!document.querySelector('.precise-dialog'),{},{timeout:35000});
  if(await page.locator('#precise-clear').isDisabled())throw Error('precise calibration not applied: '+await page.locator('#precise-status').textContent());
  const preciseStatusText = await page.locator('#precise-status').textContent();
  if(!preciseStatusText.includes('검증 오차'))throw Error('validation accuracy missing from status: '+preciseStatusText);
  if(await page.locator('#setup-gaze-verify').isHidden())throw Error('live verification mini-map hidden after personalization');
  await page.screenshot({path:artifactPath('studio-step3-personalize.png')});
  // Indistinguishable targets must not replace a usable previous model.
  await page.evaluate(()=>gazeTest.bad=true);await page.locator('#precise-run').click();
  await page.waitForFunction(()=>!document.querySelector('.precise-dialog'),{},{timeout:35000});
  if(!await page.locator('#precise-status').textContent().then(t=>t.includes('부족')))throw Error('weak calibration called successful');
  await page.evaluate(()=>gazeTest.bad=false);
  await openSettings();
  await page.locator('#eye-method').selectOption('iris');
  await closeSettings();
  await page.locator('#start').click();
  await page.waitForTimeout(3500);
  if(await page.locator('#mini-gaze-map').isHidden())throw Error('live mini gaze map missing during practice');
  await page.evaluate(()=>gazeTest.liveTarget='bottom-right');await page.waitForTimeout(700);
  const liveZoneText = await page.locator('#mini-gaze-zone').textContent();
  if(!liveZoneText.includes('우하단'))throw Error('personalized live zone not tracked: '+liveZoneText);
  await page.evaluate(()=>gazeTest.liveTarget='lens');await page.waitForTimeout(400);
  await page.evaluate(()=>gazeTest.closed=true);await page.waitForTimeout(1300);
  if(!await page.locator('#pill-text').textContent().then(t=>t.includes('눈 감김')))throw Error('blink not excluded');
  await page.evaluate(()=>{gazeTest.closed=false;gazeTest.frozen=true;});await page.waitForTimeout(1100);
  if(!await page.locator('#pill-text').textContent().then(t=>t.includes('영상 정지')))throw Error('stale frame not excluded');
  await page.evaluate(()=>gazeTest.frozen=false);await page.waitForTimeout(500);
  await page.locator('#end-answer').click();await page.locator('#review-time').waitFor();
  const review=await page.evaluate(()=>({r:app.lastReview.review,c:app.lastReview.settings.calib,method:app.lastReview.settings.eyeMethod}));
  if(review.c.kind!=='precise'||review.method!=='iris'||!review.c.screenModel?.usable)throw Error('calibration/screenModel lost before practice');
  if(!review.r.gazeReasons['eyes-closed']||!review.r.gazeReasons.stale)throw Error('excluded intervals missing from review');
  if(!review.r.gazeZones?.length)throw Error('gaze zone breakdown missing from review');
  if(review.r.gazeUnknownSec<2)throw Error('invalid time counted as frontal');
  if(await page.locator('.zone-breakdown').count()!==1)throw Error('zone breakdown UI missing in report');
  await page.screenshot({path:artifactPath('speechboard-gaze-review.png')});
  await page.setViewportSize({width:375,height:812});
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('mobile review overflow');
  await page.screenshot({path:artifactPath('speechboard-gaze-mobile.png'),fullPage:true});
  await page.setViewportSize({width:1280,height:800});await page.locator('#retry').click();
  // 같은 조건으로 다시 하기 → 바로 2단계(장치 확인)로 진입!
  await page.locator('#calib-run').click();await page.waitForFunction(()=>!document.querySelector('#step-next-2').hidden);
  if(!await page.locator('#precise-status').textContent().then(t=>t.includes('유지')))throw Error('compatible saved calibration lost');
  await page.locator('#gaze-test').click();await page.locator('#gt-start').click();
  await page.waitForFunction(()=>!document.querySelector('#gt-skip').hidden);
  await page.waitForTimeout(5200);
  for(let i=0;i<20;i++) {if(!await page.locator('#gt-skip').isVisible())break;await page.locator('#gt-skip').click();}
  await page.locator('#gt-use-iris').waitFor();
  if(await page.locator('#gt-result').textContent().then(t=>t.includes('통과')))throw Error('verdict shown');
  await page.locator('#gt-use-blend').click();
  if(await page.evaluate(()=>app.settings.eyeMethod)!=='blendshape')throw Error('manual method selection lost');
  await page.screenshot({path:artifactPath('speechboard-gaze-check.png')});
  await page.locator('#gt-exit').click();
  await page.locator('#step-next-1').click();
  await page.locator('#calib-run').click();await page.waitForFunction(()=>!document.querySelector('#step-next-2').hidden);
  await page.locator('#step-next-2').click();
  await page.locator('#precise-run').click();await page.locator('.precise-dialog').waitFor();
  await page.evaluate(()=>app.go('setup'));await page.waitForFunction(()=>!document.querySelector('.precise-dialog'));
  if(!await page.evaluate(()=>gazeTest.stops>=3))throw Error('sensor lifecycle cleanup missing');
  console.log(JSON.stringify({errors,completed:'3-step setup wizard, 10-point personalization, 3-point validation, step3 live mini map, bottom-right zone tracking, weak rejection, iris practice, blink/stale exclusion, report zone breakdown, mobile, retry-to-step2, saved calibration, independent method check, exit cleanup'}));
  if(errors.length)process.exitCode=1;
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
