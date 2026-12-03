/**
 * The playground's results (010 US2; contracts/ui.md): what was used, each leaderboard's
 * standings, the awards, and per entrant their scores, credits, reasons, contacts needing values
 * and the engine's explanation of any contact.
 */
import type { Explanation } from '@worked-all/rules-engine';
import { useState } from 'react';
import type { EntrantResult, PlaygroundResult } from './score.js';
import { BingoCard } from '../public/BingoCard.js';

const REASONS: Record<string, string> = {
  OUTSIDE_PERIOD: 'outside the contest’s dates',
  ALREADY_CREDITED: 'already credited by an earlier contact',
  DUPLICATE: 'the same contact twice',
  NOT_THIS_STATION: 'made as another station (not this entrant or their “also operated as” callsigns)',
  BAND_EXCLUDED: 'a band that doesn’t count',
  MODE_EXCLUDED: 'a mode that doesn’t count',
  PROPAGATION_EXCLUDED: 'a propagation mode that doesn’t count',
  STATION_EXCLUDED: 'a station that doesn’t count',
  FIELD_MISSING: 'needs a value the log doesn’t have',
  ENTITY_UNKNOWN: 'couldn’t be matched',
  FILTER_NOT_MET: 'doesn’t meet the contest’s conditions',
  ENTITY_NOT_IN_SET: 'not one of the contest’s targets',
  ENTRANT_NOT_ELIGIBLE: 'the entrant isn’t eligible',
};
export const reasonText = (code: string) => REASONS[code] ?? code.toLowerCase().replaceAll('_', ' ');

const when = (epoch: number) => new Date(epoch * 1000).toISOString().slice(0, 16).replace('T', ' ');

interface Props {
  result: PlaygroundResult;
  synthetic: boolean;
  custom: Record<string, Record<string, string>>;
  onCustom: (key: string, field: string, value: string) => void;
  onExplain: (callsign: string, fingerprint: string) => Promise<Explanation[]>;
}

export function Results({ result, synthetic, custom, onCustom, onExplain }: Props) {
  const boards = result.boards.filter((b) => !b.hidden);
  const [boardId, setBoardId] = useState(boards[0]?.id ?? '');
  const board = boards.find((b) => b.id === boardId) ?? boards[0];
  return (
    <section aria-labelledby="playground-results" className="playground-results">
      <h3 id="playground-results">Results</h3>
      <p className="notice notice--info">
        Scored with country file {result.countryVersion}
        {Object.keys(result.listVersions).length
          ? ` and lists ${Object.entries(result.listVersions)
              .map(([, v]) => v)
              .sort()
              .join(', ')}`
          : ''}
        .{result.datesMovedBy ? ` Dates moved by ${result.datesMovedBy} year${Math.abs(result.datesMovedBy) === 1 ? '' : 's'} for this playground.` : ''}
        {synthetic ? ' Synthetic country data: not for real scoring.' : ''} A preview only: nothing here is saved or sent.
      </p>
      {result.notes.map((n) => (
        <p key={n}>{n}</p>
      ))}
      {board && (
        <>
          <div className="field">
            <label htmlFor="playground-board">Leaderboard</label>
            <select id="playground-board" value={board.id} onChange={(e) => setBoardId(e.target.value)}>
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          </div>
          <div className="table-wrap">
            <table className="table">
              <caption>{board.title}: standings</caption>
              <thead>
                <tr>
                  <th scope="col">Rank</th>
                  <th scope="col">Callsign</th>
                  <th scope="col">Total</th>
                  <th scope="col">Breakdown</th>
                </tr>
              </thead>
              <tbody>
                {board.standings.length === 0 && (
                  <tr>
                    <td colSpan={4}>No entrants on this leaderboard.</td>
                  </tr>
                )}
                {board.standings.map((s) => {
                  const sc = board.scores.find((x) => x.callsign === s.callsign);
                  return (
                    <tr key={s.callsign}>
                      <td>{s.rank}</td>
                      <td>{s.callsign}</td>
                      <td>{s.total}</td>
                      <td>
                        {sc
                          ? Object.entries(sc.breakdown)
                              .map(([k, v]) => `${k} ${v}`)
                              .join(' · ')
                          : ''}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      <h4>Awards</h4>
      {result.awards.length === 0 ? (
        <p>This document has no awards.</p>
      ) : (
        <ul>
          {result.awards.map((a, i) => (
            <li key={i}>
              {a.title}, place {a.place}: {a.callsign ? `${a.callsign} (${a.score})` : 'not awarded'}
            </li>
          ))}
        </ul>
      )}
      <h4>Entrants</h4>
      {result.entrants.map((e) => (
        <EntrantPanel key={e.callsign} e={e} result={result} custom={custom} onCustom={onCustom} onExplain={onExplain} />
      ))}
    </section>
  );
}

function EntrantPanel({ e, result, custom, onCustom, onExplain }: { e: EntrantResult } & Pick<Props, 'result' | 'custom' | 'onCustom' | 'onExplain'>) {
  const [pick, setPick] = useState('');
  const [explained, setExplained] = useState<Explanation[] | null>(null);
  const [busy, setBusy] = useState(false);
  const titleOf = (id: string) => result.boards.find((b) => b.id === id)?.title ?? id;
  return (
    <details className="card">
      <summary>
        {e.callsign}: {e.contacts.toLocaleString('en-GB')} contacts, {e.inPeriod.toLocaleString('en-GB')} in the contest’s dates
      </summary>
      <p>Logs: {e.logs.join(', ')}</p>
      {e.card && (
        <BingoCard
          caption={`${e.callsign}'s playground card`}
          card={{
            size: e.card.size,
            squares: e.card.targets.map((t, i) => ({
              row: Math.floor(i / e.card!.size) + 1,
              column: (i % e.card!.size) + 1,
              target: t,
              label: t === 'FREE' ? 'Free' : t,
              free: t === 'FREE',
              marked: e.card!.marked[t] !== undefined ? { band: e.card!.marked[t]! } : null,
            })),
            lines: e.card.lines,
            fullHouse: e.card.fullHouse,
          }}
        />
      )}
      <h5>Scores</h5>
      {Object.keys(e.scores).length === 0 ? (
        <p>Not on any leaderboard (not eligible, or nothing counted).</p>
      ) : (
        <ul>
          {Object.entries(e.scores).map(([b, t]) => (
            <li key={b}>
              {titleOf(b)}: {t}
            </li>
          ))}
        </ul>
      )}
      {e.reasons.length > 0 && (
        <>
          <h5>Not counted</h5>
          <ul>
            {e.reasons.map((r) => (
              <li key={r.code}>
                {r.count.toLocaleString('en-GB')} {reasonText(r.code)}
              </li>
            ))}
          </ul>
        </>
      )}
      {e.needsValue.length > 0 && (
        <>
          <h5>Contacts needing a value</h5>
          <p>Fill these in for this playground only (entrants do the same on the upload page).</p>
          <ul>
            {e.needsValue.slice(0, 50).map((n) => {
              const key = `${e.callsign}|${n.fingerprint}`;
              const id = `need-${e.callsign}-${n.fingerprint}-${n.field}`;
              return (
                <li key={id} className="field">
                  <label htmlFor={id}>
                    {n.label} for {n.call}, {when(n.qsoAt)}, {n.band} {n.mode}
                  </label>
                  <input id={id} defaultValue={custom[key]?.[n.field] ?? ''} onBlur={(ev) => onCustom(key, n.field, ev.target.value.trim())} />
                </li>
              );
            })}
          </ul>
          {e.needsValue.length > 50 && <p>…and {e.needsValue.length - 50} more.</p>}
        </>
      )}
      <h5>Credits</h5>
      {e.credits.length === 0 ? (
        <p>None.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <caption>{e.callsign}: credits</caption>
            <thead>
              <tr>
                <th scope="col">Leaderboard</th>
                <th scope="col">Credit</th>
                <th scope="col">Worked</th>
                <th scope="col">When (UTC)</th>
              </tr>
            </thead>
            <tbody>
              {e.credits.slice(0, 500).map((c) => (
                <tr key={`${c.board}|${c.key}`}>
                  <td>{titleOf(c.board)}</td>
                  <td>{c.label}</td>
                  <td>{c.call}</td>
                  <td>{when(c.qsoAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h5>Explain a contact</h5>
      <div className="field">
        <label htmlFor={`explain-${e.callsign}`}>Contact</label>
        <select id={`explain-${e.callsign}`} value={pick} onChange={(ev) => setPick(ev.target.value)}>
          <option value="">Choose a contact</option>
          {e.contactList.slice(0, 2000).map((c) => (
            <option key={c.fingerprint} value={c.fingerprint}>
              {c.call} · {when(c.qsoAt)} · {c.band} {c.mode}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        className="btn btn--small"
        disabled={!pick || busy}
        onClick={async () => {
          setBusy(true);
          try {
            setExplained(await onExplain(e.callsign, pick));
          } finally {
            setBusy(false);
          }
        }}
      >
        Explain
      </button>
      {explained && (
        <ul aria-live="polite">
          {explained.map((x) => (
            <li key={x.board}>
              {titleOf(x.board)}: {x.outcome === 'counted' ? '✓ Counted' : '✗ Not counted'}. {x.message}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
