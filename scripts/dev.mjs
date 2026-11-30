// 개발 모드: Tailwind CLI 감시와 Vite 개발 서버를 함께 실행합니다(127.0.0.1:5500).
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const bin = (name) => fileURLToPath(new URL(`../node_modules/.bin/${name}${process.platform === 'win32' ? '.cmd' : ''}`, import.meta.url));
const opts = { stdio: 'inherit', shell: process.platform === 'win32' };
const children = [
  spawn(bin('tailwindcss'), ['-i', 'css/tailwind.css', '-o', 'css/tailwind.out.css', '--minify', '--watch=always'], opts),
  spawn(bin('vite'), process.argv.slice(2), opts),
];
const stop = () => { for (const c of children) c.kill(); };
process.once('SIGINT', stop); process.once('SIGTERM', stop);
for (const c of children) c.once('exit', (code) => { if (code) process.exitCode = code; stop(); });
