// 배포 빌드(dist/)를 임시 포트의 자체 정적 서버로 제공해 검증합니다. 다른 개발 서버와 충돌하지 않습니다.
// --no-build : 이미 만든 dist/ 를 그대로 사용합니다.
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createDevServer } from './serve.mjs';
const suites={setup:'browser-setup-smoke.cjs',review:'browser-review-smoke.cjs',report:'browser-report-smoke.cjs',practice:'browser-practice-smoke.cjs',gaze:'browser-gaze-smoke.cjs',print:'print-check.cjs',offline:'offline-check.cjs'};
const args=process.argv.slice(2);
const skipBuild=args.includes('--no-build');
const selected=args.find(a=>!a.startsWith('--'))??'all';
const distRoot=fileURLToPath(new URL('../dist/',import.meta.url));
async function build() {
  const npm=process.platform==='win32'?'npm.cmd':'npm';
  const proc=spawn(npm,['run','build'],{stdio:'inherit',shell:process.platform==='win32'});
  const [code]=await once(proc,'exit');
  if(code!==0) throw new Error('빌드에 실패했습니다.');
}
if(selected!=='all' && !suites[selected]) {console.error('사용법: node scripts/test-browser.mjs [all|setup|review|report|practice|gaze|print|offline] [--no-build]');process.exitCode=1;}
else {
  if(!skipBuild) await build();
  const server=createDevServer(distRoot);
  const subServer=createDevServer(distRoot,{prefix:'/studio/'});
  let child=null;
  const shutdown=()=>{child?.kill();server.close();subServer.close();};
  process.once('SIGINT',shutdown);process.once('SIGTERM',shutdown);
  try {
    const listening=once(server,'listening');server.listen(0,'127.0.0.1');await listening;
    const url=`http://127.0.0.1:${server.address().port}`;
    const subListening=once(subServer,'listening');subServer.listen(0,'127.0.0.1');await subListening;
    const subUrl=`http://127.0.0.1:${subServer.address().port}/studio/`;
    for(const [name,file] of Object.entries(suites)) {
      if(selected!=='all' && name!==selected)continue;
      console.log(`Browser check: ${name}`);
      child=spawn(process.execPath,[fileURLToPath(new URL(file,import.meta.url))],{stdio:'inherit',env:{...process.env,REVIEW_URL:url,SUBPATH_URL:subUrl}});
      const [code]=await once(child,'exit');child=null;
      if(code!==0){process.exitCode=1;break;}
    }
  } catch(err) {
    console.error(err.message);process.exitCode=1;
  } finally {
    child?.kill();
    for(const srv of [server,subServer]) {srv.closeAllConnections();if(srv.listening)await new Promise(resolve=>srv.close(resolve));}
    process.removeListener('SIGINT',shutdown);process.removeListener('SIGTERM',shutdown);
  }
}
