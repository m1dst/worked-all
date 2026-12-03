/**
 * Worked All's rules for the CI checks (009 research R10): the portability check's forbidden files
 * and product rules, the rollback note's watched paths, the reviewed migrations, and the kit-link
 * rule. The checks themselves are in `@sdarc/radio-kit/ops`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PortabilityConfig } from '@sdarc/radio-kit/ops';

/** Reserved names (RFC 2606/6761) used by tests and docs: never a real installation's. */
const RESERVED_HOST = /^https?:\/\/(?:[\w-]+\.)*(?:example(?:\.(?:com|org|net))?|test|invalid|localhost)(?:[:/]|$)/;
const reservedOnly = (v: string) => [...v.matchAll(/https?:\/\/[^\s"',}]+/g)].every((m) => RESERVED_HOST.test(m[0]));

export const PORTABILITY: PortabilityConfig = {
  forbiddenFiles: [
    /^wrangler\.jsonc$/,
    /\.generated\.jsonc?$/,
    /^apps\/worker\/wrangler\.dev\.jsonc$/,
    /^\.wa\//,
    /(^|\/)\.dev\.vars$/,
    /(^|\/)\.env$/,
    /^data\/private\//,
    /^backups\//,
    /\.wabak$/,
    // Country files, except the synthetic fixtures (the real AD1C file is never committed).
    /^(?!contests\/presets\/__fixtures__\/|packages\/refdata\/test\/fixtures\/).*\.dat$/,
  ],
  rules: [
    {
      // Hosts without a scheme (the kit's rule finds https:// addresses).
      name: 'workers.dev host of an installation',
      pattern: /(?<![\w/.-])((?:[a-z0-9-]+\.)+)workers\.dev\b/g,
      group: 1,
      allow: (v) => /(?:^|\.)(?:example|your-[a-z0-9-]*|my-[a-z0-9-]*)\./.test(v),
    },
    {
      // The club's own domain (D8) belongs in the docs and in contest sources, not in code or config.
      name: 'club domain in code or config',
      pattern: /\b((?:[a-z0-9-]+\.)*sdarc\.net)\b/gi,
      group: 1,
      // Contest data and its generator cite the club's published pages as sources.
      exceptPaths: /\.md$|^contests\/(?:presets|lists)\/|^scripts\/make-presets\.ts$/,
    },
    { name: 'members sheet address', pattern: /MEMBERS_CSV_URL\s*[=:]\s*["']?(https?:\/\/[^\s"']+)/g, group: 1, allow: reservedOnly },
    { name: 'invited clubs sheet addresses', pattern: /INVITED_CSV_URLS\s*[=:]\s*["']?(\{[^}]*https?:\/\/[^}]*\})/g, group: 1, allow: reservedOnly },
  ],
};

/** Pull requests touching these need a rollback note. */
export const ROLLBACK_WATCHED = [/^migrations\//, /^scripts\//, /^\.github\/workflows\//, /^wrangler\.jsonc\.example$/];

/** Migrations reviewed before the destructive-statement rule (0002–0004 rebuild tables). */
export function reviewedMigrations(root: string): string[] {
  return readFileSync(join(root, 'migrations', '.reviewed'), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
}

/** The kit dependency in a package.json text, or null. */
export function kitDependency(packageJson: string | null): string | null {
  if (!packageJson) return null;
  try {
    const pkg = JSON.parse(packageJson) as { dependencies?: Record<string, string> };
    return pkg.dependencies?.['@sdarc/radio-kit'] ?? null;
  } catch {
    return null;
  }
}

/** FR-016: once a kit tag is adopted, switching back to a local link fails. */
export function kitLinkProblem(basePackageJson: string | null, headPackageJson: string): string | null {
  const before = kitDependency(basePackageJson);
  const now = kitDependency(headPackageJson);
  if (before?.startsWith('github:') && now?.startsWith('file:'))
    return `package.json switches @sdarc/radio-kit from ${before} back to a local link (${now}). Keep the tagged kit; see docs/CI.md.`;
  return null;
}
