import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // The shared package ships TypeScript source rather than a build step, so
      // Vite is pointed straight at it. Keep in sync with tsconfig.base paths.
      '@bs/shared': fileURLToPath(
        new URL('../../packages/shared/src/index.ts', import.meta.url),
      ),
    },
  },
  server: {
    port: 5173,
    // Same-origin in dev, so the audio proxy and cookies behave like production.
    proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: true } },
  },
});
