/**
 * 032: members' QRZ logbook keys (research R4, R5). A key kept on the site is sealed with AES-GCM
 * under the Worker secret QRZ_KEY_SECRET, bound to its link's row; every key, kept or not, is known
 * to the site only as a salted hash used to spot the same logbook linked twice. Keys are never
 * logged, audited or returned.
 */
import { openSecret, sealSecret } from '@sdarc/radio-kit/auth';
import { sha256Hex } from '@sdarc/radio-kit/ham';
import type { WorkerEnv } from '../env.js';

const INFO = 'qrz-key';
const SHAPE = /^[A-Z0-9-]{8,64}$/;

/** The key as QRZ shows it, trimmed and upper-cased, or null if it can't be one. */
export function normaliseKey(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const k = input.trim().toUpperCase();
  return SHAPE.test(k) ? k : null;
}

export const siteKeysOn = (env: Pick<WorkerEnv, 'QRZ_KEY_SECRET'>): boolean => !!env.QRZ_KEY_SECRET;

const aad = (linkId: number) => `qrz-link:${linkId}`;

function secret(env: Pick<WorkerEnv, 'QRZ_KEY_SECRET'>): string {
  if (!env.QRZ_KEY_SECRET) throw new Error('QRZ_KEY_SECRET is not set.');
  return env.QRZ_KEY_SECRET;
}

export async function sealKey(env: Pick<WorkerEnv, 'QRZ_KEY_SECRET'>, linkId: number, key: string): Promise<string> {
  return sealSecret(normaliseKey(key) ?? key, secret(env), aad(linkId), INFO);
}

export async function openKey(
  env: Pick<WorkerEnv, 'QRZ_KEY_SECRET'>,
  link: { id: number; sealed_key: string | null },
  secretOverride?: string,
): Promise<string> {
  if (!link.sealed_key) throw new Error('This link keeps no key on the site.');
  return openSecret(link.sealed_key, secretOverride ?? secret(env), aad(link.id), INFO);
}

/** Salted with the installation's IP_HASH_SALT, so a hash can't be matched across sites. */
export async function keyHash(env: Pick<WorkerEnv, 'IP_HASH_SALT' | 'INSTALLATION_ID'>, key: string): Promise<string> {
  const salt = env.IP_HASH_SALT ?? env.INSTALLATION_ID ?? '';
  return sha256Hex(`qrz-key-hash\u0000${salt}\u0000${normaliseKey(key) ?? key.trim().toUpperCase()}`);
}

export const keyTail = (key: string): string => (normaliseKey(key) ?? key.trim().toUpperCase()).slice(-4);
