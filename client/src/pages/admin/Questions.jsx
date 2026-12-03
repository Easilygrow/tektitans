import { useMemo, useRef, useState } from 'react';
import { useApi, useDebounced } from '../../api/hooks';
import { api, download, qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, Status, useToast } from '../../components/ui';

const BLANK = { skill: '', topic: '', difficulty: 'easy', text: '', options: ['', '', '', ''], correctIndex: 0, explanation: '', status: 'active' };
const blank = () => ({ ...BLANK, options: [...BLANK.options] });
const TABS = [['upload', 'Self Upload'], ['bulk', 'Bulk Upload'], ['ai', 'AI']];
const LETTER = (i) => String.fromCharCode(65 + i);

// Turns form state into the API body: drops empty options and remaps the correct index.
function toBody(q) {
  if (!q.options[q.correctIndex]?.trim()) throw new Error('The option marked correct is empty');
  const correctIndex = q.options.slice(0, q.correctIndex).filter((o) => o.trim()).length;
  const body = { ...q, correctIndex, options: q.options.map((o) => o.trim()).filter(Boolean) };
  ['_id', 'usage', 'createdAt', 'updatedAt', '__v', 'createdBy', 'type'].forEach((k) => delete body[k]);
  return body;
}

function QuestionFields({ q, setQ, skills, topics, idPrefix }) {
  const id = (s) => `${idPrefix}-${s}`;
  return (
    <>
      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <div className="field"><label htmlFor={id('s')}>Skill</label><input id={id('s')} className="input" list={id('skills')} value={q.skill} onChange={(e) => setQ({ ...q, skill: e.target.value })} /><datalist id={id('skills')}>{skills.map((s) => <option key={s} value={s} />)}</datalist></div>
        <div className="field"><label htmlFor={id('t')}>Topic</label><input id={id('t')} className="input" list={id('topics')} value={q.topic || ''} onChange={(e) => setQ({ ...q, topic: e.target.value })} /><datalist id={id('topics')}>{topics.map((s) => <option key={s} value={s} />)}</datalist></div>
        <div className="field"><label htmlFor={id('d')}>Difficulty</label><select id={id('d')} className="select" value={q.difficulty} onChange={(e) => setQ({ ...q, difficulty: e.target.value })}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></div>
        <div className="field"><label htmlFor={id('st')}>Status</label><select id={id('st')} className="select" value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value })}><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
      </div>
      <div className="field"><label htmlFor={id('q')}>Question</label><textarea id={id('q')} className="textarea" style={{ minHeight: 88 }} value={q.text} onChange={(e) => setQ({ ...q, text: e.target.value })} /></div>
      <fieldset className="stack-2" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field-label" style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>Options (select the correct one)</legend>
        {q.options.map((o, i) => (
          <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
            <input type="radio" name={id('correct')} aria-label={`Option ${LETTER(i)} is correct`} checked={q.correctIndex === i} onChange={() => setQ({ ...q, correctIndex: i })} style={{ width: 18, height: 18, accentColor: 'var(--accent)' }} />
            <input className="input" aria-label={`Option ${LETTER(i)}`} placeholder={`Option ${LETTER(i)}`} value={o} onChange={(e) => setQ({ ...q, options: q.options.map((x, k) => (k === i ? e.target.value : x)) })} />
          </div>
        ))}
        {q.options.length < 6 && <div><button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" onClick={() => setQ({ ...q, options: [...q.options, ''] })}><Icon name="plus" size={16} />Add option</button></div>}
      </fieldset>
      <div className="field"><label htmlFor={id('x')}>Explanation (shown after the test)</label><textarea id={id('x')} className="textarea" style={{ minHeight: 72 }} value={q.explanation || ''} onChange={(e) => setQ({ ...q, explanation: e.target.value })} /></div>
    </>
  );
}

function AiGenerate({ skills, topics, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ skill: '', topic: '', difficulty: 'mixed', count: 5 });
  const [drafts, setDrafts] = useState(null);
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);

  async function generate(e) {
    e.preventDefault(); setError(null); setBusy('generate');
    try {
      const r = await api('/admin/questions/generate', { method: 'POST', body: form });
      setDrafts(r.questions); setPicked(r.questions.map(() => true));
    } catch (err) { setError(err); } finally { setBusy(''); }
  }
  async function save() {
    const questions = drafts.filter((_, i) => picked[i]).map((q) => ({ ...q, status: 'active' }));
    setBusy('save');
    try {
      const r = await api('/admin/questions/batch', { method: 'POST', body: { questions } });
      toast(`${r.inserted} questions added${r.failed ? `, ${r.failed} skipped` : ''}`);
      setDrafts(null); setPicked([]); onSaved();
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(''); }
  }
  const count = picked.filter(Boolean).length;

  return (
    <div className="stack-4">
      <form className="stack-4" onSubmit={generate}>
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
          <div className="field"><label htmlFor="ai-s">Skill</label><input id="ai-s" className="input" list="ai-skills" required placeholder="e.g. Java" value={form.skill} onChange={(e) => setForm({ ...form, skill: e.target.value })} /><datalist id="ai-skills">{skills.map((s) => <option key={s} value={s} />)}</datalist></div>
          <div className="field"><label htmlFor="ai-t">Topic (optional)</label><input id="ai-t" className="input" list="ai-topics" placeholder="e.g. Collections" value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} /><datalist id="ai-topics">{topics.map((s) => <option key={s} value={s} />)}</datalist></div>
          <div className="field"><label htmlFor="ai-d">Difficulty</label><select id="ai-d" className="select" value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value })}><option value="mixed">Mixed</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></div>
          <div className="field"><label htmlFor="ai-n">How many</label><input id="ai-n" className="input" type="number" min={1} max={20} value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} /></div>
        </div>
        <div className="row"><button className="pw-btn pw-btn--primary" disabled={!!busy}>{busy === 'generate' ? 'Generating… this can take a minute' : drafts ? 'Generate again' : 'Generate questions'}</button><span className="pw-support">You review the questions before anything is saved.</span></div>
      </form>
      <ErrorBox error={error} />
      {drafts && (
        <div className="stack-4">
          <div className="row-between"><strong>{drafts.length} drafts · {count} selected</strong><button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" onClick={() => setPicked(drafts.map(() => count < drafts.length))}>{count < drafts.length ? 'Select all' : 'Select none'}</button></div>
          <ol className="stack-4" style={{ margin: 0, paddingLeft: 0, listStyle: 'none' }}>
            {drafts.map((q, i) => (
              <li key={i} className="pw-card stack-2" style={{ opacity: picked[i] ? 1 : 0.55 }}>
                <label className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!picked[i]} onChange={(e) => setPicked(picked.map((p, k) => (k === i ? e.target.checked : p)))} style={{ width: 18, height: 18, marginTop: 3, accentColor: 'var(--accent)' }} />
                  <span className="stack-2" style={{ flex: 1 }}>
                    <strong style={{ fontWeight: 600 }}>{q.text}</strong>
                    <span className="pw-support" style={{ fontSize: 14, textTransform: 'capitalize' }}>{[q.topic, q.difficulty].filter(Boolean).join(' · ')}</span>
                  </span>
                </label>
                <ul style={{ margin: 0, paddingLeft: 30, listStyle: 'none' }} className="stack-2">
                  {q.options.map((o, k) => <li key={k} style={k === q.correctIndex ? { fontWeight: 600, color: 'var(--accent)' } : undefined}>{LETTER(k)}. {o}{k === q.correctIndex ? ' ✓' : ''}</li>)}
                </ul>
                {q.explanation && <p className="pw-support" style={{ margin: 0, paddingLeft: 30, fontSize: 14 }}>{q.explanation}</p>}
              </li>
            ))}
          </ol>
          <div className="row"><button type="button" className="pw-btn pw-btn--primary" disabled={!count || !!busy} onClick={save}>{busy === 'save' ? 'Saving…' : `Save ${count} to question bank`}</button><button type="button" className="pw-btn pw-btn--ghost" onClick={() => setDrafts(null)}>Discard</button></div>
        </div>
      )}
    </div>
  );
}

function SingleUpload({ skills, topics, onSaved }) {
  const toast = useToast();
  const [q, setQ] = useState(blank);
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try { await api('/admin/questions', { method: 'POST', body: toBody(q) }); toast('Question added'); setQ({ ...blank(), skill: q.skill, topic: q.topic, difficulty: q.difficulty }); onSaved(); }
    catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }
  return (
    <form className="stack-4" onSubmit={save}>
      <QuestionFields q={q} setQ={setQ} skills={skills} topics={topics} idPrefix="up" />
      <div className="row"><button className="pw-btn pw-btn--primary" disabled={busy}>{busy ? 'Saving…' : 'Save question'}</button><button type="button" className="pw-btn pw-btn--ghost" onClick={() => setQ(blank())}>Clear</button></div>
    </form>
  );
}

function BulkUpload({ onSaved }) {
  const toast = useToast();
  const [result, setResult] = useState(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  async function upload(file) {
    if (!file) return;
    const form = new FormData(); form.append('file', file);
    setBusy(true);
    try { const r = await api('/admin/questions/bulk', { method: 'POST', form }); setResult(r); toast(`${r.inserted} questions added`); onSaved(); }
    catch (e) { setResult({ error: e.message }); toast(e.message, 'error'); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  }
  return (
    <div className="stack-4" style={{ maxWidth: 560 }}>
      <ol className="pw-support" style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <li>Download the CSV template.</li>
        <li>Fill one question per row in Excel or Google Sheets. <em>correct</em> is A, B, C or D.</li>
        <li>Save as CSV and upload it here.</li>
      </ol>
      <div><button className="pw-btn pw-btn--secondary" onClick={() => download('/admin/questions/template.csv', 'question-template.csv').catch((e) => toast(e.message, 'error'))}><Icon name="download" size={18} />Download template</button></div>
      <label className={`dropzone ${over ? 'is-over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files[0]); }}>
        <Icon name="upload" size={28} />
        <strong>{busy ? 'Uploading…' : 'Drop a CSV file here'}</strong>
        <span className="pw-support">or click to choose · max 1000 rows, 2 MB</span>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => upload(e.target.files[0])} />
      </label>
      {result && (result.error ? <div className="callout callout--danger">{result.error}</div> : (
        <div className="stack-2">
          <div className="callout"><Icon name="check" />{result.inserted} added{result.failed ? `, ${result.failed} skipped` : ''}.</div>
          {result.errors?.length > 0 && <ul className="pw-support" style={{ margin: 0, paddingLeft: 20, fontSize: 14 }}>{result.errors.map((e) => <li key={e.row}>Row {e.row}: {e.error}</li>)}</ul>}
        </div>
      ))}
    </div>
  );
}

export default function QuestionBank() {
  const [filters, setFilters] = useState({ skill: '', difficulty: '', status: '', page: 1, limit: 10 });
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const query = useMemo(() => qs({ ...filters, q }), [filters, q]);
  const { data, loading, error, reload } = useApi(`/admin/questions${query}`);
  const toast = useToast();
  const [tab, setTab] = useState('upload');
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState(null);
  const [busy, setBusy] = useState(false);
  const setFilter = (k, v) => setFilters({ ...filters, [k]: v, page: 1 });
  const skills = data?.skills || [];
  const topics = data?.topics || [];

  async function saveEdit() {
    setBusy(true);
    try { await api(`/admin/questions/${edit._id}`, { method: 'PUT', body: toBody(edit) }); toast('Question updated'); setEdit(null); reload(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }
  async function remove(qn) {
    if (!window.confirm('Delete this question? Questions already used in tests are deactivated instead.')) return;
    try { const r = await api(`/admin/questions/${qn._id}`, { method: 'DELETE' }); toast(r.deactivated ? 'Used in past tests, so it was deactivated' : 'Question deleted'); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }

  return (
    <>
      <div className="page-head"><div><h1 className="pw-h2">Question bank</h1><p className="pw-support">{data ? `${data.total} questions` : ''} · Tests use 10 random active questions per skill (minimum 5 to publish a test).</p></div><button className="pw-btn pw-btn--primary" onClick={() => setAdding(true)}><Icon name="plus" size={18} />Add question</button></div>

      {adding && (
        <Modal title="Add questions" wide onClose={() => setAdding(false)}>
          <div className="tabs" role="tablist" aria-label="Ways to add questions">
            {TABS.map(([k, l]) => <button key={k} id={`tab-${k}`} role="tab" className="tab" aria-selected={tab === k} aria-controls={`panel-${k}`} onClick={() => setTab(k)}>{l}</button>)}
          </div>
          {/* All panels stay mounted so switching tabs keeps AI drafts and half-filled forms. */}
          <div id="panel-upload" role="tabpanel" aria-labelledby="tab-upload" hidden={tab !== 'upload'}><SingleUpload skills={skills} topics={topics} onSaved={reload} /></div>
          <div id="panel-bulk" role="tabpanel" aria-labelledby="tab-bulk" hidden={tab !== 'bulk'}><BulkUpload onSaved={reload} /></div>
          <div id="panel-ai" role="tabpanel" aria-labelledby="tab-ai" hidden={tab !== 'ai'}><AiGenerate skills={skills} topics={topics} onSaved={reload} /></div>
        </Modal>
      )}

      <section className="pw-card stack-4">
        <div className="row">
          <label className="sr-only" htmlFor="qb-q">Search questions</label>
          <input id="qb-q" className="input" style={{ flex: '1 1 220px', height: 40 }} placeholder="Search question text" value={search} onChange={(e) => setSearch(e.target.value)} />
          <label className="sr-only" htmlFor="qb-s">Skill</label>
          <select id="qb-s" className="select" style={{ width: 'auto', height: 40 }} value={filters.skill} onChange={(e) => setFilter('skill', e.target.value)}><option value="">All skills</option>{skills.map((s) => <option key={s} value={s}>{s}</option>)}</select>
          <label className="sr-only" htmlFor="qb-d">Difficulty</label>
          <select id="qb-d" className="select" style={{ width: 'auto', height: 40 }} value={filters.difficulty} onChange={(e) => setFilter('difficulty', e.target.value)}><option value="">All levels</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select>
          <label className="sr-only" htmlFor="qb-st">Status</label>
          <select id="qb-st" className="select" style={{ width: 'auto', height: 40 }} value={filters.status} onChange={(e) => setFilter('status', e.target.value)}><option value="">Any status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
        </div>
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? <Spinner /> : !data?.items.length ? <Empty title="No questions match" /> : (
          <div className="table-wrap"><table className="table" style={{ minWidth: 760 }}>
            <thead><tr><th>Question</th><th>Type</th><th>Topic</th><th>Level</th><th>Usage</th><th>Status</th><th /></tr></thead>
            <tbody>{data.items.map((qn) => (
              <tr key={qn._id}>
                <td style={{ maxWidth: 360 }}><div className="cell-title"><strong style={{ fontWeight: 500 }}>{qn.text}</strong><span>{qn.skill}</span></div></td>
                <td className="muted">MCQ</td>
                <td className="muted">{qn.topic || '—'}</td>
                <td style={{ textTransform: 'capitalize' }}>{qn.difficulty}</td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{qn.usage}</td>
                <td><Status value={qn.status} /></td>
                <td><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-1)' }}>
                  <button className="icon-btn" aria-label="Edit question" onClick={() => setEdit({ ...qn, options: [...qn.options, '', '', '', ''].slice(0, Math.max(4, qn.options.length)) })}><Icon name="edit" size={18} /></button>
                  <button className="icon-btn" aria-label="Delete question" onClick={() => remove(qn)}><Icon name="trash" size={18} /></button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {data && <Pager page={data.page} total={data.total} limit={filters.limit} onPage={(n) => setFilters({ ...filters, page: n })} onLimit={(n) => setFilters({ ...filters, limit: n, page: 1 })} />}
      </section>

      {edit && (
        <Modal title="Edit question" onClose={() => setEdit(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setEdit(null)}>Cancel</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={saveEdit}>{busy ? 'Saving…' : 'Save question'}</button></>}>
          <QuestionFields q={edit} setQ={setEdit} skills={skills} topics={topics} idPrefix="qe" />
        </Modal>
      )}
    </>
  );
}
