// SQL coding problems: tables (name + columns) and datasets (rows per table) become an in-memory SQLite database.
// The same steps run in the candidate's browser (client/src/pages/candidate/sqlWorker.js); keep the two in step.
const IDENT = /^[A-Za-z_][A-Za-z0-9_]{0,40}$/;
const TYPES = ['INTEGER', 'REAL', 'TEXT', 'DATE', 'BOOLEAN'];

const cleanType = (t) => { const u = String(t || '').toUpperCase(); return TYPES.find((x) => u.startsWith(x)) || 'TEXT'; };

// Keeps only safe table and column names and plain values. Returns null when the tables are unusable.
function cleanTables(tables) {
  const out = (Array.isArray(tables) ? tables : []).slice(0, 5).map((t) => ({
    name: String(t && t.name || '').trim(),
    columns: (Array.isArray(t && t.columns) ? t.columns : []).slice(0, 10).map((c) => ({ name: String(c && c.name || '').trim(), type: cleanType(c && c.type) }))
  }));
  const ok = out.length > 0 && out.every((t) => IDENT.test(t.name) && t.columns.length > 0 && t.columns.every((c) => IDENT.test(c.name)));
  return ok ? out : null;
}

// data: { tableName: [[value per column], ...] }. Rows with the wrong number of values are skipped.
function cleanDataset(tables, data) {
  const out = {};
  for (const t of tables) {
    const rows = Array.isArray(data && data[t.name]) ? data[t.name] : [];
    out[t.name] = rows.filter((r) => Array.isArray(r) && r.length === t.columns.length)
      .map((r) => r.map((v) => (v === null || typeof v === 'number' || typeof v === 'string' ? v : typeof v === 'boolean' ? (v ? 1 : 0) : String(v))))
      .slice(0, 60);
  }
  return out;
}

function buildDatabase(db, tables, data) {
  for (const t of tables) {
    db.run(`CREATE TABLE ${t.name} (${t.columns.map((c) => `${c.name} ${c.type}`).join(', ')})`);
    const rows = (data && data[t.name]) || [];
    if (!rows.length) continue;
    const stmt = db.prepare(`INSERT INTO ${t.name} VALUES (${t.columns.map(() => '?').join(', ')})`);
    try { for (const r of rows) stmt.run(r); } finally { stmt.free(); }
  }
}

module.exports = { cleanTables, cleanDataset, buildDatabase, IDENT };
