/** 033 T015: migration 0019 stores a Year on the Air soundtrack in chunks of at most 96 KiB (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from '../helpers.js';

const chunk = (seq: number, size: number) => env.DB.prepare('INSERT INTO soundtrack_chunks (seq, bytes) VALUES (?1, ?2)').bind(seq, new Uint8Array(size)).run();

describe('migration 0019_soundtrack', () => {
  beforeEach(() => resetDb());

  it('keeps chunks numbered 0–20', async () => {
    await chunk(0, 10);
    await chunk(20, 10);
    await expect(chunk(-1, 10)).rejects.toThrow(/CHECK/);
    await expect(chunk(21, 10)).rejects.toThrow(/CHECK/);
  });

  it('keeps each chunk to 1–98,304 bytes', async () => {
    await chunk(0, 98_304);
    await expect(chunk(1, 98_305)).rejects.toThrow(/CHECK/);
    await expect(chunk(2, 0)).rejects.toThrow(/CHECK/);
  });

  it('allows one row per chunk number', async () => {
    await chunk(3, 1);
    await expect(chunk(3, 1)).rejects.toThrow(/UNIQUE|PRIMARY/);
  });
});
