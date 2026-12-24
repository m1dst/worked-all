/**
 * Contests and entries (004 US2; FR-015–FR-022, FR-035; contracts/http-api.md). Public responses
 * never list entrants; the entry page model carries the rule in the rules page's words.
 */
import { consumeLimit } from '@sdarc/radio-kit/auth';
import { isoUtc } from '@sdarc/radio-kit/ham';
import { assertSameOrigin, jsonResponse, readJson, requireObject, type RequestContext, type Router } from '@sdarc/radio-kit/http';
import { checkEntry, describeEntrantPredicate } from '@worked-all/rules-engine';
import { entryOpen, getContest, listPublic } from '../../contests/store.js';
import { heldInOrder, listContext, listsFor } from '../../entries/context.js';
import { enter, ruleSentence, setDeclarations, withdraw } from '../../entries/service.js';
import { aliasesOf, getEntry, summarise } from '../../entries/store.js';
import type { WorkerEnv } from '../../env.js';
import { auth, LIMITS } from '../../identity.js';
import { codes } from '../errors.js';
import { MAX_BODY_BYTES } from '../limits.js';

async function contests(c: RequestContext<WorkerEnv>): Promise<Response> {
  const rows = await listPublic(c.env.DB);
  return jsonResponse(
    rows.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      startsAt: isoUtc(r.starts_at),
      endsAt: isoUtc(r.ends_at),
      uploadsCloseAt: isoUtc(r.uploads_close_at),
      entryOpen: entryOpen(r, c.now),
    })),
  );
}

async function visible(c: RequestContext<WorkerEnv>) {
  const loaded = await getContest(c.env.DB, c.params.id!);
  if (!loaded || loaded.row.status === 'draft') throw codes.fail('NOT_FOUND', 'No such contest.');
  return loaded;
}

async function entryPage(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { row, contest } = await visible(c);
  const rule = contest.entry.entrants === 'anyone' ? 'Anyone may enter.' : ruleSentence(describeEntrantPredicate(contest.entry.entrants, { contest } as never));
  const body: Record<string, unknown> = {
    contest: {
      id: row.id,
      title: row.title,
      status: row.status,
      entryOpen: entryOpen(row, c.now),
      rule,
      ...(contest.entry.groups ? { groupLabel: contest.entry.groups.label } : {}),
      declarations: (contest.entry.declarations ?? []).map((d) => ({ id: d.id, label: d.label, options: d.options, lock: d.lock })),
    },
  };
  const p = await auth.getPrincipal(c);
  if (p) {
    const aliases = await aliasesOf(c.env.DB, p.playerId);
    const lists = await listsFor(c.env.DB, contest, { playerId: p.playerId, callsign: p.callsign, aliases }, c.now);
    const lc = listContext(contest, lists, heldInOrder(p.callsign, aliases), c.now);
    const verdict = checkEntry(
      contest,
      {
        entrantId: String(p.playerId),
        callsign: p.callsign,
        aliases,
        group: lc.group,
        declarations: {},
        lists: lc.lists,
        firstUploadAt: null,
      },
      lists,
    );
    const entry = await getEntry(c.env.DB, row.id, p.playerId);
    body.me = {
      eligible: verdict.eligible,
      ...(verdict.eligible ? {} : { reason: `${p.callsign} isn't on the list this contest needs.` }),
      group: contest.entry.groups?.from === 'list-group' ? lc.group : null,
      ...(entry ? { entry: summarise(entry, row.title, contest, row.uploads_close_at, c.now) } : {}),
    };
  }
  return jsonResponse(body);
}

function declarationsOf(body: Record<string, unknown>): Record<string, string> {
  const d = body.declarations;
  if (d === undefined || d === null) return {};
  if (typeof d !== 'object' || Array.isArray(d))
    throw codes.fail('VALIDATION_FAILED', 'declarations must be an object of choice → option.', { field: 'declarations' });
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(d)) {
    if (typeof v !== 'string' || v.length > 40 || k.length > 40)
      throw codes.fail('VALIDATION_FAILED', `The "${k}" choice must be one of its options.`, { field: `declarations.${k}` });
    out[k] = v;
  }
  return out;
}

async function writer(c: RequestContext<WorkerEnv>) {
  assertSameOrigin(c);
  const p = await auth.requireSession(c);
  const body = requireObject(await readJson(c.request, MAX_BODY_BYTES));
  await consumeLimit(c.env.DB, LIMITS.entrantWrite, String(p.playerId), c.now);
  return { p, body, entrant: { playerId: p.playerId, callsign: p.callsign } };
}

async function postEntry(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { p, body, entrant } = await writer(c);
  const r = await enter(c.env.DB, {
    contestId: c.params.id!,
    entrant,
    actor: { kind: 'entrant', playerId: p.playerId },
    declarations: declarationsOf(body),
    now: c.now,
  });
  if (!r.ok) throw codes.fail('ENTRY_NOT_ELIGIBLE', r.rule, { rule: r.rule });
  return jsonResponse({ entry: r.entry }, { status: r.created ? 201 : 200 });
}

async function postDeclarations(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { p, body, entrant } = await writer(c);
  const r = await setDeclarations(c.env.DB, {
    contestId: c.params.id!,
    entrant,
    actor: { kind: 'entrant', playerId: p.playerId },
    declarations: declarationsOf(body),
    now: c.now,
  });
  return jsonResponse({ entry: r.entry });
}

async function postWithdraw(c: RequestContext<WorkerEnv>): Promise<Response> {
  const { p, entrant } = await writer(c);
  return jsonResponse({ entry: await withdraw(c.env.DB, { contestId: c.params.id!, entrant, actor: { kind: 'entrant', playerId: p.playerId }, now: c.now }) });
}

export function registerContestRoutes(router: Router<WorkerEnv>): void {
  router.get('/contests', contests);
  router.get('/contests/:id/entry', entryPage);
  router.post('/contests/:id/entry', postEntry);
  router.post('/contests/:id/entry/declarations', postDeclarations);
  router.post('/contests/:id/entry/withdraw', postWithdraw);
}
