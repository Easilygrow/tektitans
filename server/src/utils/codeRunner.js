// Runs reference JavaScript or SQL (written by AI for a coding problem) in a separate Node process with a small
// memory limit, no environment variables and an overall time limit. Used only to work out expected outputs.
const { fork } = require('node:child_process');
const path = require('node:path');

const WORKERS = { js: path.join(__dirname, '..', 'workers', 'runJs.js'), sql: path.join(__dirname, '..', 'workers', 'runSql.js') };

function run(kind, message, timeoutMs) {
  return new Promise((resolve) => {
    let done = false;
    const child = fork(WORKERS[kind], [], { env: {}, execArgv: ['--max-old-space-size=64'], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    const finish = (out) => { if (done) return; done = true; clearTimeout(timer); child.kill('SIGKILL'); resolve(out); };
    const timer = setTimeout(() => finish({ error: 'Timed out' }), timeoutMs);
    child.on('message', finish);
    child.on('error', (e) => finish({ error: e.message }));
    child.on('exit', () => finish({ error: 'Stopped' }));
    child.send(message);
  });
}

const runJs = ({ code, fn, cases, timeoutMs = 8000 }) => run('js', { code, fn, cases }, timeoutMs);
// Reference SQL on each dataset (in-memory SQLite). Result per dataset: { ok, columns, rows } or { ok: false, error }.
const runSql = ({ tables, datasets, sql, timeoutMs = 10000 }) => run('sql', { tables, datasets, sql }, timeoutMs);

module.exports = { runJs, runSql };
