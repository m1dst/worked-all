/** ADR-0041, 039: a D1 wrapper that counts queries and rows read, for the runner's budget and the read guard. */
type Meta = { meta?: { rows_read?: number } };

/**
 * Counts the D1 queries made through it (a batch is one, as for the per-invocation limit) and,
 * since 039, the rows they read (D1's `meta.rows_read`, FR-006). `first()` gives no meta, so it is
 * run as `all()` here and its first row returned.
 */
export function countingD1(db: D1Database): { db: D1Database; queries: () => number; rowsRead: () => number } {
  let n = 0;
  let read = 0;
  const add = <T>(r: T): T => {
    read += (r as Meta)?.meta?.rows_read ?? 0;
    return r;
  };
  const wrapStmt = (s: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(s, {
      get(target, prop) {
        const v = Reflect.get(target, prop, target) as unknown;
        if (prop === 'bind') return (...args: unknown[]) => wrapStmt((v as (...a: unknown[]) => D1PreparedStatement).apply(target, args));
        if (prop === 'first')
          return async (column?: string) => {
            n++;
            const row = add(await target.all<Record<string, unknown>>()).results[0];
            if (row === undefined) return null;
            return column === undefined ? row : (row[column] ?? null);
          };
        if (prop === 'all' || prop === 'run')
          return async (...args: unknown[]) => {
            n++;
            return add(await (v as (...a: unknown[]) => Promise<unknown>).apply(target, args));
          };
        if (prop === 'raw')
          return (...args: unknown[]) => {
            n++;
            return (v as (...a: unknown[]) => unknown).apply(target, args);
          };
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
  const counted = new Proxy(db, {
    get(target, prop) {
      const v = Reflect.get(target, prop, target) as unknown;
      if (prop === 'prepare') return (sql: string) => wrapStmt(target.prepare(sql));
      if (prop === 'batch')
        return async (stmts: D1PreparedStatement[]) => {
          n++;
          const results = await target.batch(stmts);
          for (const r of results) add(r);
          return results;
        };
      if (prop === 'exec')
        return (sql: string) => {
          n++;
          return target.exec(sql);
        };
      return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
  return { db: counted, queries: () => n, rowsRead: () => read };
}
