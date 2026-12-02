/** Renders the engine's RulesView (002 renderRules) as accessible HTML (006 US2). */
import type { ReactNode } from 'react';

type Block =
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'table'; caption: string; head: string[]; rows: string[][] }
  | { kind: 'example'; caption: string; rows: [string, string, string][] }
  | { kind: 'callout'; text: string };

export interface RulesViewData {
  title: string;
  tagline?: string;
  sections: { id: string; heading: string; blocks: Block[] }[];
}

function BlockView({ b }: { b: Block }): ReactNode {
  switch (b.kind) {
    case 'paragraph':
      return <p>{b.text}</p>;
    case 'list':
      return (
        <ul>
          {b.items.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      );
    case 'callout':
      return <p className="notice notice--info">{b.text}</p>;
    case 'table':
    case 'example': {
      const head = b.kind === 'table' ? b.head : ['Contact', 'Counts as', 'Points'];
      return (
        <div className="table-wrap">
          <table className="table">
            <caption>{b.caption}</caption>
            <thead>
              <tr>
                {head.map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((cell, j) => (
                    <td key={j}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
  }
}

export function RulesView({ view }: { view: RulesViewData }) {
  return (
    <div className="rules">
      {view.tagline && <p className="lead">{view.tagline}</p>}
      {view.sections.map((s) => (
        <section key={s.id} aria-labelledby={`rules-${s.id}`}>
          <h2 id={`rules-${s.id}`}>{s.heading}</h2>
          {s.blocks.map((b, i) => (
            <BlockView key={i} b={b} />
          ))}
        </section>
      ))}
    </div>
  );
}
