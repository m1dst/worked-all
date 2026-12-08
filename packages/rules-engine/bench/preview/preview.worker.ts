/**
 * 002 T080 (SC-004): the upload preview, as the website will run it in a Web Worker: parse the
 * ADIF, normalise each record, and score it against every open contest. Bundled and driven by
 * scripts/bench-preview.ts.
 */
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import { parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { normalizeQso, qsoFingerprint, resolveStation } from '@sdarc/radio-kit/ham';
import { compileContest, enrichQso, mapQso, reduceBoard, winnersOf } from '../../src/index.js';
import type { Contest, EngineQso, EntrantContext, ListSnapshot } from '../../src/index.js';

interface Job {
  adif: string;
  cty: string;
  contests: Contest[];
  lists: ListSnapshot[];
}

export interface PreviewResult {
  records: number;
  qsos: number;
  totals: Record<string, number>;
  ms: Record<string, number>;
}

/** The preview itself; the same code runs in the Worker and (for throttled timing) on the page. */
export function runPreview(job: Job): PreviewResult {
  const { adif, cty, contests, lists } = job;
  const t0 = performance.now();
  const table = parseCountryFile(cty, { source: 'cty.dat' });
  const ref = { countryTable: table, countryVersion: table.version?.date ?? 'unknown', lists: Object.fromEntries(lists.map((l) => [l.name, l])) };
  const t1 = performance.now();
  const parsed = parseAdif(adif);
  const t2 = performance.now();
  const qsos: EngineQso[] = [];
  for (const r of parsed.records) {
    const n = normalizeQso(recordToQsoInput(r, { extended: true }));
    if (!n.ok) continue;
    const s = resolveStation(n.qso, { callsign: 'G0TST', aliases: [] });
    if (s.ok) qsos.push({ qso: n.qso, stationCall: s.stationCallsign, stationSource: s.source, fingerprint: qsoFingerprint(n.qso, s.stationBase) });
  }
  const t3 = performance.now();
  const me: EntrantContext = { entrantId: 'G0TST', callsign: 'G0TST', aliases: [], group: null, declarations: {}, lists: ['members'], firstUploadAt: null };
  const totals: Record<string, number> = {};
  for (const c of contests) {
    const cc = compileContest(c, ref);
    const winners = winnersOf(qsos.flatMap((eq) => mapQso(cc, enrichQso(cc, eq), me)));
    totals[c.id] = reduceBoard(cc, cc.boards[0]!.id, winners.values(), me).total;
  }
  const t4 = performance.now();
  return {
    records: parsed.records.length,
    qsos: qsos.length,
    totals,
    ms: { countryFile: t1 - t0, parse: t2 - t1, normalise: t3 - t2, score: t4 - t3, total: t4 - t0 },
  };
}

// In a Web Worker: answer one job.
// (WorkerGlobalScope exists only inside workers; the type isn't in the DOM library this package uses.)
const scope = globalThis as { WorkerGlobalScope?: abstract new () => unknown };
if (scope.WorkerGlobalScope && self instanceof scope.WorkerGlobalScope) self.onmessage = (event: MessageEvent<Job>) => self.postMessage(runPreview(event.data));
