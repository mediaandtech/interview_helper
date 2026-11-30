// 배포 빌드를 하위 경로(/studio/)에서 외부 요청을 모두 차단한 채 열어 로컬 자산만으로 동작하는지 확인합니다.
// MediaPipe 번들·WASM·모델을 실제로 내려받아 얼굴 인식기를 만들 수 있는지까지 점검합니다(카메라는 사용하지 않음).
const {launchBrowser}=require('./browser-support.cjs');
(async()=>{
 const base=process.env.SUBPATH_URL;
 if(!base) throw Error('SUBPATH_URL is required');
 const origin=new URL(base).origin;
 const browser=await launchBrowser();
 try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  const external=[],failed=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('requestfailed',r=>{if(r.url().startsWith(origin))failed.push(r.url());});
  page.on('response',r=>{if(r.url().startsWith(origin)&&r.status()>=400)failed.push(`${r.status()} ${r.url()}`);});
  await page.context().route('**/*',route=>{
   const url=route.request().url();
   if(url.startsWith(origin)||url.startsWith('data:')||url.startsWith('blob:'))return route.continue();
   external.push(url);return route.abort();
  });
  await page.goto(base);
  await page.locator('#question').waitFor();
  const vision=await page.evaluate(async()=>{
   const url=p=>new URL(`vendor/mediapipe/${p}`,document.baseURI).href;
   const {FilesetResolver,FaceLandmarker}=await import(url('vision_bundle.mjs'));
   const fileset=await FilesetResolver.forVisionTasks(url('wasm'));
   const lm=await FaceLandmarker.createFromOptions(fileset,{baseOptions:{modelAssetPath:url('face_landmarker.task'),delegate:'CPU'},runningMode:'VIDEO',numFaces:1});
   lm.close();
   return {p5:typeof window.p5,ok:true};
  });
  await page.goto(new URL('styleguide.html',base).href);
  await page.locator('#sg').waitFor();
  const result={vision,external,failed,errors};
  console.log(JSON.stringify(result));
  if(external.length||failed.length||errors.length||vision.p5!=='function')process.exitCode=1;
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
