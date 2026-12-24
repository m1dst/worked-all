# Contract: radio-kit v0.12.0, sign-in under approved aliases

Repository `radio-kit` (`L:\Projects\Radio\SDARC\radio-kit`), from v0.11.1. Released with
`npm run release:check` and a tag the owner pushes (ADR-0020). Worked All adopts it with
`npm run kit:switch -- --tag v0.12.0`.

## `AuthPolicy`

```ts
signInWithAliases?: boolean; // default false
```

## Behaviour with `signInWithAliases: true`

- `login({callsign, accessKey})`: the callsign may be the player's primary or any of their
  `player_aliases` with `status = 'approved'`. The key check is unchanged (it does not involve the
  callsign).
- `recover({callsign, code, …})`: the same callsign rule.
- A callsign that is not a primary and not an approved alias (unknown, revoked) fails with the same
  error as a wrong key: `INVALID_CREDENTIALS` "Callsign or access key is incorrect." for login,
  `RECOVERY_INVALID` for recovery. Response time and shape do not differ.
- The session and the returned principal are the player's, with `callsign` = the primary and
  `aliases` = the approved aliases.
- Audit facts carry the primary.
- Rate limits: unchanged. The per-callsign failure bucket is keyed by the callsign typed.

## Behaviour with the flag off (the default)

Exactly as v0.11.1: only the primary signs in. War Machines is unchanged until it adopts v0.12.0
and chooses.

## Internal change for both settings

`newSessionStatement` and `principalFor` take the player id, not a callsign. Registration resolves
the new player's id after its insert. No change to tables, error codes or the public API beyond
the new flag.

## Tests in the kit

- Login and recovery under an approved alias succeed, and the session's principal is the primary.
- Under a revoked alias, an unknown callsign and a wrong key, login fails identically.
- With the flag off, an approved alias fails as today.
- Registration still refuses a callsign held as an approved alias.
- `CHANGELOG.md` has a v0.12.0 entry.
