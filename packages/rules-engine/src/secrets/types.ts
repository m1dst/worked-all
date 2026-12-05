/** 023 (ADR-0024, data-model §2): the private secrets file, `worked-all/secret-bonuses@1`. */
import type { Predicate } from '../schema/types.js';

export const SECRETS_FORMAT = 'worked-all/secret-bonuses@1' as const;

/** One secret multiplier rule. `description` is what the reveal shows ("Fridays from 17:00 to 17:59 UTC"). */
export interface SecretRule {
  when: Predicate;
  times: number;
  label: string;
  description: string;
  /** The pool template it was drawn from (absent for a hand-written rule). */
  template?: string;
}

/** One scope's rules and salt: a segment id, or "*" for the whole contest. */
export interface SecretScope {
  scope: string;
  salt: string;
  rules: SecretRule[];
}

/** How the rules were drawn, so they can be drawn again (ADR-0025). Secret: the seed reproduces the rules. */
export interface DrawRecord {
  poolVersion: number;
  seed: string;
  spec: { times: number; count: number }[];
  exclude?: string[];
}

export interface SecretsFile {
  $schema?: string;
  format: typeof SECRETS_FORMAT;
  contest: string;
  draw?: DrawRecord;
  scopes: SecretScope[];
}

/** A problem `checkSecrets` found, with the scope it concerns. */
export interface SecretProblem {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  scope?: string;
  path?: string;
}
