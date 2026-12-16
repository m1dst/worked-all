import react from '@vitejs/plugin-react';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { mainChunkGuard } from './tooling/main-chunk-guard.js';

/**
 * 028 (research R5): the flag pictures come from radio-kit (`@sdarc/radio-kit/flags/png`). They are
 * copied into the built site at /flags/<code>.png, with their licence in /licences, and served from
 * the kit in development. Cloudflare serves them as static files, without running the Worker.
 */
function flags(): Plugin {
  const kit = dirname(fileURLToPath(import.meta.resolve('@sdarc/radio-kit/flags')));
  const png = join(kit, 'png');
  const CODE = /^\/flags\/([a-z]{2}(?:-[a-z]{2,3})?)\.png$/;
  return {
    name: 'worked-all-flags',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = CODE.exec(req.url ?? '');
        const file = m ? join(png, `${m[1]}.png`) : null;
        if (!file || !existsSync(file)) return next();
        res.setHeader('Content-Type', 'image/png');
        res.end(readFileSync(file));
      });
    },
    writeBundle(options) {
      const out = options.dir ?? fileURLToPath(new URL('dist', import.meta.url));
      cpSync(png, join(out, 'flags'), { recursive: true });
      mkdirSync(join(out, 'licences'), { recursive: true });
      copyFileSync(join(kit, 'LICENSE-flag-icons.txt'), join(out, 'licences', 'flag-icons-MIT.txt'));
    },
  };
}

// The local radio-kit link lives beside this repository (file:../radio-kit).
const allow = [fileURLToPath(new URL('../..', import.meta.url)), fileURLToPath(new URL('../../../radio-kit', import.meta.url))];

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  // 036 (ADR-0039): the build fails if the rules engine reaches the main chunk.
  plugins: [react(), flags(), mainChunkGuard()],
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
