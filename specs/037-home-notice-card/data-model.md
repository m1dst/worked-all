# Data model: Home notice card (037)

There is no migration. The notice is one row in the existing `settings` table (004), next to
`club.url` and `club.invite` (021).

## Setting `home.notice`

| Column | Value |
|---|---|
| `key` | `home.notice` |
| `value_json` | a JSON object, below |
| `updated_at` | unix seconds of the last set |

```json
{
  "title": "War Machines 2027",
  "text": "The club's 2027 contest runs on its own site.",
  "url": "https://warmachines.sdarc.net",
  "linkText": "Go to War Machines",
  "until": "2027-12-31"
}
```

### Fields and rules (FR-001, FR-002)

| Field | Required | Rule (after trimming spaces) |
|---|---|---|
| `title` | yes | 1–80 characters |
| `text` | yes | 1–200 characters |
| `url` | yes | passes radio-kit `isValidClubUrl`: http or https, a full host name, at most 200 characters, no user name or password |
| `linkText` | no | 1–40 characters; when missing, the link reads "Go to " + `title` |
| `until` | no | `YYYY-MM-DD`, a real calendar date (2027-02-30 is refused) |

Text is plain: it is rendered as text, never as HTML, so no further escaping rule is needed.

### Reading it

- `parseNotice(value)` returns a `HomeNotice` (the fields above, with `linkText` filled in and
  `until` kept or null), or `null` if any rule fails.
- `loadSettings` sets `Settings.notice` from it. An unusable stored value gives `null` and logs
  `{"event":"settings.notice_invalid"}`, as `wrapped.music` does.
- `noticeShowing(notice, now)` is true when `until` is null, or when `now` is before the end of
  the `until` day (`until` + `T24:00:00Z`).

### States

```text
none ──set──▶ showing ──(until day passes)──▶ lapsed
  ▲             │ ▲                              │
  └───clear─────┘ └──────────set─────────────────┘
lapsed ──clear──▶ none
```

A lapsed notice stays stored until it is cleared or replaced, so `show` can report it.

### Audit (FR-003)

Each write goes in one batch with an `audit_log` row, made by the existing `audit()` helper:

| Action | Target | Details |
|---|---|---|
| `settings.notice` | `home.notice` | the stored object |
| `settings.notice-clear` | `home.notice` | — |

Both record the organiser and the `--reason`.

## Rollback

Delete the row (`settings notice clear`, or `DELETE FROM settings WHERE key = 'home.notice'`). If
the code is reverted, the row is ignored, because `loadSettings` reads only the keys it knows.
