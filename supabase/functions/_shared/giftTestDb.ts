/** Nur für Tests: kleine Tabellen im Speicher mit der Abfrage-Kette, die die Geschenkkorb-Rechnungslogik nutzt. */
type Row = Record<string, unknown>;
export interface MemWrite { table: string; patch: Row; hits: number; error?: string }

export function memDb(tables: Record<string, Row[]>, opts: { failUpdate?: (table: string, patch: Row) => string | null } = {}) {
  const writes: MemWrite[] = [];
  const from = (table: string) => {
    let patch: Row | null = null;
    const filters: ((r: Row) => boolean)[] = [];
    const rows = () => (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
    const run = () => {
      if (!patch) return { data: rows(), error: null };
      const err = opts.failUpdate?.(table, patch) ?? null;
      if (err) { writes.push({ table, patch, hits: 0, error: err }); return { data: null, error: { message: err } }; }
      const hit = rows();
      hit.forEach((r) => Object.assign(r, patch));
      writes.push({ table, patch, hits: hit.length });
      return { data: hit.map((r) => ({ id: r.id })), error: null };
    };
    // deno-lint-ignore no-explicit-any
    const q: any = {
      select: () => q, order: () => q, limit: () => q,
      update: (p: Row) => { patch = p; return q; },
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q; },
      is: (c: string, v: unknown) => { filters.push((r) => (r[c] ?? null) === v); return q; },
      maybeSingle: () => { const r = run(); return Promise.resolve({ data: r.data?.[0] ?? null, error: r.error }); },
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
    };
    return q;
  };
  return { from, writes, tables };
}
