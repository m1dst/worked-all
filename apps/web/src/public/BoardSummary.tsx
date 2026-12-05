/**
 * 021 (owner, 2026-12-05: "for each contest the rules are different; a summary on each leaderboard"):
 * a short "how this table scores" box above a leaderboard, in the rules page's own words (the
 * engine's generated text, so it always matches the rules): what you collect, how you score, and
 * this table's own line. Links to the full rules.
 */
import { useEffect, useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { api } from '../lib/site.js';
import type { RulesViewData } from './rules-view.js';

type Block = RulesViewData['sections'][number]['blocks'][number];

const paragraphs = (blocks: readonly Block[] | undefined, n: number): string[] =>
  (blocks ?? []).flatMap((b) => (b.kind === 'paragraph' ? [b.text] : [])).slice(0, n);

/** The summary lines for one board, from a contest's rules view (exported for tests). */
export function summaryOf(view: RulesViewData, boardTitle: string): { tagline: string | null; lines: string[]; board: string | null } {
  const section = (id: string) => view.sections.find((s) => s.id === id)?.blocks;
  const boards = section('leaderboards-and-awards') ?? [];
  const list = boards.find((b) => b.kind === 'list');
  const own = list && list.kind === 'list' ? (list.items.find((i) => i.startsWith(`${boardTitle}:`)) ?? null) : null;
  return {
    tagline: view.tagline ?? null,
    lines: [...paragraphs(section('what-counts'), 1), ...paragraphs(section('how-you-score'), 2)],
    board: own
      ? own
          .slice(boardTitle.length + 1)
          .trim()
          .replace(/^./, (c) => c.toUpperCase())
      : null,
  };
}

export function BoardSummary({ contestId, boardTitle }: { contestId: string; boardTitle: string }) {
  const [view, setView] = useState<RulesViewData | null>(null);
  useEffect(() => {
    let live = true;
    api.get<RulesViewData>(`/contests/${encodeURIComponent(contestId)}/rules`).then(
      (v) => live && setView(v),
      () => live && setView(null),
    );
    return () => {
      live = false;
    };
  }, [contestId]);
  if (!view) return null;
  const s = summaryOf(view, boardTitle);
  if (!s.lines.length && !s.board) return null;
  return (
    <section className="card board-summary" aria-labelledby="board-summary">
      <h2 id="board-summary" className="h3">
        How this table scores
      </h2>
      {s.tagline && <p className="board-summary__tagline">{s.tagline}</p>}
      <ul>
        {s.lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
        {s.board && <li>This table: {s.board}.</li>}
      </ul>
      <p className="board-summary__more">
        <Link to={`/contests/${encodeURIComponent(contestId)}/rules`}>The full rules</Link>
      </p>
    </section>
  );
}
