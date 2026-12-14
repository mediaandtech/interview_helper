// 준비 화면(Preact) 회귀: 한글 IME 조합 · 권한 거부 · 장치 일부 없음 · 빠른 단계 이동 · 모션 감소.
// 실제 카메라·마이크는 사용하지 않습니다(getUserMedia 를 합성 스트림/거부로 대체).
const {launchBrowser,artifactPath}=require('./browser-support.cjs');
(async()=>{
 const browser=await launchBrowser();
 const errors=[];
 try {
  const ctx=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce'});
  const page=await ctx.newPage();
  page.on('pageerror',e=>errors.push(e.stack||e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.addInitScript(()=>{
   window.mediaMode='deny';
   navigator.mediaDevices.enumerateDevices=async()=>[
    {kind:'videoinput',deviceId:'cam-1',label:'Camera 1'},{kind:'videoinput',deviceId:'cam-2',label:'Camera 2'},
    {kind:'audioinput',deviceId:'mic-1',label:'Mic 1'},{kind:'audioinput',deviceId:'mic-2',label:'Mic 2'}];
   navigator.mediaDevices.getUserMedia=async(c)=>{
    if(window.mediaMode==='deny') throw new DOMException('denied','NotAllowedError');
    if(c.video) throw new DOMException('no camera','NotFoundError');
    const ac=new AudioContext();const osc=ac.createOscillator();const dest=ac.createMediaStreamDestination();
    osc.connect(dest);osc.start();window.synthAudio={ac,stream:dest.stream};return dest.stream;
   };
  });
  await page.goto(process.env.REVIEW_URL||'http://127.0.0.1:8081');

  // 1) 한글 IME 조합: 조합 중 재렌더링이 일어나도 값·커서가 유지되어야 함
  const q=page.locator('#question');
  await q.click();
  const cdp=await ctx.newCDPSession(page);
  for(const [text,commit] of [['ㅈ',false],['지',false],['지원',true],[' ',true],['ㄷ',false],['동',false],['동기',true]]) {
   if(commit) await cdp.send('Input.insertText',{text});
   else await cdp.send('Input.imeSetComposition',{text,selectionStart:text.length,selectionEnd:text.length});
  }
  const ime=await q.evaluate(el=>({value:el.value,caret:el.selectionStart,focused:document.activeElement===el}));
  if(ime.value!=='지원 동기' || ime.caret!==ime.value.length || !ime.focused) throw Error('IME composition broken: '+JSON.stringify(ime));
  await q.press('Home');await q.type('<b>');
  if(await q.inputValue()!=='<b>지원 동기') throw Error('caret moved after re-render');

  // 1-1) 원고 자막: 내용을 모두 지워도 편집 중인 패널이 접히지 않아야 함
  // 처음 방문: 예시 원고가 들어 있고 패널이 펼쳐져 있어야 함
  if(!await page.locator('#script-details').evaluate(el=>el.open)) throw Error('example script panel not open on first visit');
  if(!(await page.locator('#script-text').inputValue()).startsWith('안녕하세요')) throw Error('example script missing');
  await page.locator('#script-text').fill('안녕하세요, 지원자입니다.');
  await page.locator('#script-text').fill('');
  if(!await page.locator('#script-details').evaluate(el=>el.open)) throw Error('script panel collapsed while editing');
  if(!await page.locator('#script-text').isVisible()) throw Error('script textarea hidden while editing');
  // 지운 원고는 새로고침 뒤에도 예시로 되돌아오지 않아야 함
  if(await page.evaluate(()=>localStorage.getItem('interview-studio.script.v1'))!=='') throw Error('cleared script not remembered');

  // 2) 빠른 단계 이동: 마지막 상태로 수렴, 3단계는 준비 전 진입 불가
  for(let i=0;i<6;i++){await page.locator('[data-step-jump="2"]').click();await page.locator('[data-step-jump="1"]').click();}
  await page.locator('[data-step-jump="2"]').click();
  if(await page.locator('[data-panel="2"]').isHidden()) throw Error('step 2 not shown after rapid switching');
  if(await page.locator('[data-panel="1"]').isVisible()) throw Error('two panels visible');
  if(!await page.locator('[data-step-jump="3"]').isDisabled()) throw Error('step 3 should be locked before device check');
  const inline=await page.locator('[data-panel="2"]').evaluate(el=>el.style.transform||el.style.opacity);
  if(inline) throw Error('reduced motion should leave no inline animation styles');

  // 3) 권한 거부: 두 장치 모두 거부 안내, 장치 없이 시작 가능
  await page.locator('#calib-run').click();
  await page.locator('#chip-cam[data-state="off"]').waitFor();
  const denied=await page.locator('[data-step="face"] .hint').textContent();
  if(!denied.includes('자물쇠')) throw Error('denied message missing: '+denied);
  if(await page.locator('[data-step="face"] [role=alert]').count()!==1) throw Error('failure must be announced');
  if((await page.locator('#start-from-step2').textContent()).trim()!=='카메라·마이크 없이 모니터링 시작') throw Error('start label for no devices');
  await page.screenshot({path:artifactPath('setup-denied.png')});

  // 4) 장치 일부 없음: 카메라 없음 + 마이크만 사용
  await page.evaluate(()=>{window.mediaMode='mic-only';});
  await page.locator('#calib-run').click();
  await page.locator('#calib-run:not([aria-busy])').waitFor({timeout:15000});
  await page.locator('#chip-mic:not([data-state="active"])').waitFor();
  const micState=await page.locator('#chip-mic').getAttribute('data-state');
  if(!['ok','warn'].includes(micState)) throw Error('mic should be detected, got '+micState);
  if(await page.locator('#chip-cam').getAttribute('data-state')!=='off') throw Error('camera should be off');
  const nodev=await page.locator('[data-step="face"] .hint').textContent();
  if(!nodev.includes('장치를 찾을 수 없어요')) throw Error('no-device message missing: '+nodev);

  // 5) 입력값이 장치 확인 뒤에도 유지되고, 다이얼로그는 닫으면 연 버튼으로 포커스 복원
  await page.locator('#step-back-2').click();
  if(await q.inputValue()!=='<b>지원 동기') throw Error('question lost across steps');
  await page.locator('#open-settings').click();
  await page.locator('#setup-settings-modal').evaluate(el=>{if(!el.open)throw Error('settings not open');});
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>document.activeElement?.id==='open-settings');

  // 6) 이탈 시 합성 마이크 정리
  await page.evaluate(()=>app.go('gazetest'));
  await page.waitForTimeout(100);
  const tracks=await page.evaluate(()=>window.synthAudio?.stream.getTracks().map(t=>t.readyState));
  if(tracks && tracks.some(s=>s!=='ended')) throw Error('mic track leaked after leaving setup: '+tracks);
  // 7) 시선 점검은 준비에서 고른 카메라로 측정
  await page.evaluate(()=>{window.gazeCalls=[];app.services.initGaze=async(o)=>{window.gazeCalls.push(o??null);throw 'nodevice';};app.settings={...(app.settings||{}),camDeviceId:'cam-2'};});
  await page.locator('#gt-start').click();
  await page.waitForFunction(()=>window.gazeCalls.length===1);
  const gazeDevice=await page.evaluate(()=>window.gazeCalls[0]?.deviceId);
  if(gazeDevice!=='cam-2') throw Error('gaze check ignored the selected camera: '+gazeDevice);
  // 8) 장치 선택은 시선 점검에 다녀와도 유지
  await page.evaluate(()=>app.go('setup'));
  await page.locator('#step-next-1').click();
  await page.locator('#calib-run').click();
  await page.locator('#calib-run:not([aria-busy])').waitFor({timeout:15000});
  // 실제 사용 중인 장치를 알 수 없으면 목록의 첫 장치를 선택된 것처럼 보이지 않아야 하고, 보이는 장치를 고르면 전환되어야 함
  const shownBefore=await page.locator('#select-mic').evaluate(el=>el.selectedIndex>=0?el.options[el.selectedIndex].text:'(선택 없음)');
  if(shownBefore!=='현재 기본 장치') throw Error('select pretends the first device is in use: '+shownBefore);
  await page.locator('#select-mic').selectOption('mic-1');
  await page.locator('#calib-run:not([aria-busy])').waitFor({timeout:15000});
  if(await page.locator('#select-mic').inputValue()!=='mic-1') throw Error('choosing the listed first device did nothing');
  await page.locator('#select-mic').selectOption('mic-2');
  await page.locator('#calib-run:not([aria-busy])').waitFor({timeout:15000});
  await page.locator('#gaze-test').click();
  await page.locator('#gt-start').waitFor();
  const kept=await page.evaluate(()=>app.settings?.micDeviceId);
  if(kept!=='mic-2') throw Error('mic choice dropped when visiting gaze check: '+kept);
  await page.locator('#gt-exit').click();
  await page.locator('#step-next-1').click();
  const shown=await page.locator('#select-mic').inputValue().catch(()=>null);
  if(shown!=='mic-2') throw Error('mic select reset after returning: '+shown);
  console.log(JSON.stringify({errors,completed:'IME composition, caret, rapid step switching, reduced motion, permission denied, mic-only, input retention, dialog focus restore, track cleanup, gaze check camera, device choice kept across gaze check'}));
 } finally {await browser.close();}
 if(errors.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exit(1);});
