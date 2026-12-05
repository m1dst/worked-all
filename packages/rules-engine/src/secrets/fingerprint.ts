/** 023 (ADR-0024): a scope's fingerprint, published in the contest file before the rules are. */
import { canonicalJson, sha256Hex } from '@sdarc/radio-kit/ham';
import type { SecretScope } from './types.js';

/** SHA-256 of `worked-all-secret-bonuses|<contest>|<scope>|<salt>|<canonical JSON of the rules>`. */
export function secretFingerprint(contestId: string, s: SecretScope): Promise<string> {
  return sha256Hex(`worked-all-secret-bonuses|${contestId}|${s.scope}|${s.salt}|${canonicalJson(s.rules)}`);
}
