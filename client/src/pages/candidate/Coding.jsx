// Coding practice (HackerRank-style) for tech candidates: the Coding tab of the practice hub, and the solve page.
// AI writes a function problem (data structures and algorithms) for a level; the candidate's JavaScript or Python runs in their browser.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useApi } from '../../api/hooks';
import { Empty, ErrorBox, Icon, Spinner, useToast } from '../../components/ui';
import { date } from '../../utils';
import { LEVEL_LABEL } from './testLinks';
import { runCode, same, sameTable } from './codeRunner';

const LANG = { javascript: 'JavaScript', python: 'Python 3' };
const TRACKS = { dsa: 'DSA', sql: 'SQL' };
const stored = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const problemUrl = (id) => `/candidate/coding/${id}`;
const show = (v) => JSON.stringify(v);
const argsText = (p, args) => p.params.map((x, i) => `${x.name} = ${show(args[i])}`).join('\n');

// ---------- the Coding tab ----------
export function CodingPractice() {
  const { data, loading, error, reload } = useApi('/coding');
  const [level, setLevel] = useState('easy');
  const [track, setTrack] = useState(() => (stored('tt_code_track', 'dsa') === 'sql' ? 'sql' : 'dsa'));
  const [language, setLanguage] = useState(() => (LANG[stored('tt_code_lang', 'javascript')] ? stored('tt_code_lang', 'javascript') : 'javascript'));
  const [busy, setBusy] = useState(false);
  const [startError, setStartError] = useState(null);
  const nav = useNavigate();

  async function start() {
    setBusy(true); setStartError(null);
    try { localStorage.setItem('tt_code_track', track); localStorage.setItem('tt_code_lang', language); } catch { /* storage off */ }
    try { const r = await api('/coding', { method: 'POST', body: { level, language: track === 'sql' ? 'sql' : language } }); nav(problemUrl(r.attempt._id)); }
    catch (e) { setStartError(e); setBusy(false); }
  }

  if (loading && !data) return <Spinner />;
  const items = data?.items || [];
  const solved = items.filter((i) => i.solved).length;
  return (
    <div className="stack-6">
      <ErrorBox error={error} onRetry={reload} />
      <section className="pw-card stack-4" aria-labelledby="cd-title">
        <div className="stack-2">
          <h2 id="cd-title" className="pw-h4"><Icon name="code" size={18} /> Coding practice</h2>
          <p className="pw-support">Practise like on HackerRank. <strong>DSA:</strong> write one function in JavaScript or Python. <strong>SQL:</strong> write one query on the given tables. Run it on the sample, then submit to check it against hidden tests. Your code runs in your browser.</p>
        </div>
        <div className="cd-start">
            <div className="field">
              <span className="pw-label">Track</span>
              <div className="chips" role="group" aria-label="Track">
                {Object.entries(TRACKS).map(([k, l]) => <button key={k} type="button" className="chip" aria-pressed={track === k} onClick={() => setTrack(k)}>{l}</button>)}
              </div>
            </div>
            {track === 'dsa' && <div className="field">
              <label className="pw-label" htmlFor="cd-lang">Language</label>
              <select id="cd-lang" className="select" value={language} onChange={(e) => setLanguage(e.target.value)}>
                {Object.entries(LANG).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>}
            <div className="field">
              <span className="pw-label">Level</span>
              <div className="chips" role="group" aria-label="Level">
                {Object.entries(LEVEL_LABEL).map(([v, l]) => <button key={v} type="button" className="chip" aria-pressed={level === v} onClick={() => setLevel(v)}>{l}</button>)}
              </div>
            </div>
            <button type="button" className="pw-btn pw-btn--primary" disabled={busy} onClick={start}><Icon name="play" size={16} />{busy ? 'Writing problem…' : 'New problem'}</button>
        </div>
        {busy && <p className="pw-support" role="status">AI is writing your problem and checking its tests. This takes 15 to 30 seconds.</p>}
        <ErrorBox error={startError} />
        <p className="pw-support" style={{ fontSize: 14 }}>Up to {data?.perDay || 10} new problems in 24 hours ({data?.usedToday || 0} used). Coding scores are for practice and are not shown to employers.</p>
      </section>

      <section className="pw-card stack-4" aria-labelledby="cd-list">
        <div className="row-between"><h2 id="cd-list" className="pw-h4">Your problems</h2>{items.length > 0 && <span className="pw-label" style={{ fontWeight: 500 }}>{solved} of {items.length} solved</span>}</div>
        {!items.length ? <Empty title="No problems yet" text="Start a problem above. It stays here so you can come back to it." /> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Problem</th><th>Track</th><th>Level</th><th>Best score</th><th>Date</th><th /></tr></thead>
            <tbody>{items.map((i) => (
              <tr key={i._id}>
                <td><div className="cell-title"><strong>{i.title}</strong>{i.topic && <span>{i.topic}</span>}</div></td>
                <td>{i.track === 'sql' ? 'SQL' : `DSA · ${LANG[i.language] || i.language}`}</td><td>{LEVEL_LABEL[i.level]}</td>
                <td>{i.solved ? <span className="cd-badge is-pass"><Icon name="check" size={14} />Solved</span> : i.bestScore != null ? `${i.bestScore}%` : <span className="muted">Not submitted</span>}</td>
                <td className="muted" style={{ whiteSpace: 'nowrap' }}>{date(i.createdAt)}</td>
                <td className="cd-act">{i.solved
                  ? <Link className="pw-btn pw-btn--secondary pw-btn--sm" to={problemUrl(i._id)}><Icon name="eye" size={16} />Open</Link>
                  : <Link className="pw-btn pw-btn--primary pw-btn--sm" to={problemUrl(i._id)}><Icon name="play" size={16} />{i.submissions ? 'Continue test' : 'Start test'}</Link>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </div>
  );
}

// ---------- problem text: paragraphs, with `code` ----------
function Rich({ text }) {
  return String(text || '').split(/\n{2,}/).map((para, i) => (
    <p key={i}>{para.split(/(`[^`]+`)/).map((part, k) => (part.startsWith('`') && part.endsWith('`') ? <code key={k}>{part.slice(1, -1)}</code> : part))}</p>
  ));
}

// ---------- a SQL table or query result ----------
function DataTable({ columns, rows, max = 50 }) {
  if (!columns.length) return <p className="cd-console__hint">No columns returned.</p>;
  return (
    <div className="cd-table-wrap"><table className="cd-table">
      <thead><tr>{columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
      <tbody>
        {rows.slice(0, max).map((r, i) => <tr key={i}>{r.map((v, k) => <td key={k} className={v === null ? 'is-null' : ''}>{v === null ? 'NULL' : String(v)}</td>)}</tr>)}
        {!rows.length && <tr><td colSpan={columns.length} className="is-null">No rows</td></tr>}
      </tbody>
    </table>{rows.length > max && <p className="cd-console__hint">Showing {max} of {rows.length} rows.</p>}</div>
  );
}

function SqlProblem({ p }) {
  const sample = p.tests.find((t) => t.sample) || p.tests[0];
  return (
    <>
      <h2 className="cd-sub">Tables</h2>
      {p.tables.map((t) => (
        <div key={t.name} className="stack-2">
          <div className="cd-schema"><code>{t.name}</code><span>{t.columns.map((c) => `${c.name} ${c.type}`).join(', ')}</span></div>
          <DataTable columns={t.columns.map((c) => c.name)} rows={sample.data[t.name] || []} max={12} />
        </div>
      ))}
      <h2 className="cd-sub">Expected output for this data</h2>
      <DataTable columns={sample.expected.columns} rows={sample.expected.rows} max={12} />
      {p.explanation && <p className="cd-text cd-explain"><strong>Explanation:</strong> {p.explanation}</p>}
      <p className="pw-support" style={{ fontSize: 13 }}>1 sample and {p.tests.length - 1} hidden datasets · {p.compare === 'ordered' ? 'row order is checked' : 'any row order is accepted'} · column names are not checked · SQLite.</p>
    </>
  );
}

// ---------- code editor: line numbers, Tab indents, Enter keeps the indent ----------
function CodeEditor({ value, onChange, language }) {
  const ta = useRef(null);
  const gutter = useRef(null);
  const lines = value.split('\n').length;
  const indent = language === 'python' ? '    ' : '  ';
  const edit = (next, caret) => {
    onChange(next);
    requestAnimationFrame(() => { if (ta.current) { ta.current.selectionStart = ta.current.selectionEnd = caret; } });
  };
  const onKeyDown = (e) => {
    const el = e.currentTarget;
    const { selectionStart: s, selectionEnd: en } = el;
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      if (e.shiftKey) {
        const lineStart = value.lastIndexOf('\n', s - 1) + 1;
        const n = value.slice(lineStart, lineStart + indent.length).match(/^ */)[0].length;
        if (n) edit(value.slice(0, lineStart) + value.slice(lineStart + n), Math.max(lineStart, s - n));
      } else edit(value.slice(0, s) + indent + value.slice(en), s + indent.length);
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const lineStart = value.lastIndexOf('\n', s - 1) + 1;
      const line = value.slice(lineStart, s);
      let pad = line.match(/^\s*/)[0];
      if (/[{[(:]\s*$/.test(line)) pad += indent;
      edit(`${value.slice(0, s)}\n${pad}${value.slice(en)}`, s + 1 + pad.length);
    }
  };
  return (
    <div className="cd-editor">
      <div className="cd-editor__gutter" ref={gutter} aria-hidden="true">{Array.from({ length: lines }, (_, i) => <span key={i}>{i + 1}</span>)}</div>
      <textarea ref={ta} className="cd-editor__input" value={value} spellCheck={false} autoCapitalize="off" autoComplete="off" autoCorrect="off" aria-label="Code editor"
        onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} onScroll={(e) => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; }} />
    </div>
  );
}

// ---------- results of one run ----------
function Results({ run, problem }) {
  const [open, setOpen] = useState(0);
  useEffect(() => setOpen(0), [run]);
  if (!run) return <p className="cd-console__hint">Run your code to see the output of the sample tests here. Submit runs every test, including the hidden ones.</p>;
  if (run.status) return <p className="cd-console__hint" role="status"><span className="spinner spinner--sm" />{run.status}</p>;
  if (run.loadError) return <p className="cd-console__err">{run.loadError}</p>;
  if (run.timeout) return <p className="cd-console__err"><strong>Time limit exceeded.</strong> Your code took too long. Check for an endless loop, or make it faster.</p>;
  if (run.compileError) return <div className="stack-2"><strong className="cd-console__err">Your code has an error</strong><pre className="cd-pre cd-pre--err">{run.compileError}</pre>{run.stdout && <pre className="cd-pre">{run.stdout}</pre>}</div>;
  const rows = run.rows;
  const passed = rows.filter((r) => r.pass).length;
  const cur = rows[open];
  return (
    <div className="stack-3">
      <div className={`cd-summary ${passed === rows.length ? 'is-pass' : 'is-fail'}`} role="status">
        <Icon name={passed === rows.length ? 'check' : 'alert'} size={18} />
        <strong>{run.submit ? (passed === rows.length ? 'All tests passed. Problem solved!' : `${passed} of ${rows.length} tests passed`) : (passed === rows.length ? 'Sample tests passed' : `${passed} of ${rows.length} sample tests passed`)}</strong>
        {run.submit && <span>Score {Math.round((passed / rows.length) * 100)}%</span>}
      </div>
      <div className="cd-cases" role="tablist">
        {rows.map((r, i) => (
          <button key={i} type="button" role="tab" aria-selected={open === i} className={`cd-case ${r.pass ? 'is-pass' : 'is-fail'}`} onClick={() => setOpen(i)}>
            <Icon name={r.pass ? 'check' : 'close'} size={14} />{r.sample ? (problem.kind === 'sql' ? 'Sample data' : `Sample ${i + 1}`) : `Test ${i + 1}`}{!r.sample && <Icon name="key" size={12} />}
          </button>
        ))}
      </div>
      {cur && cur.sample && problem.kind === 'sql' && (
        <div className="cd-io">
          <div><span className="pw-label">Your output</span>{cur.error ? <pre className="cd-pre cd-pre--err">{cur.error}</pre> : <DataTable columns={cur.value.columns} rows={cur.value.rows} />}</div>
          <div><span className="pw-label">Expected output</span><DataTable columns={cur.expected.columns} rows={cur.expected.rows} /></div>
        </div>
      )}
      {cur && (problem.kind === 'sql' && cur.sample ? null : cur.sample ? (
        <div className="cd-io">
          <div><span className="pw-label">Input</span><pre className="cd-pre">{argsText(problem, cur.args)}</pre></div>
          <div><span className="pw-label">Your output</span><pre className={`cd-pre ${cur.pass ? '' : 'cd-pre--err'}`}>{cur.error ? cur.error : show(cur.value)}</pre></div>
          <div><span className="pw-label">Expected output</span><pre className="cd-pre">{show(cur.expected)}</pre></div>
          {cur.stdout && <div><span className="pw-label">Printed (stdout)</span><pre className="cd-pre">{cur.stdout}</pre></div>}
        </div>
      ) : <p className="cd-console__hint"><Icon name="key" size={14} /> Hidden test: {cur.pass ? 'passed.' : cur.error ? `failed with an error: ${cur.error}` : 'wrong answer.'} Its input is not shown, like on a real coding test.</p>)}
    </div>
  );
}

// ---------- the solve page ----------
export default function CodingProblem() {
  const { id } = useParams();
  const { data, loading, error, reload } = useApi(`/coding/${id}`);
  const a = data?.attempt;
  if (loading && !data) return <Spinner />;
  if (error) return <div className="pw-container" style={{ padding: 48 }}><ErrorBox error={error} onRetry={reload} /></div>;
  return <Solve key={a._id} a={a} />;
}

function Solve({ a }) {
  const p = a.problem;
  const isSql = p.kind === 'sql';
  const [language, setLanguage] = useState(isSql ? 'sql' : (LANG[a.language] ? a.language : 'javascript'));
  const [code, setCode] = useState(() => (isSql ? { sql: a.code.sql || a.starters.sql } : { javascript: a.code.javascript || a.starters.javascript, python: a.code.python || a.starters.python }));
  const [run, setRun] = useState(null);
  const [running, setRunning] = useState(false);
  const [stats, setStats] = useState({ bestScore: a.bestScore, solved: a.solved, submissions: a.submissions });
  const toast = useToast();
  const samples = useMemo(() => p.tests.filter((t) => t.sample), [p]);

  // Saves a moment after typing stops.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    const t = setTimeout(() => api(`/coding/${a._id}/code`, { method: 'PUT', body: { language, code: code[language] } }).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [code, language]); // eslint-disable-line react-hooks/exhaustive-deps

  async function exec(submit) {
    const tests = submit ? p.tests : samples;
    setRunning(true);
    setRun({ status: language === 'python' ? 'Running your Python code…' : isSql ? 'Running your query…' : 'Running your code…' });
    const out = await runCode({
      language, code: code[language], fn: p.functionName, cases: isSql ? undefined : tests.map((t) => t.args), tables: p.tables, datasets: isSql ? tests.map((t) => t.data) : undefined,
      onStatus: (s) => setRun({ status: s === 'loading-python' ? 'Loading Python in your browser (first run only, about 10 MB)…' : 'Running your Python code…' })
    });
    if (!out.results) { setRun(out); setRunning(false); return; }
    const rows = tests.map((t, i) => {
      const r = out.results[i] || {};
      return { ...t, ...r, pass: !!r.ok && (isSql ? sameTable(r.value, t.expected, p.compare) : same(r.value, t.expected, p.compare)) };
    });
    setRun({ rows, submit });
    if (submit) {
      try {
        const r = await api(`/coding/${a._id}/submit`, { method: 'POST', body: { language, code: code[language], results: rows.map((x) => x.pass) } });
        setStats({ bestScore: r.attempt.bestScore, solved: r.attempt.solved, submissions: r.attempt.submissions });
        if (r.passed === r.total) toast('Solved! All tests passed.');
      } catch (e) { toast(e.message, 'error'); }
    }
    setRunning(false);
  }
  const resetCode = () => { if (window.confirm('Reset your code to the starting template?')) setCode({ ...code, [language]: a.starters[language] }); };
  const hidden = p.tests.length - samples.length;

  return (
    <div className="cd-page">
      <div className="cd-top">
        <Link to="/candidate/tests?tab=coding" className="cd-back"><Icon name="arrowLeft" size={18} />Coding practice</Link>
        <div className="cd-top__meta">
          {p.topic && <span className="pw-badge">{p.topic}</span>}<span className="pw-badge">{LEVEL_LABEL[a.level]}</span>
          {stats.solved ? <span className="cd-badge is-pass"><Icon name="check" size={14} />Solved</span> : stats.bestScore != null && <span className="cd-badge">Best {stats.bestScore}%</span>}
        </div>
      </div>
      <div className="cd-split">
        <section className="cd-problem" aria-labelledby="cd-h">
          <h1 id="cd-h" className="pw-h3">{p.title}</h1>
          <div className="cd-text"><Rich text={p.statement} /></div>
          {isSql ? <SqlProblem p={p} /> : <>
          <h2 className="cd-sub">Function</h2>
          <div className="cd-text">
            <p>Complete <code>{p.functionName}</code>. It has these parameters:</p>
            <ul>{p.params.map((x) => <li key={x.name}><code>{x.name}</code> <span className="muted">({x.type})</span>{x.description ? `: ${x.description}` : ''}</li>)}</ul>
            <p>Returns <span className="muted">({p.returnType})</span>{p.returnDescription ? `: ${p.returnDescription}` : ''}</p>
          </div>
          {p.constraints?.length > 0 && <><h2 className="cd-sub">Constraints</h2><ul className="cd-text cd-constraints">{p.constraints.map((c, i) => <li key={i}><code>{c}</code></li>)}</ul></>}
          {p.examples.map((ex, i) => (
            <div key={i} className="stack-2">
              <h2 className="cd-sub">Sample {i + 1}</h2>
              <div className="cd-io cd-io--2">
                <div><span className="pw-label">Input</span><pre className="cd-pre">{argsText(p, ex.args)}</pre></div>
                <div><span className="pw-label">Output</span><pre className="cd-pre">{show(ex.expected)}</pre></div>
              </div>
              {ex.explanation && <p className="cd-text cd-explain"><strong>Explanation:</strong> {ex.explanation}</p>}
            </div>
          ))}
          <p className="pw-support" style={{ fontSize: 13 }}>{samples.length} sample and {hidden} hidden tests{p.compare === 'unordered' ? ' · any order of the list is accepted' : p.compare === 'float' ? ' · decimals are checked to 6 places' : ''}.</p>
          </>}
        </section>

        <section className="cd-workspace" aria-label="Your code">
          <div className="cd-toolbar">
            {isSql ? <span className="cd-toolbar__fixed"><Icon name="layers" size={16} />SQL (SQLite)</span> : <>
            <label className="sr-only" htmlFor="cd-language">Language</label>
            <select id="cd-language" className="select cd-toolbar__lang" value={language} disabled={running} onChange={(e) => { setLanguage(e.target.value); setRun(null); }}>
              {Object.entries(LANG).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select></>}
            <button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" onClick={resetCode} disabled={running}><Icon name="close" size={14} />Reset code</button>
          </div>
          <CodeEditor value={code[language]} language={language} onChange={(v) => setCode((c) => ({ ...c, [language]: v }))} />
          <div className="cd-actions">
            <span className="pw-label" style={{ fontWeight: 500 }}>{stats.submissions ? `${stats.submissions} ${stats.submissions === 1 ? 'submission' : 'submissions'}` : 'Not submitted yet'}</span>
            <div className="row">
              <button type="button" className="pw-btn pw-btn--secondary" disabled={running} onClick={() => exec(false)}><Icon name="play" size={16} />Run code</button>
              <button type="button" className="pw-btn pw-btn--primary" disabled={running} onClick={() => exec(true)}><Icon name="send" size={16} />Submit code</button>
            </div>
          </div>
          <div className="cd-console" aria-live="polite"><Results run={run} problem={p} /></div>
        </section>
      </div>
    </div>
  );
}
