// Child process: runs AI-written reference SQL for SQL coding problems on in-memory SQLite (sql.js, no files, no
// network), one database per dataset. The parent kills this process if it runs too long (for example an endless
// recursive query). Input (IPC): { tables, datasets, sql }. Output: { results: [{ ok, columns, rows } | { ok: false, error }] }.
const initSqlJs = require('sql.js');
const { buildDatabase } = require('../utils/sqlData');

process.on('message', async ({ tables, datasets, sql }) => {
  try {
    const SQL = await initSqlJs();
    const results = datasets.map((data) => {
      const db = new SQL.Database();
      try {
        buildDatabase(db, tables, data);
        const out = db.exec(sql);
        const last = out[out.length - 1];
        return { ok: true, columns: last ? last.columns : [], rows: last ? last.values : [] };
      } catch (e) {
        return { ok: false, error: String(e && e.message).slice(0, 200) };
      } finally { db.close(); }
    });
    process.send({ results });
  } catch (e) {
    process.send({ error: String(e && e.message).slice(0, 200) });
  }
});
