const {launchBrowser,artifactPath}=require('./browser-support.cjs');
(async () => {
 const browser = await launchBrowser();
 const page = await browser.newPage({viewport:{width:1280,height:800}});
 const errors=[]; page.on('pageerror',e=>errors.push(e.stack || e.message)); page.on('console',msg=>{if(msg.type()==='warning' && msg.text().includes('frame skipped')) errors.push(msg.text());});
 const openMenu = async () => { const m=page.locator('#report-menu'); if(!await m.evaluate(el=>el.open)) await m.locator('> summary').click(); };
 await page.goto(process.env.REVIEW_URL || 'http://127.0.0.1:8081');
 await page.locator('#question').fill('지원 동기 <script> test');
 await page.screenshot({path:artifactPath('studio-step1-config.png')});
 if(await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight+2)) throw Error('desktop setup step 1 should fit without page scroll');
 await page.locator('#step-next-1').click();
 await page.locator('#setup-preview').waitFor();
 await page.screenshot({path:artifactPath('studio-step2-device.png')});
 if(await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight+2)) throw Error('desktop setup step 2 should fit without page scroll');
 await page.locator('#demo-start').click();
 await page.waitForTimeout(4200);
 await page.screenshot({path:artifactPath('studio-practice-desktop.png')});
 if(await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight+2)) throw Error('desktop practice should fit without page scroll');
 await page.locator('#toggle-metrics').click();
 await page.waitForTimeout(800);
 await page.screenshot({path:artifactPath('studio-practice-focus.png')});
 await page.getByRole('button',{name:'모니터링 끝내기 (Esc)'}).click();
 { const body=await page.locator('body').textContent(); if(!body.includes('발화 중 음량이 달라진 폭') || body.includes('흔들린')) throw Error('volume spread copy must stay neutral'); }
 await page.screenshot({path:artifactPath('studio-report-desktop.png')});
 if(await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight+2)) throw Error('desktop report should fit without page scroll');
 await page.getByRole('tab',{name:'메모'}).click();
 await page.getByRole('tab',{name:'전체 메모'}).click();
 await page.locator('#reflection').fill('핵심을 먼저 말해 보기');
 await page.locator('#review-time').fill('1.5');
 await page.getByRole('tab',{name:'현재 위치'}).click();
 await page.locator('#marker-note').fill('이 위치 다시 듣기');
 await page.locator('#add-marker').click();
 await page.screenshot({path:artifactPath('speechboard-review.png'),fullPage:true});
 if(await page.locator('#markers li').count()!==1) throw Error('marker missing');
 if(await page.evaluate(()=>app.reviewSessions.length)!==0) throw Error('demo polluted history');
 await page.locator('#retry').click();
 // 같은 조건으로 다시 하기 → 2단계(장치 확인)로 바로 진입, 1단계 입력값은 유지
 if(await page.locator('#question').inputValue()!=='지원 동기 <script> test') throw Error('question not preserved');
 await page.locator('#step-back-2').click();
 await page.setViewportSize({width:375,height:812});
 await page.screenshot({path:artifactPath('speechboard-setup-mobile.png'),fullPage:true});
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error('mobile setup overflow');
 await page.setViewportSize({width:320,height:812});
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error('narrow mobile setup overflow');
 await page.setViewportSize({width:375,height:812});
 await page.locator('#demo-start').click();
 await page.getByRole('button',{name:'모니터링 끝내기 (Esc)'}).click();
 await page.locator('#review-time').waitFor();
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error('mobile report overflow');
 await page.screenshot({path:artifactPath('speechboard-review-mobile.png'),fullPage:true});
 // Exercise native MediaRecorder with synthetic media; never access the user's devices.
 await page.setViewportSize({width:1280,height:800});
 async function syntheticAnswer(question='동일 질문') {
   await page.evaluate(async (question) => {
     app.go('setup');
     const canvas=document.createElement('canvas'); canvas.width=320;canvas.height=240;
     const ctx=canvas.getContext('2d'); ctx.fillStyle='steelblue';ctx.fillRect(0,0,320,240);
     const stream=canvas.captureStream(10);
     const audioCtx=new AudioContext(); await audioCtx.resume();
     const oscillator=audioCtx.createOscillator(), destination=audioCtx.createMediaStreamDestination();
     oscillator.connect(destination);oscillator.start();
     const video=document.createElement('video');video.muted=true;video.srcObject=stream;await video.play();
     window.testTracks=[...stream.getTracks(),...destination.stream.getTracks()];
     app.sensors={
       audio:{stream:destination.stream,read:()=>({db:-25,speaking:true,hz:180}),stop(){destination.stream.getTracks().forEach(t=>t.stop());audioCtx.close();}},
       gaze:{video,detect:()=>({face:{yaw:0,pitch:0,eye:{}},landmarks:null}),stop(){stream.getTracks().forEach(t=>t.stop());}},
     };
     app.settings={presetKey:'interview',question,durationSec:60,rateMin:260,rateMax:320,focusMode:true,recordAnswer:true,calib:{baseDb:-25,baseHz:180,yaw0:0,pitch0:0,eye0:{}}};
     app.go('practice');
   }, question);
   await page.waitForTimeout(4700);
   await page.getByRole('button',{name:'모니터링 끝내기 (Esc)'}).click();
   await page.locator('#answer-player').waitFor();
   await page.waitForFunction(()=>document.querySelector('#answer-player')?.readyState>=2);
   if(!await page.evaluate(()=>testTracks.every(t=>t.readyState==='ended'))) throw Error('device tracks leaked');
 }
 await syntheticAnswer();
 await page.getByRole('tab',{name:'메모'}).click();
 await page.getByRole('tab',{name:'전체 메모'}).click();
 await page.locator('#reflection').fill('첫 번째 답변 메모');
 await page.locator('#review-time').fill('0.5');
 await page.waitForFunction(()=>Math.abs(document.querySelector('#answer-player').currentTime-.5)<.15);
 const downloadPromise=page.waitForEvent('download');
 await openMenu();
 await page.locator('#download-media').click();
 const download=await downloadPromise;
 if(!download.suggestedFilename().startsWith('answer-')) throw Error('download missing');
 await syntheticAnswer();
 await page.getByRole('tab',{name:'비교 · 기준'}).click();
 await page.locator('#previous-answer').selectOption({index:1});
 await page.locator('#previous-player').waitFor();
 if(!await page.locator('#comparison-content').textContent().then(t=>t.includes('첫 번째 답변 메모'))) throw Error('comparison note missing');
 if(await page.evaluate(()=>app.reviewSessions.length)!==2) throw Error('real history missing');
 await page.getByRole('tab',{name:'메모'}).click();
 await page.getByRole('tab',{name:'전체 메모'}).click();
 await page.locator('#reflection').fill('두 번째 답변 메모');
 await openMenu();
 await page.locator('#delete-media').click();
 if(await page.locator('#answer-player').count()) throw Error('deleted media still present');
 await page.getByRole('tab',{name:'메모'}).click();
 await page.getByRole('tab',{name:'전체 메모'}).click();
 if(await page.locator('#reflection').inputValue()!=='두 번째 답변 메모') throw Error('note lost after media deletion');
 await openMenu();
 await page.locator('#clear-history').click();
 if(await page.evaluate(()=>app.reviewSessions.length)!==0) throw Error('clear history failed');
 await syntheticAnswer('');
 await page.getByRole('tab',{name:'비교 · 기준'}).click();
 if(!await page.locator('#comparison-content').textContent().then(t=>t.includes('제목을 넣고 시작하면'))) throw Error('empty label comparison hint missing');
 await openMenu();
 await page.locator('#clear-history').click();
 // Late media permissions must not overwrite a demo that has already started.
 await page.evaluate(() => {
   window.originalGetUserMedia=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
   const ctx=new AudioContext(), dest=ctx.createMediaStreamDestination();
   window.delayedTrack=dest.stream.getAudioTracks()[0]; window.delayedCtx=ctx;
   navigator.mediaDevices.getUserMedia=constraints=>constraints.audio ? new Promise(resolve=>{window.resolveAudio=()=>resolve(dest.stream);}) : Promise.reject(new DOMException('no camera','NotFoundError'));
 });
 await page.locator('#step-next-1').click();
 await page.locator('#calib-run').click();
 await page.waitForFunction(()=>!!window.resolveAudio);
 await page.locator('#demo-start').click();
 await page.evaluate(()=>window.resolveAudio());
 await page.waitForTimeout(500);
 if(!await page.evaluate(()=>app.sensors.audio.demo && delayedTrack.readyState==='ended')) throw Error('late initialization overwrote demo or leaked track');
 await page.evaluate(()=>{navigator.mediaDevices.getUserMedia=originalGetUserMedia;delayedCtx.close();});
 console.log(JSON.stringify({errors,completed:'3-step setup wizard, demo, empty review, markers, settings, mobile, native recording, seek, download, comparison, delete, stale initialization'}));
 await browser.close();
 if(errors.length) process.exitCode=1;
})().catch(e=>{console.error(e);process.exit(1);});
