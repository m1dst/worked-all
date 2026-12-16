/**
 * 036 (FR-007, SC-004; contracts/build-guard.md): the build fails if the main chunk carries rules
 * engine code beyond letter values, and says which files got in.
 */
import { describe, expect, it } from 'vitest';
import { engineModulesIn, guardMessage, MAIN_CHUNK_ENGINE_ALLOWED } from './main-chunk-guard.js';

const code = { renderedLength: 120 };
const none = { renderedLength: 0 };

describe('engineModulesIn', () => {
  it('names engine files with code in the chunk, relative to the engine src, sorted', () => {
    expect(
      engineModulesIn({
        '/home/ci/wa/packages/rules-engine/src/score/reduce.ts': code,
        'L:\\Projects\\wa\\packages\\rules-engine\\src\\compile\\compile.ts': code,
        'L:/Projects/wa/packages/rules-engine/src/rules-text/render.ts': code,
      }),
    ).toEqual(['compile/compile.ts', 'rules-text/render.ts', 'score/reduce.ts']);
  });

  it('allows letter values and their helper', () => {
    expect(MAIN_CHUNK_ENGINE_ALLOWED).toEqual(['points/letter-values.ts', 'validate/issues.ts']);
    expect(
      engineModulesIn({
        '/wa/packages/rules-engine/src/points/letter-values.ts': code,
        '/wa/packages/rules-engine/src/validate/issues.ts': code,
        '/wa/packages/rules-engine/src/letters.ts': none,
      }),
    ).toEqual([]);
  });

  it('ignores modules that render no code (types, tree-shaken) and anything outside the engine', () => {
    expect(
      engineModulesIn({
        '/wa/packages/rules-engine/src/schema/types.ts': none,
        '/wa/packages/rules-engine/src/index.ts': none,
        '/wa/apps/web/src/frame/CallsignTiles.tsx': code,
        '/wa/node_modules/react-dom/cjs/react-dom.production.js': code,
        '\u0000vite/preload-helper.js': code,
      }),
    ).toEqual([]);
  });
});

describe('guardMessage', () => {
  it('names the files and says what to do', () => {
    const m = guardMessage(['compile/compile.ts', 'score/reduce.ts']);
    expect(m).toContain('The main chunk carries rules engine code: compile/compile.ts, score/reduce.ts');
    expect(m).toContain("'@worked-all/rules-engine/letters'");
    expect(m).toContain('ADR-0039');
  });

  it('names at most 20 files', () => {
    const files = Array.from({ length: 23 }, (_, i) => `f${String(i).padStart(2, '0')}.ts`);
    const m = guardMessage(files);
    expect(m).toContain('f19.ts and 3 more');
    expect(m).not.toContain('f20.ts');
  });
});
