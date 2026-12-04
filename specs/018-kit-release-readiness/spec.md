# Feature Specification: radio-kit release readiness

**Feature Branch**: `018-kit-release-readiness`

**Created**: 2026-12-04

**Status**: Draft

**Input**: User description: "Feature 018: radio-kit release readiness (picked by the owner on 2026-12-04 from the candidates left after 017). Finish radio-kit's open 001 (radio-kit foundations) work that makes the kit safe to tag and consume, before the owner releases v0.1.0. Today the kit has a `lint` script but no ESLint configuration (the known gap in ADR-0020 and the kit changelog, so release:check skips lint); `format:check` reports 20 files with Prettier differences; there is no kit-pin check (001 T048, T050, T053, T054: a check that a consumer depends on a tagged kit release, not a folder link or branch); no forkability scan (T049: no owner-specific names or account ids in src beyond the default country-file URL); no no-duplicates scan (T085: neither product carries a second copy of a kit function or file); no identity-clash check (T076 and the identity rule in T080: two products' identities must not collide on product id, key prefix, crypto domain, session cookie or manifest folder, and deploy refuses an identity that differs from the installation record); no pull-request template with a Consumer impact section (T051); the kit's docs/decisions folder is empty though 001 planned ADRs for its main choices (T008); and many 001 tasks were done under other features' numbers but never ticked. Scope: those kit pieces, release:check gaining lint and format, Worked All and War Machines adding the kit-pin check to their local checks (hosted CI only switches it on after the tag, an owner step), and reconciling 001's task list with evidence. Constraints: radio-kit is private and untagged; all kit and War Machines changes are local commits (War Machines on its 011-adopt-radio-kit branch, which the owner approved changing for kit adoption); no push, tag, PR merge or deploy without the owner; Worked All and War Machines must keep passing their full checks; formatting fixes in the kit are mechanical only; synthetic data only, nothing leaves the machine; constitution amendments need a PR and are out of scope."

## Context

**radio-kit** holds the foundations Worked All and War Machines share (constitution VI: one copy,
released with a version, adopted deliberately). Since 017, both products use it, through a link
to the local folder. The kit's 0.1.0 release is prepared, and the owner tags it.

Before that tag, the kit should check itself as strictly as the products check themselves, and
the products should have the checks that keep them on a released kit afterwards. Feature 001
planned that work; it is still open:
- **Lint.** The kit has a lint command but no lint rules, so its release check skips lint. ADR-0020
  and the kit's changelog list this as a known gap.
- **Formatting.** 20 of the kit's files don't match its formatter.
- **Kit pin.** Nothing checks that a product depends on a tagged kit release rather than a folder
  link or a moving branch.
- **Forkability.** Nothing checks that the kit's code holds no owner-specific names or account
  details, so another club could take it.
- **No duplicates.** Nothing checks that neither product has grown a second copy of a kit part.
- **Identity clashes.** Nothing stops two products from sharing a key prefix, cookie name, secrets'
  domain string or installation folder. Nothing stops a deploy for one product's identity from
  running against another product's installation.
- **Pull requests.** The kit has no pull-request template asking for the change's effect on
  consumers.
- **Decisions.** The kit's decision-record folder is empty. Its main choices are recorded only in
  Worked All's 001 research.
- **Records.** Many 001 tasks were done under later features' numbers but never ticked.

## Clarifications

### Session 2026-12-04

- Q: Which feature next? → A: Kit release readiness (the owner, from the candidates left after
  017: kit release readiness, an accessibility pass, large-log preview speed, the DXCC reference
  corpus).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The kit's release check is complete (Priority: P1)

The owner runs the kit's release check before tagging. It now lints and checks formatting as well
as the version, changelog, clean tree, tag, typecheck and tests. On the current kit it passes, so
the owner can tag with nothing left as a "known gap".

**Why this priority**: The release is the next owner step. Every other piece is worth less if the
release itself goes out with known gaps.

**Independent Test**: Run the release check on a clean copy of the kit: every step runs and
passes. Introduce a lint problem or a formatting difference in a scratch copy: the check fails
and names it.

**Acceptance Scenarios**:

1. **Given** the kit as it is today, **When** its lint runs, **Then** it uses rules adapted from
   War Machines' (the stricter of the two products'), plus bans on run-time code evaluation and
   unseeded random numbers in the kit's code, and reports no problem.
2. **Given** the kit, **When** its format check runs, **Then** every file matches, and no golden
   or characterisation fixture has changed (they are excluded instead).
3. **Given** a lint problem or a formatting difference, **When** the release check runs, **Then**
   it fails, names the step, and suggests nothing to push or tag.
4. **Given** the kit's changelog, **When** this feature is done, **Then** lint is no longer listed
   as a known gap.

---

### User Story 2 - Products stay on a released kit (Priority: P1)

After the owner tags the kit and switches a product to the tag, the product's checks confirm it
depends on exactly that tagged release. A change that moves it to a branch, an untagged commit or
a folder link fails. Until the tag exists, the check reports the folder link as allowed but
pending, so local checks stay green.

**Why this priority**: Constitution VI requires released, deliberately adopted versions. Without
this check a product can drift onto unreleased kit code without anyone noticing.

**Independent Test**: Run the check against example dependency settings: a tag passes; a branch,
a bare commit, a version range or a lock file that disagrees with the tag fails; a folder link is
"pending" in local mode and fails in strict mode.

**Acceptance Scenarios**:

1. **Given** a product that depends on `#vX.Y.Z` and whose lock file resolves the kit to that tag,
   **When** the kit-pin check runs, **Then** it passes and names the version.
2. **Given** a branch, a commit without a tag, a version range or a lock file that disagrees,
   **When** the check runs, **Then** it fails with one line per problem.
3. **Given** a folder link, **When** the check runs locally, **Then** it passes and says the kit
   isn't released yet. **When** it runs in strict mode, **Then** it fails.
4. **Given** Worked All and War Machines, **When** their local checks run, **Then** each includes
   the kit-pin check in local mode. Switching hosted CI to strict mode is an owner step after the
   tag.

---

### User Story 3 - Another club can fork the kit (Priority: P2)

A club outside SDARC takes the kit. Its code holds no SDARC-specific names, account or database
ids, or owner details, apart from the default country-file address, and a scan proves it every
time the kit's tests run.

**Why this priority**: Constitution II (portability) applies to the kit too. It is cheap to check
and expensive to discover after a release.

**Independent Test**: The scan passes on the kit. A synthetic owner-specific value placed in a
scratch copy of the kit's code makes it fail.

**Acceptance Scenarios**:

1. **Given** the kit's code, **When** the forkability scan runs, **Then** it finds no owner or
   club name, no account or database id and no installation address, except the default
   country-file address and the two products' frozen identities, which are allowed by name.
2. **Given** a planted owner-specific value, **When** the scan runs, **Then** it fails and names
   the file and line, with the value redacted.

---

### User Story 4 - Two products can't be confused (Priority: P2)

An organiser runs both products on one Cloudflare account. Their identities can't collide, and the
tools for one product refuse to deploy over an installation recorded for the other.

**Why this priority**: A collision would let one product's keys or sessions work on the other, or
overwrite the other's installation. Both products now share one copy of the tools, which makes a
mistake easier.

**Independent Test**: Two identities that share any of product id, key prefix, crypto domain,
session cookie, manifest folder or backup magic are refused. A deploy whose identity differs from
the installation record stops before any change. The two real identities pass.

**Acceptance Scenarios**:

1. **Given** two identities sharing any distinguishing value, **When** the clash check runs,
   **Then** it fails and names each shared value.
2. **Given** War Machines' and Worked All's identities, **When** the clash check runs, **Then** it
   passes.
3. **Given** an installation record made for one product, **When** the other product's deploy or
   setup reads it, **Then** it refuses before changing anything, naming both products.
4. **Given** two installation records for different products in one account, **When** either
   product's tools run, **Then** they never read, write or delete the other's resources.

---

### User Story 5 - No second copy creeps back (Priority: P2)

A developer adds a helper to Worked All or War Machines that already exists in the kit. A scan of
both products finds it and points to the kit's copy.

**Why this priority**: Constitution VI forbids diverging copies. 017 removed War Machines' copies;
this keeps them out.

**Independent Test**: Run the scan over both products: it passes. Add a copy of a kit function or
file to a scratch copy of a product: it fails and names the kit's original.

**Acceptance Scenarios**:

1. **Given** both products as they are, **When** the no-duplicates scan runs, **Then** it passes,
   except for allowed adapters, which are listed by name with a reason.
2. **Given** a product file with the same name and content as a kit file, or a function with the
   name and body of a kit export, **When** the scan runs, **Then** it fails and names both places.

---

### User Story 6 - The kit's choices and changes are recorded (Priority: P3)

A maintainer of the kit, or of a fork, wants to know why it is one package published as source,
pinned by tag, keyed by product identity, and without a committed country file. The kit's own
decision records explain each choice. A pull request to the kit says what it means for consumers.
001's task list shows what is done and where.

**Why this priority**: These are records, not behaviour, but they are what a release is judged on.

**Independent Test**: Read the kit's decision-record folder: it covers the five choices 001
planned. Open the kit's pull-request template: it asks for consumer impact. Count 001's open
tasks: each is either open with a reason or ticked with evidence.

**Acceptance Scenarios**:

1. **Given** the kit, **When** its decision folder is read, **Then** it has records for: one
   package with subpath exports; source published without a build; tag pinning; product
   identity; and the country file never committed. Each cites 001's research.
2. **Given** the kit, **When** a pull request is opened, **Then** its template asks for a
   summary, the modules touched, consumer impact (none, additive or breaking, with the action
   needed) and a rollback note.
3. **Given** 001's task list, **When** this feature is done, **Then** every task done under
   another feature is ticked with that feature and its evidence. Every task still open names why:
   an owner step, blocked, or superseded.

---

### Edge Cases

- **Golden and characterisation fixtures** are compared byte for byte. They are excluded from
  formatting, never reformatted.
- **Lint on test files**: tests may use what the kit's code may not (for example `Math.random` in a
  property test's own setup). The bans apply to the kit's shipped code only.
- **A tag that doesn't exist yet**: the kit-pin check reads only the product's own files, never the
  network, so it can't check that the tag exists. The owner's switch command (Worked All 013)
  already checks that.
- **Lock file without the kit** (for example, a fresh clone before installing): the check fails
  in strict mode and says so, rather than passing quietly.
- **The two real identities share the "WM"/"WA" style of key prefix**: only exact collisions count,
  not similar values.
- **An installation record from before 018** has no product id. It is treated as War Machines'
  when it is in War Machines' folder (`.wm`) and Worked All's in `.wa`. The rule is that the
  folder already names the product.
- **Adapters that look like copies**: War Machines' statement builder over the kit's database
  access (`scripts/lib/d1.ts`) and each product's thin wrappers are listed as allowed, with a
  reason.
- **Lint finds real problems in kit code**: fixes are kept separate from mechanical formatting.
  Any behaviour change is a difference put to the owner, as in 017.

## Requirements *(mandatory)*

### Functional Requirements

**The kit checks itself**

- **FR-001**: The kit MUST have lint rules adapted from War Machines', plus bans on run-time code
  evaluation and unseeded random numbers in its shipped code. Lint MUST pass on the kit.
- **FR-002**: Every kit file under formatting MUST match the formatter. Golden and
  characterisation fixtures MUST be excluded instead of reformatted. Formatting changes MUST be
  mechanical only, in their own commit.
- **FR-003**: The kit's release check MUST run lint and the format check as well as its existing
  steps, and fail naming the step. It MUST still never push or tag.
- **FR-004**: The kit's changelog MUST no longer list lint as a known gap, and ADR-0020's note on
  lint MUST be updated in Worked All.

**Products stay on a release**

- **FR-005**: The kit MUST provide a kit-pin check. It reads a product's dependency setting and
  lock file and passes only for an exact release tag (`#vX.Y.Z`) that the lock file resolves to.
  It fails, one line per problem, for a branch, an untagged commit, a version range or a lock
  file that disagrees.
- **FR-006**: A folder link MUST be reported as "not released yet" and pass in local mode, and
  fail in strict mode. The check MUST NOT use the network.
- **FR-007**: Worked All and War Machines MUST run the kit-pin check in local mode in their local
  checks (Worked All's full gate; War Machines' `ci:local`). Their hosted CI files MAY name the
  step but MUST NOT switch it to strict mode; that is an owner step after the tag.

**Forks, duplicates, identities**

- **FR-008**: The kit MUST have a forkability scan, run with its tests. It fails on owner or club
  names, account or database ids, installation addresses and tokens in the kit's code. The default
  country-file address and the two frozen product identities are allowed by name.
- **FR-009**: The kit MUST provide a no-duplicates scan that both products run in their local
  checks. It fails when a product file matches a kit file by name and content, or a product
  function matches a kit export by name and body. Allowed adapters are listed with a reason.
- **FR-010**: The kit MUST provide an identity-clash check. Two identities that share product id,
  key prefix, crypto domain, session cookie, manifest folder, backup file extension, backup
  crypto domain or backup magic MUST be refused, naming each shared value. The two real identities
  MUST pass.
- **FR-011**: Each product's setup, deploy and doctor MUST refuse, before changing anything, to act
  on an installation record made for a different product, or on a database holding the other
  product's data, naming both. The kit provides the guards; the products call them. Records without
  a product id are read by their folder.
- **FR-012**: With two installation records for different products in one account, either
  product's tools MUST never read, write or delete the other's resources. This is tested with a
  fake account.

**Records**

- **FR-013**: The kit MUST have decision records for its five main choices (one package with
  subpath exports; source without a build; tag pinning; product identity; the country file not
  committed), each citing 001's research.
- **FR-014**: The kit MUST have a pull-request template with Summary, Modules touched, Consumer
  impact (none, additive or breaking, with the action needed) and Rollback.
- **FR-015**: 001's task list MUST be reconciled. Every task done under another feature is ticked
  with that feature and its evidence. Every open task says why it is open: an owner step,
  blocked, or superseded. Worked All's traceability MUST gain an 018 section.

**Boundaries**

- **FR-016**: Kit and War Machines changes MUST be local commits (War Machines on its
  `011-adopt-radio-kit` branch). Nothing may be pushed, tagged, merged or deployed without the
  owner.
- **FR-017**: Worked All's full gate, War Machines' `ci:local` and the kit's tests MUST pass after
  the feature. No behaviour that players or organisers see may change. Any difference found is put
  to the owner, as in 017.
- **FR-018**: Tests and fixtures MUST use synthetic data only. Nothing leaves this computer.

### Key Entities

- **Kit pin**: how a product names the kit: an exact release tag (allowed), a folder link
  (pending until the first release) or anything else (refused). It is read from the product's
  dependency setting and its lock file.
- **Product identity**: the values that make an installation one product and not another: product
  id, key prefix, crypto domain, session cookie, manifest folder, and the backup file extension,
  crypto domain and magic.
- **Installation record**: the per-installation file in a product's manifest folder, naming the
  worker, database and (from 018) the product.
- **Allowed adapter**: a product file that wraps a kit part and is listed, with a reason, as not a
  copy.
- **Decision record**: a short kit document recording one choice, its context and consequences.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The kit's release check runs every planned step (version, changelog, clean tree, tag,
  lint, format, typecheck, tests) and passes, with no known gap listed.
- **SC-002**: 100% of the kit-pin cases pass or fail as specified: the tag case passes; every
  refusal case in [contracts/checks.md](contracts/checks.md) fails, naming the problem; a folder
  link is pending locally and fails in strict mode.
- **SC-003**: The forkability, no-duplicates and identity-clash checks each pass on the real code
  and each fail on a planted synthetic case, naming the place.
- **SC-004**: A deploy against the other product's installation record stops with 0 changes made.
- **SC-005**: 001's task list has 0 tasks that are done but unticked, and 0 open tasks without a
  stated reason.
- **SC-006**: Worked All's full gate, War Machines' `ci:local` and the kit's tests all pass, and
  Worked All's acceptance audit reports no new gap.
- **SC-007**: Nothing has left this computer: no push, tag, merge or deploy, for any repository.

## Assumptions

- Lint rules come from War Machines' configuration, which is the stricter one. Rules that need
  real code changes beyond formatting are fixed in the kit, not switched off, unless a fix would
  change behaviour; such a rule is put to the owner.
- The kit-pin check's strict mode is for hosted CI after the tag. Local mode is the default, so
  every product stays green before the release.
- The no-duplicates scan compares names and normalised content. Similar but different code isn't
  a duplicate.
- Adding a product id to installation records is additive. Existing records stay valid and are
  read by their folder.
- Worked All's code changes only to run the new checks and the identity rule in its tools. War
  Machines' changes are on the branch the owner approved for kit adoption.
- The kit's ADRs restate decisions already made in 001 and later features. No new decision is
  made in them.
- Out of scope: tagging or pushing the kit, switching any product to the tag, hosted CI changes
  that need secrets, constitution amendments, the DXCC reference corpus, and any 001 task that is
  an owner step (T001, T013, T056, T058, T059, T073, T083, T084, T088, T090).
