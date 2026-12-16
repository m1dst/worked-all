/**
 * Bundle budget (ADR-0038; first set at 150 KB by the 004 plan, T085): the site's largest JavaScript chunk
 * must be at most 200 KB gzipped, so the first page is quick on a phone. Run after `vite build`.
 * 036: it also names the main chunk (the one `index.html` loads, which every visitor downloads),
 * since the largest chunk is now a lazy one.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const LIMIT_KB = 200;
const dist = join('apps', 'web', 'dist');
const dir = join(dist, 'assets');
const chunks = readdirSync(dir)
  .filter((f) => f.endsWith('.js'))
  .map((f) => ({ f, kb: gzipSync(readFileSync(join(dir, f))).length / 1024 }))
  .sort((a, b) => b.kb - a.kb);
if (chunks.length === 0) {
  console.error(`No JavaScript in ${dir}: build the site first.`);
  process.exit(1);
}
for (const c of chunks) console.log(`${c.f}: ${c.kb.toFixed(1)} KB gzipped`);
const entry = /<script type="module"[^>]*\bsrc="\/assets\/([^"]+\.js)"/.exec(readFileSync(join(dist, 'index.html'), 'utf8'))?.[1];
const main = chunks.find((c) => c.f === entry);
if (!main) {
  console.error(`No module script found in ${join(dist, 'index.html')}: can't tell which chunk is the main one.`);
  process.exit(1);
}
console.log(`Main chunk: ${main.f}, ${main.kb.toFixed(1)} KB gzipped`);
const largest = chunks[0]!;
if (largest.kb > LIMIT_KB) {
  console.error(`${largest.f} is ${largest.kb.toFixed(1)} KB gzipped, over the ${LIMIT_KB} KB budget.`);
  process.exit(1);
}
console.log(`Bundle budget OK: largest chunk ${largest.f} ${largest.kb.toFixed(1)} KB ≤ ${LIMIT_KB} KB.`);
