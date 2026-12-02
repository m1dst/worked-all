# Contract: radio-kit `auth`, `http` and `web` (pulled forward from 001)

This work is done in the local, unpublished radio-kit at `L:\Projects\Radio\SDARC\radio-kit`.
Nothing is pushed and no repository is created. War Machines' adoption of the kit (001
T071–T073, T082–T083) stays in 001 and needs the owner's approval.

These modules implement 001 `contracts/modules.md` rows `auth`, `http` and `web`, with the
changes below. Each change is recorded in the kit's CHANGELOG under "Unreleased".

## `auth`

```ts
defineProductIdentity(i: ProductIdentity): ProductIdentity       // 001 contracts/product-identity.md, no defaults
createAuth(identity: ProductIdentity, policy: AuthPolicy): Auth

interface AuthPolicy<E extends AuthEnv> {
  limits: { register; loginFailPerCallsign; loginFailPerClient; recover; recoverFailPerCallsign? }: LimitSpec;  // { name, max, windowSeconds }
  mayRegister(c: RequestContext<E>, callsign: string): Promise<void>;   // throws an HttpError to refuse
  turnstileOn: ReadonlyArray<'register' | 'recover'>;
  publicPrincipal?(p: Principal): unknown;                               // e.g. hide playerId
  messages?: { callsignTaken?(callsign: string): string };
  fetch?: typeof fetch;                                                  // tests: Turnstile verification
  // The kit passes facts; the product formats the actor and target (War Machines: `player:<id>`, Worked All: `entrant:<id>`).
  audit(db: D1Database, e: { at: number; playerId: number | null; callsign: string; action: 'register' | 'rotate-key' | 'recover' | 'logout-all'; detail?: object }): D1PreparedStatement;
  validateCallsign(input: string): { ok: true; callsign: string } | { ok: false; message: string; details?: Record<string, unknown> };
}

interface Auth {
  register(c, body), login(c, body), logout(c, body), rotateKey(c), recover(c, body), me(c),
  requireSession(c, opts?: { allowSuspended?: boolean }): Promise<Principal & { playerId: number; sessionId: number }>,
  optionalSession(c): Promise<… | null>,
  issueRecoveryCode(db, playerId, now, actor): Promise<{ display: string }>,   // CLI (Node WebCrypto)
  revokeAllSessions(db, playerId, now): D1PreparedStatement,
}
// helpers: formatAccessKey(identity, raw), normalizeAccessKey(identity, input) → { raw } | { wrongProduct: true } | null,
// encodeCrockford, accessKeyVerifier, recoveryCodeVerifier, sessionTokenHash, hashClientAddress, consumeLimit, checkLimit
```

- Formats, domains and cookie attributes are as in research R3. War Machines' identity gives
  byte-identical verifiers and cookie strings, pinned by golden tests (001 T062).
- `credentials.created_by` keeps the kit's values (`player`, `organiser`, `recovery`), so the
  schema stays identical to War Machines'.
- `audit_log` is removed from the kit-required tables in 001 `contracts/schema.md`: the kit writes
  audit rows only through `policy.audit`. The remaining required tables are unchanged, so War
  Machines needs no migration.
- War Machines' policy is its current `LIMITS`, `open|allowlist|closed` from its settings,
  `turnstileOn: ['register']`, and its own `auditStatement`.
- Worked All's policy: the limits in research R4, `lists` mode, `turnstileOn: ['register',
  'recover']`, and an audit builder over 003's columns.

## `http`

`Router`, `RequestContext`, `readJson(req, maxBytes)`, `jsonResponse`, `errorResponse`,
`HttpError`, `KIT_ERROR_STATUS`, `defineErrorCodes(productCodes)`, `ERROR_HINTS`,
`API_SECURITY_HEADERS`, `checkSameOrigin(c, { devOrigins? })` and `requestLog(c, fields)`.

- The behaviour is War Machines' (survey §2).
- The product's test clock header is named by the identity: `X-<KeyPrefix>-Test-Now`, honoured
  only when `ENVIRONMENT === 'test'`.

## `web`

`RouterProvider`, `useRouter`, `Link`, `matchPath`; `createApiClient({ prefix, hints })` →
`{ get, post, ApiClientError, isTransient, errorText, onSessionLost }`; `rememberedKey(prefix)`;
`<KeyDialog>` and `<RememberKeyCheckbox>`.

- These ship with no CSS. Product text comes from props: `fileName`, `title` and the download
  label.
- **Addition (additive):** `KeyDialog` takes an optional `passwordManager` prop. When it is set,
  the dialog renders:
  - a form with a read-only `autocomplete="username"` callsign field;
  - the key in a `type="password" autocomplete="new-password"` field (shown, with a reveal toggle);
  - `submit` on Continue, so browsers offer to save the key.
- **Addition (test):** focus moves into the dialog on open and returns to the opener on close. Esc
  doesn't close it before the entrant confirms.
- React ≥ 19 is a peer dependency.
