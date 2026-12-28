/** A test tool's database command is run again only when the local D1 file was locked. */
import { describe, expect, it } from 'vitest';
import { DB_ATTEMPTS, retryWhileLocked } from '../lib/db-busy.js';

const failure = (said: { stdout?: string | Buffer; stderr?: string | Buffer }, message = 'Command failed') => Object.assign(new Error(message), said);

/** Fails with each error in turn, then answers. */
function script(errors: Error[]) {
  const seen = { runs: 0, waits: [] as number[] };
  const go = () =>
    retryWhileLocked(
      () => {
        const e = errors[seen.runs++];
        if (e) throw e;
        return 'rows';
      },
      (ms) => seen.waits.push(ms),
    );
  return { seen, go };
}

describe('retryWhileLocked', () => {
  it('runs a locked command again, waiting longer each time', () => {
    const { seen, go } = script([
      failure({ stderr: 'dbErrorMessage(prepareResult, db) = database is locked: SQLITE_BUSY' }),
      failure({ stdout: Buffer.from('{ "error": { "text": "internal error" } }') }),
    ]);
    expect(go()).toBe('rows');
    expect(seen).toEqual({ runs: 3, waits: [500, 1000] });
  });

  it('gives any other error at once, even when the command itself mentions a lock', () => {
    const e = failure({ stderr: 'no such table: entrants: SQLITE_ERROR' }, "Command failed: --command SELECT 'database is locked'");
    const { seen, go } = script([e]);
    expect(go).toThrow(e);
    expect(seen).toEqual({ runs: 1, waits: [] });
  });

  it('gives up with the last error when the lock never clears', () => {
    const errors = Array.from({ length: DB_ATTEMPTS + 1 }, (_, i) => failure({ stderr: 'SQLITE_BUSY' }, `failure ${i + 1}`));
    const { seen, go } = script(errors);
    expect(go).toThrow(`failure ${DB_ATTEMPTS}`);
    expect(seen.runs).toBe(DB_ATTEMPTS);
  });
});
