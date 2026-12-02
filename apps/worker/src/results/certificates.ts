/**
 * Certificate references (007 research R10): 60 random bits as 12 characters of Crockford base32
 * (no I, L, O or U), so they can't be guessed or enumerated from public data.
 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function newRef(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const bytes = random(8);
  let bits = 0n;
  for (const b of bytes) bits = (bits << 8n) | BigInt(b);
  bits &= (1n << 60n) - 1n;
  let out = '';
  for (let i = 0; i < 12; i++) {
    out = ALPHABET[Number(bits & 31n)] + out;
    bits >>= 5n;
  }
  return out;
}

/** Normalises a typed reference: upper case, spaces and hyphens removed, I/L → 1 and O → 0. */
export function normaliseRef(input: string): string {
  return input
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0');
}

export const REF = /^[0-9A-HJKMNP-TV-Z]{12}$/;
