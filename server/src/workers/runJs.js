// Child process: runs AI-written reference JavaScript for coding problems, away from the API process.
// No require, process or network inside the sandbox context; each call has a time limit; the parent kills this
// process if it runs too long overall. Input (IPC): { code, fn, cases: [args[]] }. Output: { results: [{ ok, value | error }] }.
const vm = require('node:vm');

process.on('message', ({ code, fn, cases }) => {
  const results = [];
  try {
    const ctx = vm.createContext(Object.create(null));
    vm.runInContext(`"use strict";\n${code}\n;globalThis.__fn = typeof ${fn} === 'function' ? ${fn} : undefined;`, ctx, { timeout: 2000 });
    if (typeof ctx.__fn !== 'function') throw new Error(`Function ${fn} not found`);
    for (const args of cases) {
      try {
        // Only a string crosses into the sandbox (host objects would expose the host's Function constructor).
        ctx.__json = JSON.stringify(args);
        const out = vm.runInContext('JSON.stringify(__fn(...JSON.parse(__json)))', ctx, { timeout: 1000 });
        results.push(out === undefined ? { ok: true, value: null } : { ok: true, value: JSON.parse(out) });
      } catch (e) { results.push({ ok: false, error: String(e && e.message).slice(0, 200) }); }
    }
    process.send({ results });
  } catch (e) {
    process.send({ error: String(e && e.message).slice(0, 200) });
  }
});
