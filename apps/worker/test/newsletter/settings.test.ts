/** 031 T010 (US1; FR-001, FR-003, FR-005d): the newsletter's settings and their audit rows. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  loadNewsletterSettings,
  parseNote,
  parseOrigin,
  removeAddressStmts,
  setAddressStmts,
  setNoteStmts,
  setQuietStmts,
} from '../../src/newsletter/settings.js';
import { resetDb } from '../helpers.js';

const db = () => env.DB;
const who = { actor: 'organiser:G4TST', reason: 'the club list', now: 1000 };
const audit = async () => (await db().prepare("SELECT * FROM audit_log WHERE action LIKE 'newsletter.%' ORDER BY id").all()).results;

beforeEach(() => resetDb(env.DB));

describe('newsletter settings', () => {
  it('start empty: no address, quiet weeks send nothing', async () => {
    expect(await loadNewsletterSettings(db())).toEqual({ to: null, quiet: 'skip', origin: null, note: null, status: null });
  });

  it('set the address and origin; the audit row never holds the address', async () => {
    await db().batch(setAddressStmts(db(), 'club@groups.example', 'https://wa.club.example', who));
    expect(await loadNewsletterSettings(db())).toMatchObject({ to: 'club@groups.example', origin: 'https://wa.club.example' });
    await db().batch(removeAddressStmts(db(), { ...who, now: 2000 }));
    expect((await loadNewsletterSettings(db())).to).toBeNull();
    const rows = await audit();
    expect(rows.map((r) => (r as { detail_json: string }).detail_json)).toEqual(['{"set":true}', '{"set":false}']);
    expect(JSON.stringify(rows)).not.toContain('groups.example');
  });

  it('quiet weeks: skip or short', async () => {
    await db().batch(setQuietStmts(db(), 'short', who));
    expect((await loadNewsletterSettings(db())).quiet).toBe('short');
  });

  it('a note of 1–1,000 characters, cleared by an empty one; its text stays out of the audit log', async () => {
    await db().batch(setNoteStmts(db(), 'Field Day on Saturday!', '2027-W09', who));
    expect((await loadNewsletterSettings(db())).note).toEqual({ week: '2027-W09', text: 'Field Day on Saturday!' });
    await db().batch(setNoteStmts(db(), null, '2027-W09', who));
    expect((await loadNewsletterSettings(db())).note).toBeNull();
    expect(JSON.stringify(await audit())).not.toContain('Field Day');
    expect(parseNote('  x  ')).toBe('x');
    expect(parseNote('')).toBeNull();
    expect(parseNote('x'.repeat(1001))).toBeUndefined();
  });

  it('an origin is https (or local http) with no path', () => {
    expect(parseOrigin('https://wa.club.example/organiser')).toBe('https://wa.club.example');
    expect(parseOrigin('http://localhost:8790/x')).toBe('http://localhost:8790');
    expect(parseOrigin('http://wa.club.example')).toBeNull();
    expect(parseOrigin('nope')).toBeNull();
  });
});
