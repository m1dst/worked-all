/**
 * True when the module at `moduleUrl` is the file the process was started with (`tsx scripts/x.ts`),
 * so a runner can both run itself and export `main(argv)` for `npm run admin` (008 research R1).
 * Windows paths compare without regard to case or slash direction.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const norm = (p: string, windows: boolean) => {
  const r = resolve(p).replace(/\.[cm]?[jt]s$/, '');
  return windows ? r.replace(/\\/g, '/').toLowerCase() : r;
};

export function isMain(moduleUrl: string, entry: string | undefined = process.argv[1], windows = process.platform === 'win32'): boolean {
  if (!entry) return false;
  return norm(fileURLToPath(moduleUrl), windows) === norm(entry, windows);
}

/** Runs `main` when the module is the entry file, exiting with its code (usage errors exit 2). */
export function runIfMain(moduleUrl: string, main: (argv: string[]) => Promise<number>, isUsage: (e: unknown) => boolean = () => false): void {
  if (!isMain(moduleUrl)) return;
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(e instanceof Error ? e.message : String(e));
      process.exit(isUsage(e) ? 2 : 1);
    },
  );
}
