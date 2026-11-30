// Vite: 개발 서버 · 정적 배포 빌드 · 컴포넌트 테스트(vitest) 공통 설정
// - base './' : 프로젝트 하위 경로(GitHub Pages 등)에 그대로 올려도 동작하도록 상대 경로로 빌드합니다.
// - public/   : p5 · MediaPipe 모델 · WASM · 아이콘은 번들하지 않고 같은 경로(vendor/, icons/)로 복사합니다.
// - CSS       : Tailwind CLI가 만든 css/tailwind.out.css 를 index.html·styleguide.html 이 그대로 연결합니다.
import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';

const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Permissions-Policy': 'camera=(self), microphone=(self)',
};

export default defineConfig({
  base: './',
  publicDir: 'public',
  plugins: [preact({ prerender: { enabled: false } })],
  server: { host: '127.0.0.1', port: 5500, strictPort: true, headers },
  preview: { host: '127.0.0.1', port: 5500, strictPort: true, headers },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        styleguide: fileURLToPath(new URL('./styleguide.html', import.meta.url)),
      },
    },
  },
  test: {
    environment: 'happy-dom',
    include: ['tests/ui/**/*.test.{js,jsx}'],
    setupFiles: ['tests/ui/setup.js'],
  },
});
