/**
 * Test tools read the local D1 file from their own process while `wrangler dev` is using it, so a
 * command can find the file locked: "SQLITE_BUSY", or a bare "internal error" from local D1. The
 * statement did not run, so running it again after a short pause is safe.
 *
 * Use it for one `d1 execute` or for a command that only reads. An organiser command that writes in
 * several steps may have done some of them, so it must not be run again.
 */
const LOCKED = /SQLITE_BUSY|database is locked|internal error/i;

export const DB_ATTEMPTS = 6;

const pause = (ms: number): void => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** Whether a failed child process said the database was locked. Its command line is not looked at. */
export function saysLocked(e: unknown): boolean {
  const x = e as { stdout?: Buffer | string | null; stderr?: Buffer | string | null } | null;
  return LOCKED.test(`${String(x?.stdout ?? '')}${String(x?.stderr ?? '')}`);
}

/** Runs `command`, again only when the database was locked: at most DB_ATTEMPTS times, about 7 s of pauses in all. */
export function retryWhileLocked<R>(command: () => R, wait: (ms: number) => void = pause): R {
  for (let attempt = 1; ; attempt++) {
    try {
      return command();
    } catch (e) {
      if (attempt >= DB_ATTEMPTS || !saysLocked(e)) throw e;
      wait(500 * attempt);
    }
  }
}
