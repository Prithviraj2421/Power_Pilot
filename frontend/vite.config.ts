/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

/**
 * The landing page is a lazy route, so the browser only learns its chunk names after the entry script has run: one more round trip before the headline.
 * This adds modulepreload links for that chunk and its static dependencies, on every path except the Power BI window (/live), which does not use them.
 */
function preloadLandingChunk(): Plugin {
  return {
    name: 'preload-landing-chunk',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const chunk = Object.values(ctx.bundle ?? {}).find((c) => c.type === 'chunk' && c.facadeModuleId?.split(String.fromCharCode(92)).join('/').endsWith('src/pages/HomePage.tsx'));
        if (!chunk || chunk.type !== 'chunk') return html;
        const files = [chunk.fileName, ...chunk.imports].map((file) => `/${file}`);
        return {
          html,
          tags: [
            {
              tag: 'script',
              injectTo: 'head',
              children: `if(!location.pathname.startsWith('/live')){${JSON.stringify(files)}.forEach(function(h){var l=document.createElement('link');l.rel='modulepreload';l.href=h;document.head.appendChild(l)})}`,
            },
          ],
        };
      },
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), preloadLandingChunk()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      // three-render-objects imports three/webgpu (a second, ~600 kB build of three) for an option the galaxy never uses
      'three/webgpu': path.resolve(__dirname, './src/three/DataGalaxy/webgpuStub.ts'),
    },
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: { include: [/theme\/tokens\.css/] }, // tokens.css is read as text by theme/colors.ts and its contrast test
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/types/**'],
    },
  },
});

