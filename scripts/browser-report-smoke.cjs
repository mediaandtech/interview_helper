// 리포트 화면(Preact) 회귀: 탭 이동 중 메모 유지 · 인쇄 후 탭/입력 정상 · 더보기 메뉴 키보드 · HTML처럼 보이는 텍스트 · 구간 필터
const {launchBrowser,artifactPath}=require('./browser-support.cjs');
(async()=>{
 const browser=await launchBrowser();
 const errors=[];
 try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  page.on('pageerror',e=>errors.push(e.stack||e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto((process.env.REVIEW_URL||'http://127.0.0.1:8081')+'/?demo=1');
  await page.waitForTimeout(6500);
  await page.locator('#end-answer').click();
  await page.locator('#review-time').waitFor();

  // 메모 탭 입력 → 다른 탭 갔다 와도 유지, 마커 텍스트는 HTML 로 해석되지 않음
  await page.getByRole('tab',{name:'메모'}).click();
  const evil='<img src=x onerror="window.pwned=1">';
  await page.locator('#reflection').fill('메모 유지 확인');
  await page.locator('#next-focus').fill('다음 연습 확인점 유지');
  await page.locator('#review-time').fill('2');
  await page.locator('#marker-note').fill(evil);
  await page.locator('#marker-note').press('Enter');
  await page.getByRole('tab',{name:/구간 탐색/}).click();
  await page.getByRole('tab',{name:'비교 · 기준'}).click();
  await page.getByRole('tab',{name:'메모'}).click();
  if(await page.locator('#reflection').inputValue()!=='메모 유지 확인') throw Error('memo lost when switching tabs');
  if(await page.locator('#next-focus').inputValue()!=='다음 연습 확인점 유지') throw Error('nextFocus lost when switching tabs');
  if(await page.locator('#markers img').count()) throw Error('marker text rendered as HTML');
  if(!(await page.locator('#markers li').first().textContent()).includes(evil)) throw Error('marker text missing');
  if(await page.evaluate(()=>window.pwned)) throw Error('script executed');

  // 녹화 없음 안내와 그래프 기본/상세 전환 확인
  if(!(await page.locator('.rd-video-empty').isVisible())) throw Error('missing recording notice not shown');
  await page.locator('#chart-mode-toggle').click();
  if(await page.locator('#chart-mode-toggle').getAttribute('aria-pressed')!=='true') throw Error('chart detail toggle failed');
  await page.locator('#chart-mode-toggle').click();

  // 탭 키보드: ← → 로 이동
  await page.getByRole('tab',{name:'메모'}).focus();
  await page.keyboard.press('ArrowRight');
  if(await page.getByRole('tab',{name:'비교 · 기준'}).getAttribute('aria-selected')!=='true') throw Error('tab arrow navigation');
  await page.keyboard.press('ArrowLeft');

  // 인쇄 전후: 숨김 탭도 인쇄되고, 인쇄 후 탭 선택과 입력이 그대로
  await page.evaluate(()=>window.dispatchEvent(new Event('beforeprint')));
  await page.emulateMedia({media:'print'});
  const printed=await page.evaluate(()=>[...document.querySelectorAll('#inspector [role=tabpanel]')].every(p=>getComputedStyle(p).display!=='none'));
  await page.emulateMedia({media:'screen'});
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  if(!printed) throw Error('hidden tab panels not printed');
  const visiblePanels=await page.locator('#inspector [role=tabpanel]:visible').count();
  if(visiblePanels!==1) throw Error('after print exactly one tab panel should be visible, got '+visiblePanels);
  await page.locator('#reflection').fill('인쇄 후 입력');
  if(await page.locator('#reflection').inputValue()!=='인쇄 후 입력') throw Error('input broken after print');
  await page.getByRole('tab',{name:/구간 탐색/}).click();
  if(await page.locator('#inspector-panel-moments').isHidden()) throw Error('tabs broken after print');

  // 구간 필터와 선택
  const chips=page.locator('.moment-chip');
  if(await chips.count()) {
   await chips.first().click();
   if(await chips.first().getAttribute('aria-current')!=='true') throw Error('moment selection not marked');
   const filters=page.locator('[data-filter-cat]');
   if(await filters.count()>2) {
    await filters.nth(1).click();
    const cat=await filters.nth(1).getAttribute('data-filter-cat');
    const wrong=await page.locator(`.moment-chip:visible:not([data-cat="${cat}"])`).count();
    if(wrong) throw Error('filter shows other categories');
    await filters.first().click();
   }
  }

  // 더보기 메뉴: 화살표 이동 · Esc 로 닫고 버튼으로 포커스 복귀 · 바깥 클릭 닫힘
  await page.locator('#report-menu > summary').click();
  await page.keyboard.press('ArrowDown');
  const focused=await page.evaluate(()=>document.activeElement?.getAttribute('role'));
  if(focused!=='menuitem') throw Error('menu arrow focus');
  await page.keyboard.press('Escape');
  if(await page.locator('#report-menu').evaluate(el=>el.open)) throw Error('menu did not close on Escape');
  if(!await page.evaluate(()=>document.activeElement?.matches('#report-menu > summary'))) throw Error('focus not returned to menu button');
  await page.locator('#report-menu > summary').click();
  await page.locator('.report-strip h1').click();
  if(await page.locator('#report-menu').evaluate(el=>el.open)) throw Error('menu did not close on outside click');
  // 확인 대화상자가 열린 동안 ←/→ 는 재생 위치를 움직이지 않음
  await page.locator('#review-time').fill('2');
  await page.locator('#report-menu > summary').click();
  await page.locator('#clear-history').click();
  await page.locator('dialog [data-confirm-cancel]').waitFor();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  const pos=await page.locator('#review-time').inputValue();
  await page.keyboard.press('Escape');
  await page.locator('dialog').waitFor({state:'detached'});
  if(Number(pos)!==2) throw Error('arrow keys moved playback behind the dialog: '+pos);
  // 내보낸 JSON 을 두 번 불러와도 기록이 겹치지 않고 각각 전환 가능
  const dl=page.waitForEvent('download');
  await page.locator('#report-menu > summary').click();
  await page.locator('#download-notes').click();
  const demoFile=await (await dl).path();
  const exported=JSON.parse(require('fs').readFileSync(demoFile,'utf8'));
  if(exported.demo!==true || !('testMode' in exported)) throw Error('export must carry demo/testMode flags');
  // 데모 기록을 다시 불러오면 TEST 로 표시되고 실제 기록 보관 목록에는 들어가지 않음
  await page.locator('#report-import-file').setInputFiles(demoFile);
  await page.waitForFunction(()=>app.lastReview?.imported===true);
  if(await page.evaluate(()=>app.reviewSessions.length)!==0) throw Error('re-imported demo counted as a real session');
  // 실제 기록 JSON 은 두 번 불러와도 서로 다른 기록으로 보관
  const file=require('path').join(require('os').tmpdir(),`real-${Date.now()}.json`);
  require('fs').writeFileSync(file,JSON.stringify({...exported,demo:false,testMode:false}));
  for(let i=0;i<2;i++){await page.locator('#report-import-file').setInputFiles(file);await page.waitForFunction(n=>(app.reviewSessions?.length??0)>=n,i+1);}
  const ids=await page.evaluate(()=>app.reviewSessions.map(x=>x.id));
  if(new Set(ids).size!==ids.length) throw Error('duplicate session ids after re-import: '+ids);
  const target=await page.evaluate(()=>app.reviewSessions.find(x=>x!==app.lastReview).id);
  await page.locator('#session-switcher').selectOption(target);
  await page.waitForFunction(id=>app.lastReview?.id===id,target);
  // 시작 시각이 같은 구간이 있어도 누른 항목 하나만 선택
  const same=require('path').join(require('os').tmpdir(),`same-start-${Date.now()}.json`);
  require('fs').writeFileSync(same,JSON.stringify({settings:{question:'동시 구간',rateMin:260,rateMax:320},review:{durationSec:3},
    samples:Array.from({length:30},(_,i)=>({t:i*0.1,frontal:false,dir:'left',speaking:true,deltaDb:0,rate:400}))}));
  await page.locator('#report-import-file').setInputFiles(same);
  await page.waitForFunction(()=>app.lastReview?.settings.question==='동시 구간');
  await page.getByRole('tab',{name:/구간 탐색/}).click();
  const sameStart=page.locator('.moment-chip[data-seek="0"]');
  if(await sameStart.count()<2) throw Error('precondition: expected two intervals starting at 0');
  await sameStart.nth(1).click();
  const current=await page.locator('.moment-chip[aria-current="true"]').count();
  if(current!==1) throw Error('one click selected '+current+' moments');
  if(await sameStart.nth(1).getAttribute('aria-current')!=='true') throw Error('clicked moment not selected');
  await page.screenshot({path:artifactPath('report-after-checks.png')});
  console.log(JSON.stringify({errors,completed:'memo retention across tabs, HTML-safe marker, tab arrows, print panels + recovery, moment select/filter, menu keyboard/escape/outside click, re-import switching'}));
 } finally {await browser.close();}
 if(errors.length)process.exitCode=1;
})().catch(e=>{console.error(e);process.exit(1);});
