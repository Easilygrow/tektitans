// Runs reference JavaScript (written by AI for a coding problem) in a separate Node process with a small
// memory limit, no environment variables and an overall time limit. Used only to work out expected outputs.
const { fork } = require('node:child_process');
const path = require('node:path');

const WORKER = path.join(__dirname, '..', 'workers', 'runJs.js');

function runJs({ code, fn, cases, timeoutMs = 8000 }) {
  return new Promise((resolve) => {
    let done = false;
    const child = fork(WORKER, [], { env: {}, execArgv: ['--max-old-space-size=64'], stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
    const finish = (out) => { if (done) return; done = true; clearTimeout(timer); child.kill('SIGKILL'); resolve(out); };
    const timer = setTimeout(() => finish({ error: 'Timed out' }), timeoutMs);
    child.on('message', finish);
    child.on('error', (e) => finish({ error: e.message }));
    child.on('exit', () => finish({ error: 'Stopped' }));
    child.send({ code, fn, cases });
  });
}

module.exports = { runJs };
