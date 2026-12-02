import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  root: '.',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    target: 'es2022',
    rollupOptions: {
      input: { game:fileURLToPath(new URL('./index.html',import.meta.url)),world:fileURLToPath(new URL('./world-preview.html',import.meta.url)),car:fileURLToPath(new URL('./car-preview.html',import.meta.url)) },
      output: {
        manualChunks: {
          three: ['three'],
          socketio: ['socket.io-client'],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true,
      },
      '/api': {
        target: 'http://localhost:3000',
      },
    },
  },
});
