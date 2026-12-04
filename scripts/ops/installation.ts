/**
 * The installation manifest, `.wa/installation.json` (009 data-model; research R3): the local,
 * git-ignored record of an installation's choices and identifiers, read by deploy and doctor.
 * It never holds a secret value.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { assertInstallation } from '@sdarc/radio-kit/ops';
import { INSTALLATION_ID, PRODUCT } from './product.js';

export type RegistrationMode = 'open' | 'lists' | 'allowlist' | 'closed';
export const REGISTRATION_MODES: readonly RegistrationMode[] = ['open', 'lists', 'allowlist', 'closed'];

export interface Manifest {
  schemaVersion: 1;
  /** `worked-all`; written from 018 on. A record without it is Worked All's by its folder (.wa). */
  product?: string;
  installationId: string;
  workerName: string;
  databaseName: string;
  databaseId: string;
  accountId?: string;
  workerUrl?: string;
  customDomain?: string;
  settings: { clubName: string; registrationMode: RegistrationMode; turnstile: boolean; membersSheet: boolean };
  createdAt: string;
  updatedAt: string;
  lastDeploy?: { at: string; version: string; build: string; url?: string; bookmark?: string };
}

export const manifestPath = (root: string) => join(root, '.wa', 'installation.json');

export function isValidInstallationId(id: string): boolean {
  return INSTALLATION_ID.test(id);
}

/** An installation id from a club name: lower case, hyphens, 3–42 characters. */
export function installationIdFrom(clubName: string): string {
  const slug = clubName
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[^a-z]+/, '')
    .slice(0, 34)
    .replace(/-+$/, '');
  const id = `${slug || 'club'}-wa`;
  return isValidInstallationId(id) ? id : 'worked-all';
}

export function readManifest(root: string): Manifest | null {
  const p = manifestPath(root);
  if (!existsSync(p)) return null;
  const m = JSON.parse(readFileSync(p, 'utf8')) as Manifest;
  if (m.schemaVersion !== 1 || !isValidInstallationId(m.installationId)) throw new Error(`${p} isn't a Worked All installation manifest (schemaVersion 1).`);
  assertInstallation(m, PRODUCT); // 018: refuses another product's record
  return m;
}

/** Writes the manifest (no secret values: the type has no field for one). */
export function writeManifest(root: string, m: Manifest, now: Date): Manifest {
  const next: Manifest = { ...m, product: PRODUCT.productId, updatedAt: now.toISOString() };
  const p = manifestPath(root);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(next, null, 2) + '\n');
  return next;
}
