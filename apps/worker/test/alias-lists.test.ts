/**
 * 040 US4 (FR-009, FR-009a; research R5): a list entry under any approved callsign counts for
 * eligibility and group. The group comes from the first callsign, primary then aliases
 * alphabetically, with a grouped entry; within a callsign, the rule's lists in order.
 */
import { env } from 'cloudflare:test';
import { checkEntry, type Contest } from '@worked-all/rules-engine';
import { SHIPPED_LISTS, shippedSnapshot } from '@worked-all/refdata';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from './fixtures/logs/g4oed-1200.adi?raw';
import { addAlias, revokeAlias } from '../src/entrants/aliases.js';
import { switchPrimary } from '../src/entrants/primary.js';
import { heldInOrder, listContext, listsFor, listsFromRows } from '../src/entries/context.js';
import { enter } from '../src/entries/service.js';
import { aliasesOf } from '../src/entries/store.js';
import { createD1RefStore } from '../src/refdata/d1-store.js';
import { addOverride } from '../src/refdata/lists.js';
import { scoringStep } from '../src/scoring/scheduled.js';
import { DAY, registerAs, setSetting, T0 } from './client.js';
import { resetDb } from './helpers.js';
import { expectRebuildEqual, finishAll, NOW, playerId, recordsOf, setupWae, upload, wae2027 } from './scoring-helpers.js';

const db = () => env.DB;
const WAE = wae2027 as unknown as Contest;
const LISTED = T0 - 30 * DAY;

async function list(name: 'members' | 'invited', call: string, group?: string) {
  await addOverride(createD1RefStore(db()), { list: name, call, ...(group ? { group } : {}), from: LISTED, reason: 'test', author: 'test', now: LISTED });
}

async function account(call: string, aliases: string[] = []) {
  await registerAs(call, { now: NOW });
  const id = await playerId(call);
  for (const a of aliases) await addAlias(db(), { playerId: id, alias: a, organiser: 'M0ORG', reason: 'second licence', now: NOW - DAY });
  return id;
}

/** Group and lists for the account as it stands, through the same functions entering and scoring use. */
async function membership(id: number, contest: Contest = WAE) {
  const p = (await db().prepare('SELECT callsign FROM players WHERE id = ?1').bind(id).first<{ callsign: string }>())!;
  const aliases = await aliasesOf(db(), id);
  const lists = await listsFor(db(), contest, { playerId: id, callsign: p.callsign, aliases }, NOW);
  const lc = listContext(contest, lists, heldInOrder(p.callsign, aliases), NOW);
  const ctx = { entrantId: String(id), callsign: p.callsign, aliases, group: lc.group, declarations: {}, lists: lc.lists, firstUploadAt: null };
  return { ...lc, eligible: checkEntry(contest, ctx, lists).eligible };
}

async function runScoring() {
  for (let i = 0; i < 200; i++) if (!(await scoringStep(db(), NOW)).again) break;
}

beforeEach(async () => {
  await resetDb();
  await setupWae([]);
  await setSetting('registration.mode', 'open');
});

describe('lists count any approved callsign', () => {
  it('a switch keeps the entrant eligible and in the same group', async () => {
    await list('invited', '2E0WHQ', 'ANDOVER');
    const id = await account('2E0WHQ', ['M9WHQ']);
    await enter(db(), { contestId: 'wae-2027', entrant: { playerId: id, callsign: '2E0WHQ' }, actor: { kind: 'entrant', playerId: id }, now: NOW });
    const grp = async () =>
      (await db().prepare("SELECT grp FROM entries WHERE contest_id = 'wae-2027' AND player_id = ?1").bind(id).first<{ grp: string }>())!.grp;
    expect(await grp()).toBe('ANDOVER');

    await switchPrimary(db(), { playerId: id, to: 'M9WHQ', actor: `entrant:${id}`, reason: null, now: NOW, by: 'entrant' });
    await runScoring();
    expect(await grp()).toBe('ANDOVER');
    expect(await membership(id)).toEqual({ group: 'ANDOVER', lists: ['invited'], eligible: true });
  });

  it('an approved alias on members makes the entrant a member, for inList and against notInList', async () => {
    await list('members', 'G4XYZ');
    const id = await account('M0XYZ', ['G4XYZ']);
    expect(await membership(id)).toMatchObject({ lists: ['members'], eligible: true });

    // notInList: the engine reads the same `lists`, so an alias on members fails "not a member". (The
    // Worker loads only lists named by inList/list, a gap that predates 040; this checks the engine side.)
    const notMembers = { ...WAE, entry: { ...WAE.entry, entrants: { callsign: { notInList: 'members' } } } } as Contest;
    const ctx = { entrantId: String(id), callsign: 'M0XYZ', aliases: ['G4XYZ'], group: null, declarations: {}, lists: ['members'], firstUploadAt: null };
    expect(checkEntry(notMembers, ctx, {}).eligible).toBe(false);

    // Entering as the entrant checks the rule.
    const r = await enter(db(), { contestId: 'wae-2027', entrant: { playerId: id, callsign: 'M0XYZ' }, actor: { kind: 'entrant', playerId: id }, now: NOW });
    expect(r).toMatchObject({ ok: true, created: true });
  });

  it('without an approved alias, the same entrant is not a member', async () => {
    await list('members', 'G4XYZ');
    const id = await account('M0XYZ');
    expect(await membership(id)).toEqual({ group: null, lists: [], eligible: false });
  });

  it('the primary decides the group; with no primary entry, the first alias alphabetically', async () => {
    await list('invited', 'M0ABC', 'ANDOVER');
    await list('invited', 'G4ABC', 'SWINDON');
    const both = await account('M0ABC', ['G4ABC']);
    expect(await membership(both)).toEqual({ group: 'ANDOVER', lists: ['invited'], eligible: true });

    await list('invited', 'G4ZZZ', 'ANDOVER');
    await list('invited', 'G4AAA', 'SWINDON');
    const aliasesOnly = await account('M0NOT', ['G4ZZZ', 'G4AAA']);
    expect(await membership(aliasesOnly)).toEqual({ group: 'SWINDON', lists: ['invited'], eligible: true });
  });

  it('across lists, callsign order comes before list order', async () => {
    // members comes before invited in the WAE rule; the alias's members group must not beat the primary's.
    await list('members', 'G4ABC', 'MEMBERCLUB');
    await list('invited', 'M0ABC', 'ANDOVER');
    const id = await account('M0ABC', ['G4ABC']);
    expect(await membership(id)).toEqual({ group: 'ANDOVER', lists: ['invited', 'members'], eligible: true });
  });

  it('shipped lists match aliases too', () => {
    const name = Object.keys(SHIPPED_LISTS)[0]!;
    const value = shippedSnapshot(name).entries[0]!.value;
    const contest = { ...WAE, entry: { ...WAE.entry, entrants: { callsign: { inList: name } } } } as Contest;
    expect(listsFromRows(contest, [], ['M0XYZ', value])[name]!.entries.map((e) => e.value)).toEqual([value]);
    expect(listsFromRows(contest, [], ['M0XYZ'])[name]!.entries).toEqual([]);
  });

  it('a revoked alias no longer counts', async () => {
    await list('members', 'G4XYZ');
    const id = await account('M0XYZ', ['G4XYZ']);
    await revokeAlias(db(), { alias: 'G4XYZ', organiser: 'M0ORG', reason: 'licence lapsed', now: NOW });
    await runScoring();
    expect(await membership(id)).toEqual({ group: null, lists: [], eligible: false });
  });

  it("a requested or rejected alias's list entry does not count", async () => {
    await list('members', 'G4REQ');
    await list('members', 'G4REJ');
    const id = await account('M0XYZ');
    await db()
      .prepare(
        `INSERT INTO alias_requests (player_id, callsign, status, requested_at, decided_at) VALUES
           (?1, 'G4REQ', 'requested', ?2, NULL), (?1, 'G4REJ', 'rejected', ?2, ?2)`,
      )
      .bind(id, NOW)
      .run();
    expect(await membership(id)).toEqual({ group: null, lists: [], eligible: false });
  });

  it("a list change adding an alias's callsign re-scores that account", async () => {
    const id = await account('M0XYZ', ['G4XYZ']);
    await enter(db(), { contestId: 'wae-2027', entrant: { playerId: id, callsign: 'M0XYZ' }, actor: { kind: 'organiser', name: 'M0ORG' }, now: NOW });
    await runScoring();
    await db().prepare('DELETE FROM scoring_jobs').run();
    await addOverride(createD1RefStore(db()), { list: 'members', call: 'G4XYZ', reason: 'joined', author: 'test', now: NOW });
    await runScoring();
    const jobs = (await db().prepare("SELECT player_id FROM scoring_jobs WHERE cause = 'list'").all<{ player_id: number }>()).results;
    expect(jobs.map((j) => j.player_id)).toContain(id);
  });
});

describe('scoring with aliases on lists', () => {
  it('a full rebuild equals incremental scoring after uploads and a switch', async () => {
    await list('members', 'M9OED');
    const { c } = await registerAs('G4OED', { now: NOW });
    const id = await playerId('G4OED');
    await addAlias(db(), { playerId: id, alias: 'M9OED', organiser: 'M0ORG', reason: 'second licence', now: NOW - DAY });
    const { importId } = await upload(c, recordsOf(g4oed1200));
    await finishAll(c, importId);
    await runScoring();
    await expectRebuildEqual('wae-2027', id);

    await switchPrimary(db(), { playerId: id, to: 'M9OED', actor: `entrant:${id}`, reason: null, now: NOW, by: 'entrant' });
    await runScoring();
    await expectRebuildEqual('wae-2027', id);
  });
});
