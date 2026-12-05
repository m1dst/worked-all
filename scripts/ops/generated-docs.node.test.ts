/**
 * 022 T009, T013: the generated documentation matches the engine, and the agent guide only names
 * commands, presets and addresses that exist.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generatedFiles, LLMS_TXT } from '../lib/generated-docs.js';
import { GROUPS } from '../admin/help.js';

describe('generated documentation', () => {
  it('every generated file on disk equals a fresh generation (run `npm run gen:schema`)', () => {
    for (const [path, text] of Object.entries(generatedFiles())) {
      expect(existsSync(path), `${path} is missing: run npm run gen:schema`).toBe(true);
      expect(readFileSync(path, 'utf8'), `${path} is out of date: run npm run gen:schema`).toBe(text);
    }
  });

  it('the public files hold no callsign except the synthetic and pattern examples (FR-014)', () => {
    const files = generatedFiles();
    for (const path of ['apps/web/public/schema/registry@1.json', 'apps/web/public/schema/reference@1.json', 'apps/web/public/llms.txt']) {
      expect(files[path], path).not.toMatch(/\bM1DST\b|\bG4OED\b|\bM0KYB\b/);
    }
  });
});

describe('the agent guide', () => {
  const guide = readFileSync('docs/rules-for-agents.md', 'utf8');
  const scripts = Object.keys((JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }).scripts);

  it('names only npm scripts and admin commands that exist', () => {
    for (const m of guide.matchAll(/npm run ([a-z:-]+)(?: -- ([a-z-]+)(?: ([a-z-]+))?)?/g)) {
      const [, script, group, command] = m;
      expect(scripts, `npm run ${script}`).toContain(script);
      if (script === 'admin' && group) {
        const g = GROUPS.find((h) => h.name === group);
        expect(g, `admin ${group}`).toBeDefined();
        if (command && !command.startsWith('-'))
          expect(
            g!.commands.map((c) => c.name.split(' ')[0]),
            `admin ${group} ${command}`,
          ).toContain(command);
      }
    }
  });

  it('names only presets that exist', () => {
    for (const m of guide.matchAll(/`([a-z]+(?:-[a-z]+)*-20\d\d)`/g)) expect(existsSync(`contests/presets/${m[1]}.json`), m[1]).toBe(true);
  });

  it('llms.txt links only to generated files or site routes', () => {
    const routes = ['/rules-reference', '/playground'];
    for (const m of LLMS_TXT.matchAll(/\]\((\/[^)]+)\)/g)) {
      const link = m[1]!;
      if (routes.includes(link)) continue;
      expect(existsSync(`apps/web/public${link}`), link).toBe(true);
    }
  });
});
