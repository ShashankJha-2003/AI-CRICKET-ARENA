import { defineConfig } from 'vite';
import { localIndianTtsPlugin } from './scripts/localTtsPlugin.js';

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  root: '.',
  publicDir: 'public',
  plugins: [localIndianTtsPlugin()],
  server: {
    host: true,
    port: 5173,
    strictPort: false,
  },
  preview: {
    host: true,
    port: 4173,
    strictPort: false,
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: true,
    target: 'es2022',
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three/ },
            { name: 'mediapipe', test: /node_modules[\\/]@mediapipe[\\/]tasks-vision/ },
            { name: 'gsap', test: /node_modules[\\/]gsap/ },
          ],
        },
      },
    },
  },
  optimizeDeps: {
    include: ['three', 'gsap', '@mediapipe/tasks-vision'],
  },
});
