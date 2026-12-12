// Web Worker for SQL coding problems: runs the candidate's query on in-memory SQLite (sql.js) in their browser,
// one fresh database per test dataset. Builds the tables the same way as server/src/utils/sqlData.js.
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

const ready = initSqlJs({ locateFile: () => wasmUrl });

function build(db, tables, data) {
  for (const t of tables) {
    db.run(`CREATE TABLE ${t.name} (${t.columns.map((c) => `${c.name} ${c.type}`).join(', ')})`);
    const rows = (data && data[t.name]) || [];
    if (!rows.length) continue;
    const stmt = db.prepare(`INSERT INTO ${t.name} VALUES (${t.columns.map(() => '?').join(', ')})`);
    try { for (const r of rows) stmt.run(r); } finally { stmt.free(); }
  }
}

self.onmessage = async (e) => {
  const { code, tables, datasets } = e.data;
  let SQL;
  try { SQL = await ready; } catch { self.postMessage({ loadError: 'SQL could not be loaded. Refresh the page and try again.' }); return; }
  if (!String(code || '').replace(/--.*$/gm, '').trim()) { self.postMessage({ compileError: 'Write a query first.' }); return; }
  const results = datasets.map((data) => {
    const db = new SQL.Database();
    const t0 = performance.now();
    try {
      build(db, tables, data);
      const out = db.exec(code);
      const last = out[out.length - 1];
      return { ok: true, value: { columns: last ? last.columns : [], rows: last ? last.values : [] }, ms: Math.round(performance.now() - t0) };
    } catch (err) {
      return { ok: false, error: String(err && err.message || err) };
    } finally { db.close(); }
  });
  // A query that fails on the sample fails the same way everywhere: show it as an error, like a compile error.
  if (!results[0].ok && results.every((r) => !r.ok && r.error === results[0].error)) { self.postMessage({ compileError: results[0].error }); return; }
  self.postMessage({ results });
};
