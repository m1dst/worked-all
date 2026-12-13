/** 029 (contracts/ui.md "Account page"): who sees the member's Year on the Air. */
import { useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { api } from '../lib/site.js';
import { ErrorSummary } from '../frame/forms.js';

export type WrappedChoice = 'public' | 'private' | 'none';
const OPTIONS: [WrappedChoice, string, string][] = [
  ['public', 'Public', "Anyone with the link can watch it, and it can be linked from the club's year."],
  ['private', 'Private', "Only you can see it when signed in; the link says it's private."],
  ['none', "Don't make one", "No story for you, and you're left out of the club's comparisons."],
];

export function YearOnTheAirChoice({ callsign, wrapped }: { callsign: string; wrapped: { choice: WrappedChoice; years: number[] } }) {
  const [choice, setChoice] = useState<WrappedChoice>(wrapped.choice);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    setError(null);
    setSaved(false);
    try {
      await api.post('/me/wrapped', { choice });
      setSaved(true);
    } catch (e) {
      setError(api.errorText(e));
    }
  };
  return (
    <section aria-labelledby="acc-wrapped">
      <h2 id="acc-wrapped">Year on the Air</h2>
      <p>Each year the club makes a story of your contacts in its schemes. Choose who can see yours.</p>
      <ErrorSummary message={error} />
      <fieldset className="choices">
        <legend>Who can see it</legend>
        {OPTIONS.map(([v, label, hint]) => (
          <label key={v} className="check">
            <input type="radio" name="wrapped-choice" value={v} checked={choice === v} onChange={() => setChoice(v)} /> {label}: {hint}
          </label>
        ))}
      </fieldset>
      <p className="row">
        <button type="button" className="btn btn--primary" onClick={() => void save()}>
          Save
        </button>
        <span role="status">{saved ? 'Saved.' : ''}</span>
      </p>
      {wrapped.years.length ? (
        <ul>
          {[...wrapped.years].reverse().map((y) => (
            <li key={y}>
              <Link to={`/wrapped/${y}/${callsign}`}>{`Your ${y} on the air`}</Link>
            </li>
          ))}
        </ul>
      ) : (
        <p>There's no Year on the Air for you yet.</p>
      )}
    </section>
  );
}
