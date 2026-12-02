/**
 * A D1 binding for tests that throws on any write and records how many rows each read returned
 * (008: previews and projections write nothing and read in pages).
 */
const READ = /^\s*(SELECT|WITH|PRAGMA)\b/i;

export interface ReadOnlyDb {
  db: D1Database;
  /** Rows returned by each read, in order. */
  reads: number[];
  statements: () => number;
}

export function readOnlyDb(inner: D1Database): ReadOnlyDb {
  const reads: number[] = [];
  let statements = 0;
  const innerOf = new WeakMap<object, D1PreparedStatement>();
  const wrap = (stmt: D1PreparedStatement): D1PreparedStatement => {
    const w = {
      bind: (...v: unknown[]) => wrap(stmt.bind(...v)),
      all: async <T>() => {
        const r = await stmt.all<T>();
        reads.push(r.results.length);
        return r;
      },
      first: async <T>(col?: string) => {
        reads.push(1);
        return col === undefined ? stmt.first<T>() : stmt.first<T>(col);
      },
      raw: async <T>(o?: { columnNames?: boolean }) => {
        const r = (await stmt.raw<T>(o as { columnNames: true })) as unknown[];
        reads.push(r.length);
        return r;
      },
      run: async () => {
        const r = await stmt.run();
        reads.push(r.results?.length ?? 0);
        return r;
      },
    } as unknown as D1PreparedStatement;
    innerOf.set(w, stmt);
    return w;
  };
  const db = {
    prepare(sql: string) {
      statements++;
      if (!READ.test(sql)) throw new Error(`write attempted: ${sql.trim().slice(0, 80)}`);
      return wrap(inner.prepare(sql));
    },
    async batch<T>(stmts: D1PreparedStatement[]) {
      const rs = await inner.batch<T>(stmts.map((s) => innerOf.get(s) ?? s));
      for (const r of rs) reads.push(r.results.length);
      return rs;
    },
    exec: () => Promise.reject(new Error('exec attempted')),
    dump: () => Promise.reject(new Error('dump attempted')),
    withSession: () => {
      throw new Error('sessions not supported in tests');
    },
  } as unknown as D1Database;
  return { db, reads, statements: () => statements };
}
