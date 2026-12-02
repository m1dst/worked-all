import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The local radio-kit link lives beside this repository (file:../radio-kit).
const allow = [fileURLToPath(new URL('../..', import.meta.url)), fileURLToPath(new URL('../../../radio-kit', import.meta.url))];

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [react()],
  // The linked local radio-kit has its own node_modules: use one React.
  resolve: { dedupe: ['react', 'react-dom'] },
  build: { outDir: 'dist', target: 'es2022', sourcemap: false, emptyOutDir: true },
  server: {
    port: 5173,
    strictPort: true,
    fs: { allow },
    proxy: { '/api': { target: 'http://127.0.0.1:8787', changeOrigin: false } },
  },
});
