/**
 * WORKED_ALL_SPEC §13's nine product acceptance criteria (014 FR-001, FR-002; research R1):
 * - what each claims;
 * - the existing tests that prove it (cited, not repeated);
 * - the checks `npm run acceptance` runs.
 *
 * docs/ACCEPTANCE.md is the human register for the same nine.
 */
export type Method = 'automated' | 'measured' | 'manual';
export type Check =
  | { kind: 'vitest'; project: string; files: string[] }
  | { kind: 'playwright'; specs: string[]; project?: 'desktop-chromium' | 'phone-chromium' }
  | { kind: 'private'; runner: 'wae-2025' };

export interface Criterion {
  id: `AC${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;
  /** §13's claim, shortened for the table (the full wording is in docs/ACCEPTANCE.md). */
  claim: string;
  method: Method[];
  /** Existing tests that prove the claim (repository paths). */
  cites: string[];
  checks: Check[];
}

const GOLDEN = 'packages/rules-engine/test/golden/presets.test.ts';

export const CRITERIA: readonly Criterion[] = [
  {
    id: 'AC1',
    claim: 'The twelve historical schemes score their golden fixtures',
    method: ['automated'],
    cites: [GOLDEN, 'packages/rules-engine/test/runtime/presets.runtime.test.ts'],
    checks: [
      { kind: 'vitest', project: 'rules-engine', files: [GOLDEN] },
      { kind: 'vitest', project: 'admin-node', files: ['scripts/acceptance/historical.node.test.ts'] },
    ],
  },
  {
    id: 'AC2',
    claim: 'WAE 2025 matches the published table',
    method: ['automated'],
    cites: ['packages/rules-engine/test/real-data/scrabble-2026.test.ts'],
    checks: [
      { kind: 'private', runner: 'wae-2025' },
      { kind: 'vitest', project: 'admin-node', files: ['scripts/acceptance/wae-2025.node.test.ts'] },
    ],
  },
  {
    id: 'AC3',
    claim: 'A new contest is created, previewed and opened with no code change',
    method: ['automated'],
    cites: ['scripts/admin/contest-new.test.ts', 'scripts/admin/contest-check.test.ts', 'scripts/admin/preview.test.ts'],
    checks: [{ kind: 'vitest', project: 'worker', files: ['scripts/acceptance/new-contest.test.ts'] }],
  },
  {
    id: 'AC4',
    claim: 'Incremental scoring equals a full rebuild',
    method: ['automated'],
    cites: ['apps/worker/test/scoring/property.test.ts', 'apps/worker/test/results/rebuild-property.test.ts'],
    checks: [{ kind: 'vitest', project: 'worker', files: ['apps/worker/test/scoring/property.test.ts', 'apps/worker/test/results/rebuild-property.test.ts'] }],
  },
  {
    id: 'AC5',
    claim: 'A 20,000-contact log previews in under 10 s on a phone',
    method: ['automated', 'measured'],
    cites: ['apps/worker/bench/scoring.bench-test.ts', 'tests/e2e/upload.spec.ts'],
    checks: [{ kind: 'playwright', specs: ['tests/acceptance/phone-upload.spec.ts'], project: 'phone-chromium' }],
  },
  {
    id: 'AC6',
    claim: "Every preset's rules page is generated and matches its golden text",
    method: ['automated'],
    cites: [GOLDEN],
    checks: [
      { kind: 'vitest', project: 'rules-engine', files: [GOLDEN] },
      { kind: 'vitest', project: 'admin-node', files: ['scripts/acceptance/historical.node.test.ts'] },
    ],
  },
  {
    id: 'AC7',
    claim: 'One award per entrant is respected; certificates print on A4',
    method: ['automated'],
    cites: ['packages/rules-engine/test/unit/award-decisions.test.ts', 'packages/rules-engine/test/unit/rank-awards.test.ts', 'tests/e2e/results.spec.ts'],
    checks: [
      {
        kind: 'vitest',
        project: 'rules-engine',
        files: ['packages/rules-engine/test/unit/award-decisions.test.ts', 'packages/rules-engine/test/unit/rank-awards.test.ts'],
      },
      { kind: 'playwright', specs: ['tests/acceptance/certificates.spec.ts'], project: 'desktop-chromium' },
    ],
  },
  {
    id: 'AC8',
    claim: 'WCAG 2.2 AA on every view, both themes, phone to desktop',
    method: ['automated', 'manual'],
    cites: ['tests/e2e/a11y.spec.ts', 'tests/e2e/keyboard.spec.ts', 'specs/019-a11y-checklist-automation/contracts/checks.md'],
    checks: [
      { kind: 'vitest', project: 'admin-node', files: ['tests/acceptance/views.node.test.ts'] },
      { kind: 'playwright', specs: ['tests/acceptance/a11y-all.spec.ts'] },
      // 019: the manual checklist's machine-checkable steps, and reflow, text spacing, resize.
      { kind: 'playwright', specs: ['tests/acceptance/a11y-checklist.spec.ts'] },
      // 019 (analysis C1): AC8's own evidence that certificates print on one A4 page.
      { kind: 'playwright', specs: ['tests/acceptance/certificates.spec.ts'], project: 'desktop-chromium' },
    ],
  },
  {
    id: 'AC9',
    claim: 'A fresh installation works with no source edits',
    method: ['automated'],
    cites: ['scripts/ops/setup.node.test.ts'],
    checks: [{ kind: 'vitest', project: 'admin-node', files: ['scripts/acceptance/fresh-install.node.test.ts'] }],
  },
];
