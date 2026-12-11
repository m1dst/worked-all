# Contract: public API changes

All of these are read-only GET routes under `/api/v1`. Responses are cached by the contest's score
version, as now.

## `GET /contests/:id/results` and `GET /contests/:id/results/revisions/:n`

The response gains a `funAwards` array, which is empty when fun awards are off or none were given.

```json
{
  "funAwards": [
    {
      "kind": "grinder",
      "label": "THE GRINDER",
      "winners": [{ "callsign": "M0IEP", "certificate": "7K2M9QXR4T1B" }],
      "figure": "18,534 QSOs",
      "joint": false
    },
    {
      "kind": "mode-master",
      "label": "MODE MASTER",
      "winners": [
        { "callsign": "M0PBZ", "certificate": "…" },
        { "callsign": "M9VGP", "certificate": "…" }
      ],
      "figure": "7 modes",
      "joint": true
    }
  ]
}
```

- **Order:** kinds are in table order, and each kind's winners are by callsign.
- **Before final:** a contest that isn't final has no revision, so these routes behave as now and
  carry no `funAwards`.
- **Earlier revisions:** a revision's `funAwards` are that revision's.

## `GET /certificates/:ref`

A fun certificate is public and returns:

```json
{
  "ref": "7K2M9QXR4T1B",
  "kind": "fun",
  "contest": { "id": "scrabble-2026", "title": "Scrabble 2026" },
  "callsign": "M0IEP",
  "award": "THE GRINDER",
  "figure": "18,534 QSOs",
  "joint": false,
  "unofficial": true,
  "revision": 1,
  "resultsDate": "2026-12-…",
  "current": true
}
```

## `GET /verify/:ref`

For a fun certificate, the response has `kind: "fun"`, `unofficial: true`, the award label, the
figure, the callsign, the contest, the revision and the existing `current` / superseded fields.

## `GET /contests/:id/fun-certificates`

This route is new and public. It returns the current revision's fun certificates in table order,
each in the `/certificates/:ref` shape:

```json
{ "contest": { "id": "…", "title": "…" }, "revision": 1, "certificates": [ … ] }
```

It returns 404 if the contest isn't final. It returns an empty list when fun awards are off.

## `GET /organiser/contests/:id` (organiser only)

The response gains `funAwards: { enabled: boolean, leftOut: string[] } | null`, shown read-only on
the organiser's contest page with the command to change it.

## SPA routes

| Route | What it shows |
|---|---|
| `/certificates/:ref` | the existing page, with a fun variant |
| `/contests/:id/fun-certificates` | new print-all page, one certificate per A4 landscape page |
