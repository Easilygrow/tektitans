// Runs the candidate's code in their own browser, inside a Web Worker (off the page, and stopped if it runs too long).
// JavaScript runs directly; Python runs on Pyodide (Python compiled to WebAssembly), loaded once from jsDelivr.
// Each test calls the candidate's function with the test's arguments and compares the return value.

const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v0.27.2/full/';
const RUN_LIMIT_MS = 6000; // all the tests of one run together
const PY_LOAD_LIMIT_MS = 60000; // first Python run downloads Pyodide (about 10 MB)

const JS_WORKER = `
self.onmessage = (e) => {
  const { code, fn, cases } = e.data;
  const results = [];
  let target;
  const logs = [];
  const fmt = (v) => { try { return typeof v === 'string' ? v : JSON.stringify(v); } catch { return String(v); } };
  self.console = { log: (...a) => logs.push(a.map(fmt).join(' ')), error: (...a) => logs.push(a.map(fmt).join(' ')), warn: (...a) => logs.push(a.map(fmt).join(' ')), info: (...a) => logs.push(a.map(fmt).join(' ')) };
  try {
    target = new Function(code + '\\n;return typeof ' + fn + " === 'function' ? " + fn + ' : undefined;')();
    if (typeof target !== 'function') throw new Error('Function ' + fn + ' was not found. Keep the function name as given.');
  } catch (err) {
    self.postMessage({ compileError: String(err && err.message || err), stdout: logs.join('\\n') });
    return;
  }
  for (const args of cases) {
    logs.length = 0;
    const t0 = performance.now();
    try {
      const out = target(...JSON.parse(JSON.stringify(args)));
      const json = JSON.stringify(out === undefined ? null : out);
      results.push({ ok: true, value: json === undefined ? null : JSON.parse(json), stdout: logs.join('\\n'), ms: Math.round(performance.now() - t0) });
    } catch (err) {
      results.push({ ok: false, error: String(err && err.message || err), stdout: logs.join('\\n') });
    }
  }
  self.postMessage({ results });
};`;

const PY_WORKER = `
let ready;
try { importScripts('${PYODIDE}pyodide.js'); ready = loadPyodide({ indexURL: '${PYODIDE}' }); } catch (err) { ready = Promise.reject(err); }
ready.catch(() => {});
self.onmessage = async (e) => {
  const { code, fn, cases } = e.data;
  let py;
  try { py = await ready; } catch (err) { self.postMessage({ loadError: 'Python could not be loaded. Check your internet connection and try again.' }); return; }
  self.postMessage({ loaded: true });
  py.globals.set('__code', code);
  py.globals.set('__fn', fn);
  py.globals.set('__cases', JSON.stringify(cases));
  const out = py.runPython(\`
import json, io, sys, time, traceback
__ns = {}
__res = {}
__buf = io.StringIO()
__old = sys.stdout
sys.stdout = __buf
try:
    exec(__code, __ns)
    __f = __ns.get(__fn)
    if not callable(__f):
        raise NameError("Function " + __fn + " was not found. Keep the function name as given.")
    __items = []
    for __args in json.loads(__cases):
        __buf.seek(0); __buf.truncate(0)
        __t = time.time()
        try:
            __v = __f(*__args)
            __items.append({"ok": True, "value": json.loads(json.dumps(__v)), "stdout": __buf.getvalue(), "ms": int((time.time() - __t) * 1000)})
        except Exception as __e:
            __items.append({"ok": False, "error": type(__e).__name__ + ": " + str(__e), "stdout": __buf.getvalue()})
    __res = {"results": __items}
except Exception as __e:
    __res = {"compileError": "".join(traceback.format_exception_only(type(__e), __e)).strip(), "stdout": __buf.getvalue()}
finally:
    sys.stdout = __old
json.dumps(__res)
\`);
  self.postMessage(JSON.parse(out));
};`;

const workers = {};
const urlFor = (src) => URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
function getWorker(language) {
  if (!workers[language]) {
    const w = language === 'sql' ? new Worker(new URL('./sqlWorker.js', import.meta.url), { type: 'module' }) : new Worker(urlFor(language === 'python' ? PY_WORKER : JS_WORKER));
    workers[language] = { w, loaded: language !== 'python' };
  }
  return workers[language];
}
function reset(language) {
  workers[language]?.w.terminate();
  delete workers[language];
}

// Runs the code on the cases. Returns { results: [{ ok, value, error, stdout, ms }] } or { compileError } or { timeout } or { loadError }.
// SQL: pass tables and datasets instead of fn and cases; each value is { columns, rows }.
// onStatus('loading-python') is called while Pyodide downloads.
export function runCode({ language, code, fn, cases, tables, datasets, onStatus }) {
  const slot = getWorker(language);
  return new Promise((resolve) => {
    let limit = slot.loaded ? RUN_LIMIT_MS : PY_LOAD_LIMIT_MS;
    if (!slot.loaded) onStatus?.('loading-python');
    let timer = setTimeout(() => stop({ timeout: true }), limit);
    function stop(result) {
      clearTimeout(timer);
      slot.w.onmessage = null;
      if (result.timeout || result.loadError) reset(language); // a stuck worker cannot be reused
      resolve(result);
    }
    slot.w.onmessage = (e) => {
      if (e.data.loaded) { // Pyodide is ready: from now on the normal time limit applies
        if (!slot.loaded) { slot.loaded = true; clearTimeout(timer); timer = setTimeout(() => stop({ timeout: true }), RUN_LIMIT_MS); onStatus?.('running'); }
        return;
      }
      stop(e.data);
    };
    slot.w.onerror = (e) => stop({ compileError: e.message || 'Your code could not run' });
    slot.w.postMessage(language === 'sql' ? { code, tables, datasets } : { code, fn, cases });
  });
}

// Compares a SQL result with the expected one: same number of columns (names are not checked), same rows;
// row order counts only when compare is 'ordered'. Decimals are compared to 6 places.
export function sameTable(got, want, compare = 'unordered') {
  if (!got || !want || got.columns.length !== want.columns.length || got.rows.length !== want.rows.length) return false;
  const cell = (v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v);
  const key = (r) => JSON.stringify(r.map(cell));
  const a = got.rows.map(key); const b = want.rows.map(key);
  if (compare !== 'ordered') { a.sort(); b.sort(); }
  return a.every((x, i) => x === b[i]);
}

// Compares a returned value with the expected one: exact, unordered (lists in any order) or float (1e-6).
export function same(got, want, compare = 'exact') {
  if (compare === 'float') {
    if (typeof got === 'number' && typeof want === 'number') return Math.abs(got - want) <= 1e-6 * Math.max(1, Math.abs(want));
    if (Array.isArray(got) && Array.isArray(want)) return got.length === want.length && got.every((g, i) => same(g, want[i], 'float'));
    return JSON.stringify(got) === JSON.stringify(want);
  }
  if (compare === 'unordered' && Array.isArray(got) && Array.isArray(want)) {
    const key = (v) => JSON.stringify(v);
    return got.length === want.length && JSON.stringify(got.map(key).sort()) === JSON.stringify(want.map(key).sort());
  }
  return JSON.stringify(got) === JSON.stringify(want);
}
