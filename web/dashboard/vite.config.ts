import { defineConfig } from 'vite';

// Dashboard hanya bicara dengan backend Jangkau (/api), tidak pernah langsung ke API MAGMA.
export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://localhost:8000', changeOrigin: false },
    },
  },
  preview: { port: 4173 },
  worker: { format: 'es' },
  // MapLibre GL sendiri sekitar 1 MB (minified); satu chunk masih wajar untuk dashboard internal.
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 1300 },
});
