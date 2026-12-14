// 복기 화면 인쇄 점검: 숨겨진 메모·시점별 마커·주목 구간·라이트 차트가 중복 없이 흰 종이에서 읽혀야 함
const {launchBrowser}=require('./browser-support.cjs');
(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto((process.env.REVIEW_URL || 'http://127.0.0.1:8081') + '/?demo=1');
  await page.waitForTimeout(4500);
  await page.getByRole('button', { name: '모니터링 끝내기 (Esc)' }).click();
  await page.locator('#review-time').waitFor();
  await page.getByRole('tab', { name: '메모' }).click();
  await page.locator('#marker-note').fill('인쇄될 시점 마커');
  await page.locator('#add-marker').click();
  await page.locator('#reflection').fill('인쇄될 전체 메모');
  await page.locator('#next-focus').fill('인쇄될 다음 확인점');
  await page.getByRole('tab', { name: /구간 탐색/ }).click();   // 메모 패널을 다시 숨김
  // beforeprint 없이도 사전 생성된 차트·숨김 탭이 즉시 출력 가능해야 함
  await page.emulateMedia({ media: 'print' });
  const preBeforeprint = await page.evaluate(() => ({
    chartReady: !!document.querySelector('.print-chart')?.complete && (document.querySelector('.print-chart')?.getBoundingClientRect().height ?? 0) > 80,
    noteReady: (document.querySelector('.print-note')?.getBoundingClientRect().height ?? 0) > 0,
  }));
  await page.emulateMedia({ media: 'screen' });
  // beforeprint 두 번 발생해도 중복 요소가 생기지 않는지 함께 검증
  await page.evaluate(() => { window.dispatchEvent(new Event('beforeprint')); window.dispatchEvent(new Event('beforeprint')); });
  await page.emulateMedia({ media: 'print' });
  const r = await page.evaluate(() => {
    const notes = document.querySelectorAll('.print-note');
    const note = notes[0];
    const nextFocus = document.querySelector('.print-next-focus');
    const markerBtn = document.querySelector('#markers li > .btn:first-child');
    const chartImg = document.querySelector('.print-chart');
    const comp = document.querySelector('#comparison');
    const lum = (c) => { const [r, g, b] = c.match(/\d+/g).map(Number); return (r + g + b) / 3; };
    return {
      noteCount: notes.length,
      notePrinted: !!note && note.getBoundingClientRect().height > 0 && note.textContent === '인쇄될 전체 메모',
      nextFocusPrinted: !!nextFocus && nextFocus.getBoundingClientRect().height > 0 && nextFocus.textContent === '인쇄될 다음 확인점',
      markerPrinted: !!markerBtn && markerBtn.getBoundingClientRect().height > 0 && markerBtn.textContent.includes('인쇄될 시점 마커'),
      chartPrinted: !!chartImg && chartImg.getBoundingClientRect().height > 80,
      emptyCompareHidden: !!comp && getComputedStyle(comp).display === 'none',
      cardText: lum(getComputedStyle(document.querySelector('.card h2')).color),
      statText: lum(getComputedStyle(document.querySelector('.stat-value')).color),
    };
  });
  await browser.close();
  const fails = [];
  if (!preBeforeprint.chartReady) fails.push('print chart not pre-decoded before beforeprint');
  if (!preBeforeprint.noteReady) fails.push('hidden-tab memo not printed without beforeprint');
  if (r.noteCount !== 1) fails.push(`duplicate print notes (${r.noteCount})`);
  if (!r.notePrinted) fails.push('hidden-tab memo not printed');
  if (!r.nextFocusPrinted) fails.push('hidden-tab nextFocus not printed');
  if (!r.markerPrinted) fails.push('timestamped marker not printed');
  if (!r.chartPrinted) fails.push('print chart missing');
  if (!r.emptyCompareHidden) fails.push('empty comparison box not hidden in print');
  if (r.cardText > 128 || r.statText > 128) fails.push(`card text too light on paper (${r.cardText}, ${r.statText})`);
  console.log(JSON.stringify(r));
  if (fails.length) { console.error('FAIL: ' + fails.join('; ')); process.exit(1); }
  console.log('PASS');
})();
