/** The progress grid (006 US3): entities × the main board's other dimensions, worked ✓ / needed ·. */
import { Flag } from '../frame/Flag.js';
import { ColumnHeader } from '../frame/InfoTip.js';

export interface GridData {
  board: string;
  columns: string[];
  entities: { id: string; label: string; flag?: string; done: boolean; worked: string[] }[];
  validSetSize: number | null;
  workedCount: number;
  listable: boolean;
}

/** As the Worker's GRID_MAX_COLUMNS: wider grids (a column per contact) show one worked column, even from an older cached response. */
const MAX_COLUMNS = 60;

export function ProgressGrid({ grid, caption }: { grid: GridData; caption: string }) {
  const cols = grid.columns.length > MAX_COLUMNS ? [] : grid.columns;
  return (
    // A focusable, named region so the keyboard can scroll it sideways on a phone (WCAG 2.1.1).
    <div className="table-wrap" role="region" aria-label={caption} tabIndex={0}>
      <table className="table grid">
        <caption>
          {caption}: {grid.workedCount}
          {grid.validSetSize !== null ? ` of ${grid.validSetSize}` : ''} worked
        </caption>
        <thead>
          <tr>
            <ColumnHeader
              label="Entity"
              info="What this contest counts: a country (DXCC entity) in a country contest, otherwise a square, callsign or other item from its rules. ✓ means worked, · means still needed."
            />
            {cols.length ? (
              cols.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))
            ) : (
              <th scope="col">Worked</th>
            )}
          </tr>
        </thead>
        <tbody>
          {grid.entities.map((e) => {
            const worked = new Set(e.worked);
            return (
              <tr key={e.id}>
                <th scope="row">
                  {e.flag && <Flag code={e.flag} />}
                  {e.label}
                </th>
                {(cols.length ? cols : ['']).map((c) => {
                  const isWorked = cols.length ? worked.has(c) : e.done;
                  return (
                    <td key={c} className={isWorked ? 'grid__worked' : 'grid__needed'}>
                      <span aria-hidden="true">{isWorked ? '✓' : '·'}</span>
                      <span className="visually-hidden">
                        {e.label}
                        {c ? `, ${c}` : ''}: {isWorked ? 'worked' : 'needed'}
                      </span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
