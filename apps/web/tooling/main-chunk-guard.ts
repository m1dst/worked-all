/**
 * 036 (FR-007, ADR-0039; contracts/build-guard.md): every visitor downloads the main chunk before
 * the first page appears, so it must not carry the rules engine (compile, validate, score, explain,
 * rules text). Only letter values may be there, for the callsign tiles. This plugin fails the build
 * when other engine code reaches the entry chunk, naming the files.
 */
import type { Plugin } from 'vite';

/** Engine files (relative to packages/rules-engine/src/) whose code may be in the main chunk. */
export const MAIN_CHUNK_ENGINE_ALLOWED: readonly string[] = ['points/letter-values.ts', 'validate/issues.ts'];

const ENGINE_SRC = '/packages/rules-engine/src/';
const MAX_NAMED = 20;

/** Engine files with rendered code in a chunk's modules that aren't allowed, sorted. */
export function engineModulesIn(modules: Record<string, { renderedLength: number }>): string[] {
  const found: string[] = [];
  for (const [id, m] of Object.entries(modules)) {
    if (m.renderedLength === 0) continue;
    const path = id.replaceAll('\\', '/');
    const at = path.lastIndexOf(ENGINE_SRC);
    if (at < 0) continue;
    const file = path.slice(at + ENGINE_SRC.length);
    if (!MAIN_CHUNK_ENGINE_ALLOWED.includes(file)) found.push(file);
  }
  return found.sort();
}

/** The build error for `files` (from engineModulesIn). */
export function guardMessage(files: readonly string[]): string {
  const named = files.slice(0, MAX_NAMED).join(', ');
  const more = files.length > MAX_NAMED ? ` and ${files.length - MAX_NAMED} more` : '';
  return (
    `The main chunk carries rules engine code: ${named}${more}.\n` +
    `First pages must not load the engine. Import letter values from '@worked-all/rules-engine/letters', ` +
    `or load the page that needs the engine lazily. (spec 036, ADR-0039)`
  );
}

/** Vite plugin: fails a production build whose entry chunk carries disallowed engine code. */
export function mainChunkGuard(): Plugin {
  return {
    name: 'main-chunk-guard',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const out of Object.values(bundle)) {
        if (out.type !== 'chunk' || !out.isEntry) continue;
        const files = engineModulesIn(out.modules);
        if (files.length > 0) this.error(guardMessage(files));
      }
    },
  };
}
