import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5173, watch: { ignored: ['**/shots/**'] } },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
});
