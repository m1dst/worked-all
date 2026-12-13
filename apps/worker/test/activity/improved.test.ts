/** 030 T007 (research R10a): "members whose score went up" counts each member once per scheme per week. */
import { env } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';
import g4oed1200 from '../fixtures/logs/g4oed-1200.adi?raw';
import { DAY, registerAs, type Client } from '../client.js';
import { resetDb } from '../helpers.js';
import { isoWeek } from '../../src/public/snapshot.js';
import { finishAll, NOW, recordsOf, setupWae, upload } from '../scoring-helpers.js';

const records = recordsOf(g4oed1200);
let c: Client;
const improved = async (week = isoWeek(NOW)) =>
  (await env.DB.prepare("SELECT improved FROM activity_weeks WHERE contest_id = 'wae-2027' AND week = ?1").bind(week).first<{ improved: number }>())
    ?.improved ?? 0;

beforeEach(async () => {
  await resetDb();
  await setupWae(['G4OED', 'M0ACQ']);
  ({ c } = await registerAs('G4OED', { now: NOW }));
});

describe('members whose score went up', () => {
  it('counts a member once a week however many uploads add credits, and not for an upload that adds none', async () => {
    const earlier = NOW - 7 * DAY;
    c.now = earlier;
    await finishAll(c, (await upload(c, records.slice(0, 40))).importId);
    expect(await improved(isoWeek(earlier))).toBe(1);
    c.now = earlier + 60;
    await finishAll(c, (await upload(c, records.slice(40, 80))).importId);
    expect(await improved(isoWeek(earlier))).toBe(1);
    c.now = NOW;
    await finishAll(c, (await upload(c, records.slice(0, 80))).importId);
    expect(await improved()).toBe(0);
    await finishAll(c, (await upload(c, records.slice(80, 160))).importId);
    expect(await improved()).toBe(1);
  });

  it('counts a second member separately', async () => {
    await finishAll(c, (await upload(c, records.slice(0, 40))).importId);
    const other = await registerAs('M0ACQ', { now: NOW });
    expect(other.status).toBe(201);
    await finishAll(
      other.c,
      (
        await upload(
          other.c,
          records.slice(0, 40).map((r) => ({ ...r, station: 'M0ACQ', operator: undefined })),
        )
      ).importId,
    );
    expect(await improved()).toBe(2);
  });
});
