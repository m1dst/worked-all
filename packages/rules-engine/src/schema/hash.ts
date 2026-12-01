/** Contest identity (FR-005): SHA-256 of canonical JSON, plus a fast sync hash for cache keys. */
import { canonicalJson, sha256Hex } from '@sdarc/radio-kit/ham';
import type { Contest } from './types.js';

export function rulesHash(contest: Contest): Promise<string> {
  return sha256Hex(canonicalJson(contest));
}

/** cyrb53: a small, fast, deterministic 53-bit string hash. For cache keys only, never security. */
export function quickHash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

export function contentKey(contest: Contest): string {
  return quickHash(canonicalJson(contest));
}
