/**
 * The draft against a baseline (010 US3; contracts/ui.md): per leaderboard, both ranks and totals
 * and the change (a symbol and words, never colour alone), boards added or removed, and the rules
 * page's differences marked "+ added" and "− removed".
 */
import type { DiffLine } from '@worked-all/rules-engine';
import type { Comparison } from './compare.js';

const changeText = (c: number | null) => (c === null ? '' : c > 0 ? `▲ ${c} (up ${c})` : c < 0 ? `▼ ${-c} (down ${-c})` : '= (same)');

export function CompareView({ comparison, diff, baselineName }: { comparison: Comparison; diff: DiffLine[]; baselineName: string }) {
  const changed = diff.filter((l) => l.op !== ' ');
  return (
    <section aria-labelledby="playground-compare" className="playground-compare">
      <h3 id="playground-compare">Compared with {baselineName}</h3>
      {comparison.boards.map((b) =>
        b.status !== 'both' ? (
          <p key={b.id}>
            {b.title}: {b.status === 'added' ? 'added in the draft' : 'removed in the draft'}
          </p>
        ) : (
          <div className="table-wrap" key={b.id}>
            <table className="table">
              <caption>{b.title}: draft against baseline</caption>
              <thead>
                <tr>
                  <th scope="col">Callsign</th>
                  <th scope="col">Draft rank</th>
                  <th scope="col">Draft total</th>
                  <th scope="col">Baseline rank</th>
                  <th scope="col">Baseline total</th>
                  <th scope="col">Change</th>
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r) => (
                  <tr key={r.callsign}>
                    <td>{r.callsign}</td>
                    <td>{r.draft?.rank ?? '–'}</td>
                    <td>{r.draft?.total ?? '–'}</td>
                    <td>{r.baseline?.rank ?? '–'}</td>
                    <td>{r.baseline?.total ?? '–'}</td>
                    <td>{r.draft && !r.baseline ? 'only in the draft' : !r.draft && r.baseline ? 'only in the baseline' : changeText(r.change)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      )}
      <h4>Rules page changes</h4>
      {changed.length === 0 ? (
        <p>The rules pages are the same.</p>
      ) : (
        <ul className="playground-diff">
          {changed.map((l, i) => (
            <li key={i} className={l.op === '+' ? 'playground-diff__added' : 'playground-diff__removed'}>
              {l.op === '+' ? '+ added: ' : '− removed: '}
              {l.text || '(blank line)'}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
