/** 029 (data-model.md "Choice"): who sees a member's Year on the Air, and the years they have. */
import { codes } from '../http/errors.js';

export const CHOICES = ['public', 'private', 'none'] as const;
export type WrappedChoice = (typeof CHOICES)[number];

export function parseChoice(body: Record<string, unknown>): WrappedChoice {
  const v = body.choice;
  if (typeof v !== 'string' || !(CHOICES as readonly string[]).includes(v))
    throw codes.fail('VALIDATION_FAILED', 'Choose public, private or none.', { field: 'choice' });
  return v as WrappedChoice;
}

/** Saves the choice and audits the change (a no-op change is still recorded, like other saves). */
export async function setChoice(db: D1Database, playerId: number, choice: WrappedChoice, now: number): Promise<void> {
  const before = await db
    .prepare('SELECT callsign, wrapped_choice FROM players WHERE id = ?1')
    .bind(playerId)
    .first<{ callsign: string; wrapped_choice: string }>();
  if (!before) throw codes.fail('NOT_FOUND', 'No such member.');
  await db.batch([
    db.prepare('UPDATE players SET wrapped_choice = ?2, updated_at = ?3 WHERE id = ?1').bind(playerId, choice, now),
    db
      .prepare("INSERT INTO audit_log (at, actor, action, target, reason, detail_json) VALUES (?1, ?2, 'me.wrapped_choice', ?3, NULL, ?4)")
      .bind(now, `entrant:${playerId}`, before.callsign, JSON.stringify({ from: before.wrapped_choice, to: choice })),
  ]);
}

/** For `/me`: the member's choice and the years with a story showing. */
export async function myWrapped(db: D1Database, playerId: number): Promise<{ choice: WrappedChoice; years: number[] }> {
  const r = await db
    .prepare(
      `SELECT p.wrapped_choice AS choice,
              (SELECT json_group_array(year) FROM (SELECT m.year FROM wrapped_members m JOIN wrapped_years y ON y.year = m.year AND y.showing = 1
                WHERE m.player_id = p.id ORDER BY m.year)) AS years
         FROM players p WHERE p.id = ?1`,
    )
    .bind(playerId)
    .first<{ choice: WrappedChoice; years: string }>();
  return { choice: r?.choice ?? 'public', years: r ? (JSON.parse(r.years) as number[]) : [] };
}

/** The edition's preview picture, when it is showing and has one. */
export async function previewPicture(db: D1Database, year: number): Promise<{ png: Uint8Array; version: number } | null> {
  const r = await db
    .prepare('SELECT og_png, og_version FROM wrapped_years WHERE year = ?1 AND showing = 1 AND og_png IS NOT NULL')
    .bind(year)
    .first<{ og_png: ArrayBuffer; og_version: number }>();
  // D1 gives a BLOB back as an array of numbers (as the avatar route handles it).
  return r ? { png: new Uint8Array(r.og_png), version: r.og_version } : null;
}
