// 성능 비교용 측정(수동 실행): 데모 모니터링 중 long task·프레임 간격, 반복 진입 후 JS 힙 변화를 기록합니다.
// 사용: PERF_URL=http://127.0.0.1:5500 node scripts/perf-probe.cjs   (같은 기기에서 변경 전후 빌드를 각각 측정)
const {launchBrowser}=require('./browser-support.cjs');
(async()=>{
 const base=process.env.PERF_URL||'http://127.0.0.1:5500';
 const browser=await launchBrowser();
 try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  await page.addInitScript(()=>{
   window.__long=[];
   new PerformanceObserver(l=>{for(const e of l.getEntries())window.__long.push(e.duration);}).observe({type:'longtask',buffered:true});
  });
  await page.goto(base+'/?demo=1');
  await page.waitForTimeout(4000); // 카운트다운 종료
  const live=await page.evaluate(()=>new Promise(resolve=>{
   window.__long.length=0;const gaps=[];let last=performance.now();const end=last+8000;
   const f=(now)=>{gaps.push(now-last);last=now;if(now<end)requestAnimationFrame(f);else{
    gaps.sort((a,b)=>a-b);const q=p=>gaps[Math.min(gaps.length-1,Math.floor(gaps.length*p))];
    resolve({frames:gaps.length,p50:+q(.5).toFixed(2),p95:+q(.95).toFixed(2),max:+gaps.at(-1).toFixed(1),longTasks:window.__long.length,longTaskMs:Math.round(window.__long.reduce((a,b)=>a+b,0))});}};
   requestAnimationFrame(f);
  }));
  const heap=async()=>{const c=await page.context().newCDPSession(page);await c.send('HeapProfiler.collectGarbage');const {usedSize}=await c.send('Runtime.getHeapUsage');await c.detach();return usedSize;};
  await page.evaluate(()=>document.querySelector('#end-answer')?.click());
  await page.waitForTimeout(800);
  const h0=await heap();
  const cycles=Number(process.env.CYCLES||10);
  for(let i=0;i<cycles;i++){
   await page.evaluate(()=>{app.testMode=true;app.go('setup');document.querySelector('#test-quick-start')?.click();});
   await page.waitForTimeout(3600);
   await page.evaluate(()=>document.querySelector('#end-answer')?.click());
   await page.waitForTimeout(500);
  }
  await page.evaluate(()=>app.go('setup'));
  await page.waitForTimeout(500);
  const h1=await heap();
  console.log(JSON.stringify({url:base,live,heapMB:{before:+(h0/1e6).toFixed(2),afterCycles:+(h1/1e6).toFixed(2),growth:+((h1-h0)/1e6).toFixed(2)}}));
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
