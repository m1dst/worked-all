/**
 * The Bingo card verifier (011 US3, contracts/http-ui-cli.md), loaded as its own chunk. Before
 * uploads close it shows the fingerprint and when the seed will be revealed. After, anyone can
 * check the seed against the fingerprint published at the start, and draw any entrant's card with
 * the same engine function the site uses, in their own browser.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { bingoCard, bingoDefinition, CARD_FREE, type Contest } from '@worked-all/rules-engine';
import { ErrorSummary } from '../frame/forms.js';
import { api, formatUtc } from '../lib/site.js';
import { BingoCard, type CardData } from '../public/BingoCard.js';

interface CardsData {
  id: string;
  size: number;
  freeCentre: boolean;
  diagonals: boolean;
  members: string[];
  fingerprint: string;
  publishedAt: string;
  seed: string | null;
  revealsAt: string;
}

/** SHA-256 hex of the fingerprint text (research R4). */
async function fingerprintOf(id: string, seed: string, members: readonly string[]): Promise<string> {
  const bytes = new TextEncoder().encode(`worked-all-bingo-seed|${id}|${seed}|${JSON.stringify(members)}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function cardData(targets: string[], size: number): CardData {
  return {
    size,
    squares: targets.map((t, i) => ({
      row: Math.floor(i / size) + 1,
      column: (i % size) + 1,
      target: t,
      label: t === CARD_FREE ? 'Free' : t,
      free: t === CARD_FREE,
      marked: null,
    })),
    lines: [],
    fullHouse: false,
  };
}

export default function Cards({ contestId }: { contestId: string }) {
  const [data, setData] = useState<CardsData | null>(null);
  const [title, setTitle] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [check, setCheck] = useState<boolean | null>(null);
  const [call, setCall] = useState('');
  const [shown, setShown] = useState<{ call: string; card: CardData } | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);

  useEffect(() => {
    api.get<CardsData>(`/contests/${encodeURIComponent(contestId)}/cards`).then(setData, (e) => setError(api.errorText(e)));
    api.get<{ title: string }>(`/contests/${encodeURIComponent(contestId)}`).then(
      (c) => setTitle(c.title),
      () => undefined,
    );
  }, [contestId]);

  async function verify() {
    if (!data?.seed) return;
    setCheck((await fingerprintOf(data.id, data.seed, data.members)) === data.fingerprint);
  }

  async function show(e: FormEvent) {
    e.preventDefault();
    setCardError(null);
    const callsign = call.trim().toUpperCase();
    if (!/^[A-Z0-9/]{3,20}$/.test(callsign)) return setCardError('Enter a callsign, such as G4ABC.');
    if (!data?.seed) return;
    try {
      const doc = await api.get<{ rules: Contest }>(`/contests/${encodeURIComponent(contestId)}/document`);
      const targets = bingoCard(data.members, { contest: doc.rules, bingo: bingoDefinition(doc.rules) }, data.seed, callsign);
      setShown({ call: callsign, card: cardData(targets, data.size) });
    } catch (err) {
      setCardError(api.errorText(err));
    }
  }

  const base = `/contests/${encodeURIComponent(contestId)}`;
  return (
    <>
      <p className="crumbs">
        <Link to={base}>{title || 'Contest'}</Link>
      </p>
      <h1 tabIndex={-1}>Check the Bingo cards</h1>
      <ErrorSummary message={error} />
      {!data && !error && <p>Loading…</p>}
      {data && (
        <>
          <p>Every card is drawn from a secret seed fixed when the contest was published. Its fingerprint, published on {formatUtc(data.publishedAt)}, is:</p>
          <p>
            <code className="break">{data.fingerprint}</code>
          </p>
          {data.seed === null ? (
            <p>The seed is revealed when uploads close on {formatUtc(data.revealsAt)}. Then you can check the fingerprint and every card here.</p>
          ) : (
            <>
              <p>
                The seed: <code className="break">{data.seed}</code>
              </p>
              <p>
                <button type="button" className="btn" onClick={() => void verify()}>
                  Check the fingerprint
                </button>
              </p>
              {check !== null && (
                <p role="status" className={check ? 'notice notice--ok' : 'notice notice--warn'}>
                  {check
                    ? `✓ The seed matches the fingerprint published on ${formatUtc(data.publishedAt)}.`
                    : '✗ The seed does not match the published fingerprint. Please tell the organisers.'}
                </p>
              )}
              <form onSubmit={(e) => void show(e)} noValidate className="form">
                <h2>Show a card</h2>
                <div className="field">
                  <label htmlFor="card-call">Callsign</label>
                  <input id="card-call" value={call} onChange={(e) => setCall(e.target.value)} autoCapitalize="characters" spellCheck={false} />
                </div>
                <button type="submit" className="btn">
                  Show the card
                </button>
              </form>
              <ErrorSummary message={cardError} />
              {shown && <BingoCard card={shown.card} caption={`${shown.call}'s card`} />}
            </>
          )}
        </>
      )}
    </>
  );
}
