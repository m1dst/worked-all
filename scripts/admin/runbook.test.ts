/** 008 T027 (US6; FR-021, SC-001): every admin command the runbook names exists. */
import { describe, expect, it } from 'vitest';
import runbook from '../../docs/OPERATIONS.md?raw';
import { route } from './dispatch.js';

/** `npm run admin -- …` lines, split like a shell would (quoted strings kept together). */
const commands = [...runbook.matchAll(/npm run admin -- ([^\n`#]+)/g)].map((m) =>
  [
    ...m[1]!
      .trim()
      .replaceAll('<group>', 'results')
      .matchAll(/"[^"]*"|\S+/g),
  ].map((x) => x[0].replace(/^"|"$/g, '')),
);

describe('docs/OPERATIONS.md', () => {
  it('names admin commands', () => {
    expect(commands.length).toBeGreaterThan(20);
  });

  it.each(commands.map((c) => [c.join(' '), c] as const))('%s is a known group and command', (_, argv) => {
    const r = route(argv);
    expect(['delegate', 'admin', 'help'], JSON.stringify(r).slice(0, 200)).toContain(r.kind);
  });

  it('covers every "what to do when" situation the spec lists', () => {
    for (const heading of [
      'upload failed',
      'country file changed',
      'recover their account',
      'deleted',
      'removed from past results',
      'Results need correcting',
      'lost a backup passphrase',
      'Restoring',
    ])
      expect(runbook).toContain(heading);
  });
});
