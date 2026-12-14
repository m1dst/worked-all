/** 032 T019: one page of QRZ records through the upload path (research R3, R7; FR-008, FR-008b, FR-008c, FR-008f; SC-002). */
import { env } from 'cloudflare:test';
import { parseAdif, recordToQsoInput } from '@sdarc/radio-kit/adif';
import { beforeEach, describe, expect, it } from 'vitest';
import { processPage, QRZ_PAGE } from '../../src/qrz/pull.js';
import { createD1RefStore } from '../../src/refdata/d1-store.js';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import { registerAs, type Client } from '../client.js';
import { resetDb } from '../helpers.js';
import { NOW, playerId, setupWae, upload } from '../scoring-helpers.js';

const db = () => env.DB;
const LINES = g4oed1200.split(/<EOH>/i)[1]!.trim().split(/\r?\n/);

/** A QRZ reply's ADIF: each record carries its log id, as QRZ sends it. */
const qrzAdif = (lines: string[], firstLogid = 1) =>
  lines.map((l, i) => `<APP_QRZLOG_LOGID:${String(firstLogid + i).length}>${firstLogid + i} ${l}`).join('\n');

let c: Client;
let pid: number;
let tokens = 0;
const LINK = () => ({ id: 1, player_id: pid, callsign: 'G4OED' });
const page = (adif: string, link = LINK(), importToken = `qrz-test-${++tokens}`) =>
  processPage(db(), createD1RefStore(db()), link, adif, { playerCallsign: 'G4OED', now: NOW, importToken });

const credits = async () =>
  (
    await db()
      .prepare(
        'SELECT contest_id, board, key, fingerprint, qso_at, call, points, dims_json, bucket, multiplier_label FROM credits WHERE player_id = ?1 ORDER BY contest_id, board, key',
      )
      .bind(pid)
      .all()
  ).results;
const records = async () =>
  (await db().prepare('SELECT logid, fingerprint FROM qrz_records WHERE link_id = 1 ORDER BY logid').all<{ logid: number; fingerprint: string }>()).results;

async function setup(): Promise<void> {
  await resetDb();
  await setupWae(['G4OED']);
  ({ c } = await registerAs('G4OED', { now: NOW }));
  pid = await playerId('G4OED');
  await db()
    .prepare(
      "INSERT INTO qrz_links (id, player_id, callsign, storage, key_hash, first_from, created_at) VALUES (1, ?1, 'G4OED', 'device', ?2, '2027-01-01', 0)",
    )
    .bind(pid, 'a'.repeat(64))
    .run();
}

describe('a page of QRZ records', () => {
  beforeEach(setup);

  it('scores exactly as the same records uploaded as ADIF (SC-002)', async () => {
    const adif = qrzAdif(LINES.slice(0, QRZ_PAGE));
    const r = await page(adif);
    expect(r).toMatchObject({ fetched: QRZ_PAGE, highestLogid: QRZ_PAGE, changed: 0 });
    expect(r.added + r.duplicate + r.dropped + r.mismatched + r.unreadable).toBe(QRZ_PAGE);
    expect(r.added).toBeGreaterThan(0);
    const pulled = await credits();
    expect((await records()).length).toBe(r.added + r.duplicate);
    const source = await db().prepare('SELECT source, status FROM imports WHERE id = ?1').bind(r.importId).first();
    expect(source).toEqual({ source: 'qrz:G4OED', status: 'completed' });

    await setup();
    await upload(
      c,
      parseAdif(`<EOH>\n${adif}`).records.map((x) => recordToQsoInput(x, { extended: true })),
    );
    expect(pulled).toEqual(await credits());
  });

  it('gives a record with no station the link’s callsign, even an alias', async () => {
    await db().prepare("INSERT INTO player_aliases (player_id, callsign, status, created_at) VALUES (?1, 'M7OED', 'approved', 0)").bind(pid).run();
    const bare = '<CALL:6>DL1XYZ <QSO_DATE:8>20270301 <TIME_ON:4>1200 <BAND:3>20m <MODE:2>CW <EOR>';
    const op = '<CALL:6>DL2XYZ <QSO_DATE:8>20270302 <TIME_ON:4>1200 <BAND:3>20m <MODE:2>CW <OPERATOR:5>G4OED <EOR>';
    const r = await page(qrzAdif([bare, op]), { ...LINK(), callsign: 'M7OED' });
    expect(r.added).toBe(2);
    const rows = (await db().prepare('SELECT worked_call, station_call, station_source FROM contacts ORDER BY worked_call').all()).results;
    expect(rows).toEqual([
      { worked_call: 'DL1XYZ', station_call: 'M7OED', station_source: 'station_callsign' },
      { worked_call: 'DL2XYZ', station_call: 'G4OED', station_source: 'operator' },
    ]);
  });

  it('drops what can’t count and keeps no trace of it but the position (FR-008f)', async () => {
    const outside = '<CALL:6>DL3XYZ <QSO_DATE:8>20260101 <TIME_ON:4>1200 <BAND:3>20m <MODE:2>CW <STATION_CALLSIGN:5>G4OED <EOR>';
    const theirs = '<CALL:6>DL4XYZ <QSO_DATE:8>20270301 <TIME_ON:4>1200 <BAND:3>20m <MODE:2>CW <STATION_CALLSIGN:5>G9ZZZ <EOR>';
    const broken = '<CALL:6>DL5XYZ <QSO_DATE:8>20270301 <TIME_ON:4>1200 <MODE:2>CW <STATION_CALLSIGN:5>G4OED <EOR>';
    const r = await page(qrzAdif([outside, theirs, broken], 40));
    expect(r).toMatchObject({ fetched: 3, added: 0, dropped: 1, mismatched: 1, unreadable: 1, highestLogid: 42 });
    expect((await db().prepare('SELECT count(*) AS n FROM contacts').first<{ n: number }>())?.n).toBe(0);
    expect(await records()).toEqual([]);
  });

  it('an edited record replaces its contact and sets the old one aside (R7)', async () => {
    const before = '<CALL:6>DL1XYZ <QSO_DATE:8>20270301 <TIME_ON:4>1200 <BAND:3>20m <MODE:2>CW <STATION_CALLSIGN:5>G4OED <EOR>';
    const after = '<CALL:6>DL1XYZ <QSO_DATE:8>20270301 <TIME_ON:4>1215 <BAND:3>20m <MODE:2>CW <STATION_CALLSIGN:5>G4OED <EOR>';
    await page(qrzAdif([before], 5));
    const [first] = await records();
    const r = await page(qrzAdif([after], 5));
    expect(r).toMatchObject({ added: 1, changed: 1 });
    const [now] = await records();
    expect(now?.fingerprint).not.toBe(first?.fingerprint);
    const out = (await db().prepare('SELECT contest_id, fingerprint FROM contact_exclusions').all()).results;
    expect(out).toEqual([{ contest_id: 'wae-2027', fingerprint: first?.fingerprint }]);
    const asked = (await db().prepare("SELECT detail_json FROM rescore_requests WHERE kind = 'entrant'").all<{ detail_json: string }>()).results;
    expect(asked.map((x) => JSON.parse(x.detail_json))).toContainEqual({ player: pid, cause: 'qrz' });
  });

  it('the same page sent again with its token adds nothing', async () => {
    const adif = qrzAdif(LINES.slice(0, 10));
    const a = await page(adif, LINK(), 'qrz-test-same');
    const b = await page(adif, LINK(), 'qrz-test-same');
    expect(b.importId).toBe(a.importId);
    expect(b).toMatchObject({ added: 0, changed: 0, contests: [] });
  });
});
