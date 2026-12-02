/**
 * 002 T080 (SC-004): times the upload preview of a 20,000-QSO log in a Web Worker in headless
 * Chromium with "Mid-tier mobile" CPU throttling (4×). Target: under 5 seconds.
 *
 *   npm run bench:preview            (uses .cache/cty.dat if present, else the synthetic file)
 *
 * Needs a Playwright Chromium in the local cache (as War Machines' e2e tests install).
 *
 * 005 T051 (SC-001) adds a second phase: the upload page's real preview (`previewLog`, with the
 * compiled country table as `GET /refdata/country` serves it, and a bootstrap for the same three
 * contests) on the main thread at 4× throttling. Target: under 10 seconds.
 */
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { adif } from '@sdarc/radio-kit/testing';
import { compileCountryTable, parseCountryFile } from '@sdarc/radio-kit/dxcc';

const OUT = '.cache/preview';
const TARGET_MS = 5000;
const TARGET_005_MS = 10_000;
const THROTTLE = 4;
const N = 20_000;

mkdirSync(OUT, { recursive: true });
await build({
  entryPoints: ['packages/rules-engine/bench/preview/preview.worker.ts'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  outfile: `${OUT}/worker.js`,
  logLevel: 'error',
});
await build({
  entryPoints: ['scripts/bench/preview-005.entry.ts'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  outfile: `${OUT}/preview005.js`,
  logLevel: 'error',
});
writeFileSync(
  `${OUT}/index.html`,
  `<!doctype html><meta charset="utf-8"><title>preview bench</title><script type="module">
  const job = await (await fetch('./job.json')).json();
  // 1. As the website will run it: in a Web Worker (CDP throttling doesn't reach workers).
  const w = new Worker('./worker.js', { type: 'module' });
  const inWorker = await new Promise((resolve) => { w.onmessage = (e) => resolve(e.data); w.postMessage(job); });
  // 2. The same code on the page's main thread, where the 4x throttling applies: the honest mobile figure.
  const { runPreview } = await import('./worker.js');
  // 3. 005: the upload page's real preview, throttled.
  const job005 = await (await fetch('./job005.json')).json();
  const { runPreview005 } = await import('./preview005.js');
  window.result = { inWorker, throttled: runPreview(job), real: runPreview005(job005) };
  </script>`,
);

// A realistic year of logging: varied countries, bands, modes and locators.
const calls = [
  'DL1',
  'F5',
  'G4',
  'M0',
  'EA3',
  'I2',
  'OK1',
  'SP2',
  'UA3',
  'UA9',
  'JA1',
  'K1',
  'VE3',
  'PY2',
  'ZS6',
  'VK2',
  '9A2',
  'OH2',
  'SM5',
  'LA1',
  'ON4',
  'PA0',
  'HB9',
  'OE1',
  'YO3',
  'LZ1',
  'UR5',
  'GM4',
  'GW4',
  'EI2',
  'IT9',
  'M1',
];
const bands = ['160m', '80m', '40m', '30m', '20m', '17m', '15m', '12m', '10m', '6m', '2m', '70cm'];
const modes = ['CW', 'SSB', 'FT8', 'FT4', 'FM', 'RTTY'];
const grids = ['JO62', 'JN18', 'IO91', 'IO92', 'JN45', 'JO70', 'KO85', 'PM95', 'FN31', 'IN88', 'KN04'];
let s = 2027;
const rnd = (m: number) => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s % m);
const records = Array.from({ length: N }, (_, i) => {
  const t = new Date(Date.UTC(2027, 0, 1) + rnd(330) * 86_400_000 + rnd(1440) * 60_000 + (i % 60) * 1000).toISOString();
  return {
    STATION_CALLSIGN: 'G0TST',
    CALL: `${calls[rnd(calls.length)]}${String.fromCharCode(65 + rnd(26), 65 + rnd(26), 65 + rnd(26))}`,
    QSO_DATE: t.slice(0, 10).replaceAll('-', ''),
    TIME_ON: t.slice(11, 19).replaceAll(':', ''),
    BAND: bands[rnd(bands.length)]!,
    MODE: modes[rnd(modes.length)]!,
    GRIDSQUARE: grids[rnd(grids.length)]!,
    RST_SENT: '59',
    RST_RCVD: '57',
  };
});
const P = 'contests/presets/';
const cty = existsSync('.cache/cty.dat') ? readFileSync('.cache/cty.dat', 'utf8') : readFileSync(`${P}__fixtures__/_shared/cty-test.dat`, 'utf8');
const redate = (id: string) => ({
  ...JSON.parse(readFileSync(`${P}${id}.json`, 'utf8')),
  period: { start: '2027-01-01T00:00:00Z', end: '2028-01-01T00:00:00Z', uploadsCloseAt: '2028-01-05T00:00:00Z' },
});
const job = {
  adif: adif(records),
  cty,
  contests: ['wae-2027', 'was-2023', 'wam-2022'].map(redate),
  lists: ['members', 'invited'].map((n) => JSON.parse(readFileSync(`${P}__fixtures__/wae-2027/lists/${n}.json`, 'utf8'))),
};
writeFileSync(`${OUT}/job.json`, JSON.stringify(job));

// 005: the same log and contests as the upload page sees them (bootstrap + compiled table + snapshots).
const NOW_005 = Date.UTC(2028, 0, 2) / 1000;
const listsByVersion = Object.fromEntries(job.lists.map((l: { name: string }) => [`${l.name}@1`, { ...l, version: `${l.name}@1` }]));
const job005 = {
  adif: job.adif,
  table: compileCountryTable(parseCountryFile(cty, { source: 'bench' })),
  now: NOW_005,
  lists: listsByVersion,
  bootstrap: {
    contests: job.contests.map((rules: { id: string; title: string }) => ({
      id: rules.id,
      title: rules.title,
      rules,
      rulesHash: 'bench',
      versions: { country: 'bench', lists: { members: 'members@1', invited: 'invited@1' } },
      entry: { status: 'active', eligible: true, declarationsNeeded: [] },
      context: { entrantId: '1', callsign: 'G0TST', aliases: [], group: null, declarations: {}, lists: ['members'], firstUploadAt: null },
      winners: [],
      scores: {},
      uploadsCloseAt: '2028-01-05T00:00:00Z',
    })),
    limits: { recordsPerBatch: 125, maxBatches: 800 },
    uploadsOpen: true,
  },
};
writeFileSync(`${OUT}/job005.json`, JSON.stringify(job005));

const types: Record<string, string> = { html: 'text/html', js: 'text/javascript', json: 'application/json' };
const server = createServer((req, res) => {
  const name = (req.url ?? '/').split('?')[0]!.replace(/^\/$/, '/index.html').slice(1);
  if (!/^[a-z0-9.]+$/.test(name) || !existsSync(`${OUT}/${name}`)) return void res.writeHead(404).end();
  res.writeHead(200, { 'content-type': types[name.split('.').pop()!] ?? 'application/octet-stream' }).end(readFileSync(`${OUT}/${name}`));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const { port } = server.address() as { port: number };

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  page.on('worker', (w) => w.on('console', (m) => console.log('worker:', m.text())));
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.waitForFunction('window.result !== undefined', undefined, { timeout: 120_000 });
  type R = { records: number; qsos: number; totals: Record<string, number>; ms: Record<string, number> };
  type R5 = { records: number; toSend: number; newCredits: Record<string, number>; ms: Record<string, number> };
  const { inWorker, throttled, real } = (await page.evaluate('window.result')) as { inWorker: R; throttled: R; real: R5 };
  const round = (r: R) => JSON.stringify(Object.fromEntries(Object.entries(r.ms).map(([k, v]) => [k, Math.round(v)])));
  console.log(`preview of ${throttled.records} records (${throttled.qsos} usable), ${existsSync('.cache/cty.dat') ? 'real' : 'synthetic'} country file`);
  console.log('  Web Worker, unthrottled (ms):', round(inWorker));
  console.log(`  main thread, ${THROTTLE}× CPU throttling (ms):`, round(throttled));
  console.log(
    '  totals:',
    JSON.stringify(throttled.totals),
    JSON.stringify(inWorker.totals) === JSON.stringify(throttled.totals) ? '(identical in both)' : '(DIFFER!)',
  );
  if (JSON.stringify(inWorker.totals) !== JSON.stringify(throttled.totals)) process.exitCode = 1;
  const result = throttled;
  if (result.ms.total! > TARGET_MS) {
    console.error(`FAIL: ${Math.round(result.ms.total!)} ms exceeds the ${TARGET_MS} ms target (SC-004)`);
    process.exitCode = 1;
  } else console.log(`PASS: under the ${TARGET_MS} ms target (SC-004)`);
  console.log(
    `005 upload preview, main thread, ${THROTTLE}× throttling: ${real.records} records, ${real.toSend} to send, new credits ${JSON.stringify(real.newCredits)}`,
  );
  console.log('  (ms):', JSON.stringify(Object.fromEntries(Object.entries(real.ms).map(([k, v]) => [k, Math.round(v)]))));
  if (real.ms.total! > TARGET_005_MS) {
    console.error(`FAIL: ${Math.round(real.ms.total!)} ms exceeds the ${TARGET_005_MS} ms target (005 SC-001)`);
    process.exitCode = 1;
  } else console.log(`PASS: under the ${TARGET_005_MS} ms target (005 SC-001)`);
} finally {
  await browser.close();
  server.close();
}
