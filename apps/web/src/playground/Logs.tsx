/**
 * Logs for the playground (010 US2, US6; contracts/ui.md): files and sample logs, each with its
 * entrant's callsign, the callsigns they also operated as, a group and declarations where the
 * draft uses them; and members typed for lists the page can't read. Nothing here is sent anywhere.
 */
import type { Contest } from '@worked-all/rules-engine';
import type { PlaygroundLog } from './score.js';

export interface LogRow extends PlaygroundLog {
  contacts: number;
  /** Station callsigns in the file other than the entrant's. */
  stations: string[];
}

const CALL = /^[A-Z0-9/]{3,20}$/;
const field = (text: string, name: string) => [...text.matchAll(new RegExp(`<${name}:\\d+(?::[A-Z])?>([^<\\s]+)`, 'gi'))].map((m) => m[1]!.toUpperCase());

/** A row for a log file: callsign from STATION_CALLSIGN (or OPERATOR), other stations suggested. */
export function logRow(id: string, name: string, adif: string, over: Partial<PlaygroundLog> = {}): LogRow {
  const stations = [...new Set([...field(adif, 'STATION_CALLSIGN'), ...field(adif, 'OPERATOR')])];
  const callsign = over.callsign ?? stations[0] ?? '';
  return {
    id,
    name,
    callsign,
    adif,
    aliases: over.aliases ?? [],
    group: over.group ?? null,
    declarations: over.declarations ?? {},
    contacts: (adif.match(/<eor>/gi) ?? []).length,
    stations: stations.filter((s) => s !== callsign),
  };
}

export const callsignProblem = (call: string) => (CALL.test(call.trim().toUpperCase()) ? null : 'Enter the entrant’s callsign (letters, digits and /).');

interface Props {
  rows: LogRow[];
  contest: Contest | null;
  onChange: (id: string, patch: Partial<LogRow>) => void;
  onRemove: (id: string) => void;
}

export function Logs({ rows, contest, onChange, onRemove }: Props) {
  const declarations = contest?.entry.declarations ?? [];
  const groups = Boolean((contest?.entry as { groups?: unknown } | undefined)?.groups);
  if (!rows.length) return <p>No logs yet. Add ADIF files, or the sample logs.</p>;
  return (
    <ul className="playground-logs">
      {rows.map((r) => {
        const problem = callsignProblem(r.callsign);
        const id = `log-${r.id}`;
        return (
          <li key={r.id} className="card">
            <p>
              <strong>{r.name}</strong> · {r.contacts.toLocaleString('en-GB')} contact{r.contacts === 1 ? '' : 's'}
            </p>
            <div className={`field${problem ? ' field--error' : ''}`}>
              <label htmlFor={`${id}-call`}>Entrant’s callsign</label>
              <input
                id={`${id}-call`}
                value={r.callsign}
                autoCapitalize="characters"
                aria-invalid={problem ? true : undefined}
                aria-describedby={problem ? `${id}-call-error` : undefined}
                onChange={(e) => onChange(r.id, { callsign: e.target.value.toUpperCase() })}
              />
              {problem && (
                <p className="field__error" id={`${id}-call-error`}>
                  {problem}
                </p>
              )}
            </div>
            <div className="field">
              <label htmlFor={`${id}-aliases`}>Also operated as</label>
              <input
                id={`${id}-aliases`}
                value={r.aliases.join(', ')}
                aria-describedby={`${id}-aliases-hint`}
                onChange={(e) =>
                  onChange(r.id, {
                    aliases: e.target.value
                      .split(/[\s,]+/)
                      .map((x) => x.toUpperCase())
                      .filter(Boolean),
                  })
                }
              />
              <p className="field__hint" id={`${id}-aliases-hint`}>
                Other callsigns this entrant used (a club call, say). Contacts made as anyone else don’t count.
              </p>
              {r.stations.filter((s) => !r.aliases.includes(s)).length > 0 && (
                <p>
                  In this file:{' '}
                  {r.stations
                    .filter((s) => !r.aliases.includes(s))
                    .map((s) => (
                      <button key={s} type="button" className="btn btn--small" onClick={() => onChange(r.id, { aliases: [...r.aliases, s] })}>
                        Add {s}
                      </button>
                    ))}
                </p>
              )}
            </div>
            {groups && (
              <div className="field">
                <label htmlFor={`${id}-group`}>Group</label>
                <input id={`${id}-group`} value={r.group ?? ''} onChange={(e) => onChange(r.id, { group: e.target.value.trim().toUpperCase() || null })} />
              </div>
            )}
            {declarations.map((d) => (
              <div className="field" key={d.id}>
                <label htmlFor={`${id}-decl-${d.id}`}>{d.label}</label>
                <select
                  id={`${id}-decl-${d.id}`}
                  value={r.declarations[d.id] ?? ''}
                  onChange={(e) => onChange(r.id, { declarations: { ...r.declarations, [d.id]: e.target.value } })}
                >
                  <option value="">Not declared</option>
                  {d.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
            ))}
            <button type="button" className="btn btn--small" onClick={() => onRemove(r.id)}>
              Remove {r.name}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

interface MembersProps {
  names: string[];
  values: Record<string, string>;
  errors: Record<string, { line: number; text: string }[]>;
  local: boolean;
  onChange: (name: string, text: string) => void;
}

export function TypedMembers({ names, values, errors, local, onChange }: MembersProps) {
  if (!names.length) return null;
  return (
    <section aria-labelledby="playground-members" className="playground-members">
      <h3 id="playground-members">Playground members</h3>
      <p>
        {local
          ? 'On this computer there are no club lists: type the callsigns this draft should treat as listed.'
          : `The ${names.join(' and ')} list${names.length === 1 ? '' : 's'} need${names.length === 1 ? 's' : ''} you to sign in; or type playground members.`}{' '}
        They stay in this page and are never sent.
      </p>
      {names.map((n) => (
        <div className="field" key={n}>
          <label htmlFor={`members-${n}`}>Playground {n}: one callsign per line, optionally followed by a group</label>
          <textarea id={`members-${n}`} rows={4} value={values[n] ?? ''} onChange={(e) => onChange(n, e.target.value)} />
          {(errors[n] ?? []).map((e) => (
            <p className="field__error" key={e.line}>
              Line {e.line} isn’t a callsign: “{e.text}”
            </p>
          ))}
        </div>
      ))}
    </section>
  );
}
