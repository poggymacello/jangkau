import path from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: {
        name: 'Jangkau · Prototipe',
        short_name: 'Jangkau',
        description: 'Prototipe Jangkau: lokasi terdampak dari rekomendasi MAGMA Indonesia, PVMBG. Data rekaan.',
        lang: 'id',
        start_url: '/dasbor',
        scope: '/',
        display: 'standalone',
        background_color: '#fbfaf8',
        theme_color: '#fbfaf8',
        icons: [
          { src: '/images/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/images/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/images/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,webmanifest}'],
        // Peta offline disimpan saat check-in; model 3D tetap daring.
        globIgnores: ['models/**', 'tiles/**', 'peta/**', 'data/**'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  // Pengembangan lokal: /api diteruskan ke backend Jangkau (FastAPI). Browser tidak pernah
  // memanggil MAGMA langsung. Ganti target lewat env JANGKAU_API_TARGET bila perlu.
  server: {
    proxy: {
      '/api': {
        target: process.env.JANGKAU_API_TARGET ?? 'http://localhost:8000',
        changeOrigin: true,
      },
    },
  },
})
