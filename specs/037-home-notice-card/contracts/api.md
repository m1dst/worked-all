# API (037)

## `GET /api/v1/config`

Gains one field. Everything else is unchanged.

```json
{
  "clubName": "…",
  "…": "…",
  "notice": {
    "title": "War Machines 2027",
    "text": "The club's 2027 contest runs on its own site.",
    "url": "https://warmachines.sdarc.net",
    "linkText": "Go to War Machines"
  }
}
```

- `notice` is `null` when none is stored, when the stored value is unusable, or when its last day
  has passed (UTC, the Worker's clock).
- `linkText` is always present: the stored wording, or "Go to " + `title`.
- `until` is not sent. The visitor needs only to know whether to show the notice, and the server
  has decided that.
- The response stays `Cache-Control: no-store`.

Web type: `SiteConfig.notice?: { title: string; text: string; url: string; linkText: string } | null`
in `apps/web/src/lib/site.ts`.

`GET /api/v1/home` is unchanged.
