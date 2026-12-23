/** 038 T003: migration 0024 widens organiser_notices' kinds and indexes audit_log by target (data-model.md). */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './helpers.js';

const db = () => env.DB;
const notice = (kind: string, text = 'x') => db().prepare('INSERT INTO organiser_notices (at, kind, text) VALUES (1, ?1, ?2)').bind(kind, text).run();

async function indexColumns(table: string, index: string): Promise<string[] | null> {
  const list = (await db().prepare(`PRAGMA index_list(${table})`).all<{ name: string }>()).results;
  if (!list.some((i) => i.name === index)) return null;
  return (await db().prepare(`PRAGMA index_info(${index})`).all<{ seqno: number; name: string }>()).results
    .sort((a, b) => a.seqno - b.seqno)
    .map((c) => c.name);
}

describe('migration 0024_account_actions', () => {
  beforeEach(() => resetDb(env.DB));

  it('organiser_notices takes the three account kinds and keeps the existing five', async () => {
    for (const kind of [
      'entrant.suspend',
      'entrant.restore',
      'entrant.delete',
      'organiser.grant',
      'organiser.remove',
      'email.failed',
      'digest.failed',
      'newsletter.failed',
    ])
      await notice(kind);
    await expect(notice('entrant.other')).rejects.toThrow(/CHECK/);
    await expect(notice('entrant.delete', 'x'.repeat(301))).rejects.toThrow(/CHECK/);
    await notice('entrant.delete', 'x'.repeat(300));
  });

  it('indexes audit_log by (target, at) and keeps organiser_notices_at', async () => {
    expect(await indexColumns('audit_log', 'audit_log_target')).toEqual(['target', 'at']);
    expect(await indexColumns('organiser_notices', 'organiser_notices_at')).toEqual(['at']);
  });
});
