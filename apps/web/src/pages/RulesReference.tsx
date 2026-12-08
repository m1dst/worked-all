/**
 * 022 (US3): the contest rules reference, rendered from the generated model at
 * /schema/reference@1.json and the vocabulary at /schema/registry@1.json (both static files built
 * from the rules engine). The same model makes docs/rules-reference.md.
 */
import { useEffect, useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { ErrorSummary } from '../frame/forms.js';
import { PageBanner } from '../frame/PageBanner.js';

interface Setting {
  path: string;
  type: string;
  required: boolean;
  allowed: string | null;
  description: string;
  examples: string[];
  sameAs: string | null;
}
interface Section {
  id: string;
  title: string;
  description: string;
  settings: Setting[];
  example: { preset: string; json: string } | null;
}
interface Model {
  title: string;
  intro: string[];
  sections: Section[];
}
interface Vocabulary {
  description: string;
  predicates: { description: string; example: unknown };
  fields: { name: string; type: string; group: string; description: string; adif?: string }[];
  operators: { name: string; accepts: string[]; operand: { type: string; description: string }; reads: string; example: string }[];
  patterns: { name: string; description: string; examples?: string[] }[];
  dimensions: { name: string; description: string; of: string }[];
  aggregates: { kind: string; description: string; settings: string[]; required: string[] }[];
  bonuses: { kind: string; description: string; settings: string[]; required: string[] }[];
  tieBreaks: { key: string; description: string }[];
}

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`Couldn't load ${path} (${r.status}).`);
  return (await r.json()) as T;
}

function Table({ label, head, rows }: { label: string; head: string[]; rows: (string | React.ReactNode)[][] }) {
  return (
    <div className="table-wrap" role="region" aria-label={label} tabIndex={0}>
      <table className="table reference-table">
        <caption className="visually-hidden">{label}</caption>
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
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const code = (s: string) => <code className="break">{s}</code>;
const settingsList = (s: string[], req: string[]) =>
  s.map((k, i) => (
    <span key={k}>
      {i > 0 && ', '}
      {req.includes(k) ? <strong>{k}</strong> : k}
    </span>
  ));

export function RulesReference() {
  const [model, setModel] = useState<Model | null>(null);
  const [vocab, setVocab] = useState<Vocabulary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([getJson<Model>('/schema/reference@1.json'), getJson<Vocabulary>('/schema/registry@1.json')]).then(
      ([m, v]) => {
        setModel(m);
        setVocab(v);
      },
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    );
  }, []);

  return (
    <>
      <PageBanner
        art="book"
        pill="Contest rules"
        title="Rules reference"
        subtitle="Every setting a Worked All contest file can hold, with examples from real schemes"
      />
      <ErrorSummary message={error} />
      {!model && !error && <p role="status">Loading the reference…</p>}
      {model && vocab && (
        <>
          {model.intro.map((p) => (
            <p key={p}>{p}</p>
          ))}
          <p>
            For AI assistants and editors: the <a href="/schema/contest@1.schema.json">contest schema</a> (JSON Schema), the{' '}
            <a href="/schema/registry@1.json">vocabulary</a>, the <a href="/schema/rules-for-agents.md">agent guide</a> and <a href="/llms.txt">llms.txt</a>.
            Try a contest in the <Link to="/playground">rules playground</Link>.
          </p>
          <nav aria-label="Sections of the reference" className="toc">
            <ul>
              {model.sections.map((s) => (
                <li key={s.id}>
                  <a href={`#ref-${s.id}`}>{s.title}</a>
                </li>
              ))}
              <li>
                <a href="#ref-conditions">Conditions</a>
              </li>
              <li>
                <a href="#ref-vocabulary">Vocabulary</a>
              </li>
            </ul>
          </nav>
          {model.sections.map((s) => (
            <section key={s.id} aria-labelledby={`ref-${s.id}`}>
              <h2 id={`ref-${s.id}`} tabIndex={-1}>
                {s.title}
              </h2>
              <p>{s.description}</p>
              <Table
                label={`${s.title}: settings`}
                head={['Setting', 'Type', 'Required', 'Allowed', 'Meaning']}
                rows={s.settings.map((x) => [
                  code(x.path),
                  x.type,
                  x.required ? 'Yes' : '',
                  x.allowed ?? '',
                  x.sameAs ? (
                    <>As {code(x.sameAs)}.</>
                  ) : (
                    <>
                      {x.description}
                      {x.examples.length > 0 && (
                        <>
                          {' '}
                          Example:{' '}
                          {x.examples.map((e, i) => (
                            <span key={i}>
                              {i > 0 && ', '}
                              {code(e)}
                            </span>
                          ))}
                          .
                        </>
                      )}
                    </>
                  ),
                ])}
              />
              {s.example && (
                <details className="howto">
                  <summary>Example from the {s.example.preset} preset</summary>
                  <pre className="reference-example">
                    <code>{s.example.json}</code>
                  </pre>
                </details>
              )}
            </section>
          ))}
          <section aria-labelledby="ref-conditions">
            <h2 id="ref-conditions" tabIndex={-1}>
              Conditions
            </h2>
            <p>{vocab.predicates.description}</p>
            <pre className="reference-example">
              <code>{JSON.stringify(vocab.predicates.example, null, 2)}</code>
            </pre>
          </section>
          <section aria-labelledby="ref-vocabulary">
            <h2 id="ref-vocabulary" tabIndex={-1}>
              Vocabulary
            </h2>
            <p>{vocab.description}</p>
            <h3>Fields</h3>
            <Table
              label="Fields"
              head={['Field', 'Type', 'Group', 'From the log', 'Meaning']}
              rows={vocab.fields.map((f) => [code(f.name), f.type, f.group, f.adif ? code(f.adif) : 'derived', f.description])}
            />
            <h3>Operators</h3>
            <Table
              label="Operators"
              head={['Operator', 'Works on', 'Takes', 'Reads as', 'Example']}
              rows={vocab.operators.map((o) => [code(o.name), o.accepts.join(', '), `${o.operand.type}: ${o.operand.description}`, o.reads, code(o.example)])}
            />
            <h3>Callsign patterns</h3>
            <Table
              label="Callsign patterns"
              head={['Pattern', 'Matches', 'Examples']}
              rows={vocab.patterns.map((p) => [code(p.name), p.description, (p.examples ?? []).join(', ')])}
            />
            <h3>Built-in classifications</h3>
            <Table
              label="Built-in classifications"
              head={['Name', 'Meaning', 'Of']}
              rows={vocab.dimensions.map((d) => [code(d.name), d.description, code(d.of)])}
            />
            <h3>Score kinds</h3>
            <Table
              label="Score kinds"
              head={['Kind', 'Meaning', 'Settings (required in bold)']}
              rows={vocab.aggregates.map((a) => [code(a.kind), a.description, settingsList(a.settings, a.required)])}
            />
            <h3>Bonus kinds</h3>
            <Table
              label="Bonus kinds"
              head={['Kind', 'Meaning', 'Settings (required in bold)']}
              rows={vocab.bonuses.map((b) => [code(b.kind), b.description, settingsList(b.settings, b.required)])}
            />
            <h3>Tie-breaks</h3>
            <Table label="Tie-breaks" head={['Key', 'Meaning']} rows={vocab.tieBreaks.map((t) => [code(t.key), t.description])} />
          </section>
        </>
      )}
    </>
  );
}

export default RulesReference;
