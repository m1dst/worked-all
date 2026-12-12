/**
 * 027 (research R3, R5; contracts/http.md `PUT /me/avatar`): the checks on a photo before it is
 * stored. The browser's own checks are a convenience; these decide. Each rendition must be a data
 * URI whose declared type is what its bytes are, a single still picture with no hidden details
 * (radio-kit `inspectRaster`), exactly its size and within its byte limit; both must share a type.
 */
import { inspectRaster, RASTER_TYPES, type RasterType } from '@sdarc/radio-kit/image';
import { codes } from '../http/errors.js';
import { LARGE, SMALL } from './limits.js';

export interface CheckedAvatar {
  type: RasterType;
  large: Uint8Array;
  small: Uint8Array;
  /** Hex SHA-256 of the large rendition, for the audit trail (R13). */
  sha256: string;
}

const RENDITIONS = { large: LARGE, small: SMALL } as const;
type Field = keyof typeof RENDITIONS;
const DATA_URI = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]*={0,2})$/;

const refuse = (field: Field, message: string) => codes.fail('VALIDATION_FAILED', message, { field });
const nice = (n: number) => n.toLocaleString('en-GB');
const label = (field: Field) => (field === 'large' ? 'The large picture' : 'The small picture');

function decode(field: Field, value: unknown): { declared: string; bytes: Uint8Array } {
  const m = typeof value === 'string' ? DATA_URI.exec(value) : null;
  if (!m) throw refuse(field, `${label(field)} is missing or isn't a picture.`);
  let bin: string;
  try {
    bin = atob(m[2]!);
  } catch {
    throw refuse(field, `${label(field)} isn't a picture.`);
  }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { declared: m[1]!, bytes };
}

function checkOne(field: Field, value: unknown): { type: RasterType; bytes: Uint8Array } {
  const { declared, bytes } = decode(field, value);
  const r = inspectRaster(bytes);
  if (!r.ok) throw refuse(field, `${label(field)} ${r.reason}.`);
  if (!(RASTER_TYPES as readonly string[]).includes(declared)) throw refuse(field, `${label(field)} must be a PNG, JPEG or WebP picture.`);
  if (declared !== r.type) throw refuse(field, `${label(field)} says it is ${declared} but is ${r.type}.`);
  const want = RENDITIONS[field];
  if (r.width !== want.size || r.height !== want.size)
    throw refuse(field, `${label(field)} must be ${want.size} × ${want.size} pixels; it is ${r.width} × ${r.height}.`);
  if (bytes.length > want.maxBytes) throw refuse(field, `${label(field)} is ${nice(bytes.length)} bytes; the limit is ${nice(want.maxBytes)} bytes.`);
  return { type: r.type, bytes };
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)));
  return [...d].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export async function checkAvatarBody(body: unknown): Promise<CheckedAvatar> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw refuse('large', 'Send the large and small pictures.');
  const b = body as Record<string, unknown>;
  const large = checkOne('large', b.large);
  const small = checkOne('small', b.small);
  if (large.type !== small.type) throw refuse('small', 'Both pictures must be the same type.');
  return { type: large.type, large: large.bytes, small: small.bytes, sha256: await sha256Hex(large.bytes) };
}

/** The stored picture checked again on its way out (FR-013): its type and size must still hold. */
export function stillValid(field: Field, type: string, bytes: Uint8Array): boolean {
  const r = inspectRaster(bytes);
  const want = RENDITIONS[field];
  return r.ok && r.type === type && r.width === want.size && r.height === want.size && bytes.length <= want.maxBytes;
}
