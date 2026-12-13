# Data model: Weekly club newsletter

Migration `0021_newsletter.sql`. Additive apart from two table rebuilds that only widen a CHECK list.
Forward-only; the rollback is to deploy the earlier Worker and leave the new table and columns, or
restore the pre-deploy backup.

## Settings (existing `settings` table)

| Key | Value | Notes |
|---|---|---|
| `newsletter.to` | the list address, normalised (`normaliseEmail`, 024) | Absent: no issue is prepared or sent (US1 scenario 4). Audited as `newsletter.address`, detail `{"set": true\|false}`, never the address |
| `newsletter.quiet` | `"skip"` (default) or `"short"` | A week with no uploads: send nothing, or a short issue with Coming up and the leaderboards (FR-003) |
| `newsletter.origin` | `https://…`, no path | Set from the organiser's request when the address is set or a test is sent (research R9) |
| `newsletter.note` | `{ "week": "2027-W09", "text": "…" }`, text 1–1,000 characters | The organiser's note for the next issue (FR-005d). Cleared when that issue is sent. Audited as `newsletter.note` |

## `newsletter_issues` (new)

```sql
CREATE TABLE newsletter_issues (
  week         TEXT PRIMARY KEY CHECK (length(week) = 8),        -- ISO week, "2027-W09"
  state        TEXT NOT NULL CHECK (state IN ('preparing', 'prepared', 'held', 'sent', 'failed', 'skipped')),
  cursor       TEXT CHECK (cursor IS NULL OR length(cursor) <= 64), -- the next section to gather
  gathered_at  INTEGER,                                             -- when the figures were last gathered
  facts_json   TEXT CHECK (facts_json IS NULL OR (json_valid(facts_json) AND length(facts_json) <= 65536)),
  note         TEXT CHECK (note IS NULL OR length(note) <= 1000),
  subject      TEXT CHECK (subject IS NULL OR length(subject) <= 200),
  html         TEXT CHECK (html IS NULL OR length(html) <= 102400),
  text         TEXT CHECK (text IS NULL OR length(text) <= 51200),
  acted_by     TEXT,                                                -- 'organiser:<callsign>' or 'job'
  reason       TEXT CHECK (reason IS NULL OR length(reason) <= 300),
  attempts     INTEGER NOT NULL DEFAULT 0,
  sent_at      INTEGER,
  failure      TEXT CHECK (failure IS NULL OR length(failure) <= 200), -- the error code, never the address
  updated_at   INTEGER NOT NULL
) WITHOUT ROWID;
```

- `facts_json` holds the gathered figures (below); the HTML and text are rendered from it and the
  note, so changing the note re-renders without gathering again.
- `html` stays under 100 KB so Gmail doesn't clip it (research R8).
- Rows older than 12 weeks are deleted by the prune job.

### States

```text
(none) ──prepare (Sun 20:00)──▶ preparing ──last section──▶ prepared
prepared ──hold (organiser, reason)──▶ held ──release──▶ prepared
prepared ──Mon 07:00 or Send now──▶ sent        (one guarded UPDATE: only one sender wins)
prepared ──send fails──▶ prepared (attempts = 1) ──fails again──▶ failed  (notice + digest)
preparing/prepared, quiet week and quiet = skip ──▶ skipped
held at Mon 07:00 ──▶ stays held (not sent; audited when it was held)
```

An organiser's Send now on a `held` issue releases and sends it in one step. A `sent`, `failed` or
`skipped` issue can't be sent again (FR-010).

### Facts (the gathered figures)

```ts
interface IssueFacts {
  week: string;                 // "2027-W09"
  from: string; to: string;     // ISO dates of Monday and Sunday
  gatheredAt: number;
  quiet: boolean;               // no uploads this week
  numbers?: { contacts: Delta; uploaders: Delta; uploads: Delta };   // Delta = { now: number; before: number }
  wrapped?: { year: number; path: string };                           // Year on the Air published this week
  moves?: { scheme: string; title: string; path: string; leader?: string; climbers: { callsign: string; from: number; to: number }[]; more: number }[];
  newOnBoard?: { items: { callsign: string; label: string; scheme: string }[]; more: number };
  catch?: { callsign: string; label: string; scheme: string; holders: number };
  welcome?: { callsigns: string[]; more: number };
  complete?: { items: { callsign: string; what: string; scheme: string }[]; more: number };
  nearly?: { items: { callsign: string; target: string; needed: number; missing: string[]; scheme: string }[]; more: number };
  comingUp?: { at: string; text: string; path: string }[];
  results?: { scheme: string; title: string; path: string; winners: { title: string; callsign: string }[]; fun: { title: string; callsigns: string[] }[] }[];
  leaderboards: { title: string; path: string }[];
}
```

Only callsigns, counts and labels the public site already shows (FR-007). Paths are site-relative;
the renderer joins them to `newsletter.origin`.

## `activity.key` (new nullable column)

`ALTER TABLE activity ADD COLUMN key TEXT CHECK (key IS NULL OR length(key) <= 200)`: the credit's
key on its board, written by `activityStmts` from the deploy on. Older lines stay NULL and are not
considered for Catch of the week (research R7). It is never sent to the public: the public activity
view selects its columns by name.

## `job_state` (rebuilt to widen the CHECK)

Adds `'newsletter'` to the job names, and `INSERT INTO job_state (job) VALUES ('newsletter')`, as
0003, 0004 and 0010 did. `JobName` in `packages/refdata/src/types.ts` gains `'newsletter'`.

## `organiser_notices` (rebuilt to widen the CHECK)

Adds the kind `'newsletter.failed'` (research R11).

## Audit actions (`AUDIT_ACTIONS`)

`newsletter.address`, `newsletter.settings`, `newsletter.note`, `newsletter.test`, `newsletter.hold`,
`newsletter.release`, `newsletter.send` (an organiser's Send now), `newsletter.sent`,
`newsletter.failed`, `newsletter.skipped`. Targets are the ISO week; no detail holds an address.

## What is never stored

No entrant's email address (FR-002, SC-004): the only addresses are `newsletter.to` and the existing
per-organiser addresses (024).
