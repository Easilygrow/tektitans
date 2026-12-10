import { useMemo, useRef, useState } from 'react';
import { useApi, useDebounced } from '../../api/hooks';
import { api, download, qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, Status, useToast } from '../../components/ui';
import QuestionForm, { PlacementPicker, QUESTION_TYPES, QuestionMode, SkillTestSelect, TYPE_LABEL, questionToForm, usePlacementData, useQuestionMode } from './QuestionForm';

const baseOf = (mode) => (mode === 'admin' ? '/admin/questions' : '/bank/manage/questions');

const TABS = [['single', 'Add question'], ['bulk', 'Bulk upload'], ['ai', 'AI generate']];
const DISABLED_TABS = { ai: 'Coming soon' };

// Subject, topic and severity are chosen here and applied to every row of the CSV.
function BulkUpload({ onSaved }) {
  const toast = useToast();
  const mode = useQuestionMode();
  const base = baseOf(mode);
  const { subjects, topics } = usePlacementData();
  const [place, setPlace] = useState({ subjectId: '', topicId: '', difficulty: '' });
  const [type, setType] = useState('');
  const [inSkillTest, setInSkillTest] = useState(true);
  const [result, setResult] = useState(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const placedOnly = place.subjectId && place.topicId && place.difficulty;
  const placed = placedOnly && type;

  async function upload(file) {
    if (!file || !placed) return;
    const form = new FormData();
    form.append('file', file);
    Object.entries({ ...place, type, ...(mode === 'admin' ? { inSkillTest } : {}) }).forEach(([k, v]) => form.append(k, v));
    setBusy(true);
    try { const r = await api(`${base}/bulk`, { method: 'POST', form }); setResult(r); toast(`${r.inserted} questions added`); onSaved(); }
    catch (e) { setResult({ error: e.message }); toast(e.message, 'error'); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  }
  return (
    <div className="stack-4">
      <PlacementPicker idPrefix="bu" subjects={subjects} topics={topics} value={place} onChange={(v) => { setPlace(v); setResult(null); }} />
      <div className="field qf-type">
        <label htmlFor="bu-type">Question type<span className="req" aria-hidden="true">*</span></label>
        <select id="bu-type" className="select" disabled={!placedOnly} value={type} onChange={(e) => { setType(e.target.value); setResult(null); }}>
          <option value="">{placedOnly ? 'Select question type' : 'Select subject, topic and severity first'}</option>
          {QUESTION_TYPES.map(([v, l, d]) => <option key={v} value={v}>{l} — {d}</option>)}
        </select>
      </div>
      {mode === 'admin' && <div className="qf-settings"><SkillTestSelect id="bu-skt" value={inSkillTest} type={type} onChange={setInSkillTest} /></div>}
      <ol className="pw-support" style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
        <li>Select the subject, topic, severity and question type above. They apply to every question in the file.</li>
        <li>Download the template for that type and fill one question per row. <em>correct</em> is {type === 'multiple' ? <>every correct letter, such as <code>A,C</code></> : <>one letter, such as <code>B</code></>}.</li>
        <li>Save as CSV and upload it here.</li>
      </ol>
      <div><button type="button" className="pw-btn pw-btn--secondary" disabled={!placed} title={placed ? undefined : 'Select subject, topic, severity and question type first'}
        onClick={() => download(`${base}/template.csv?type=${type}`, `question-template-${type}.csv`).catch((e) => toast(e.message, 'error'))}><Icon name="download" size={18} />Download template</button></div>
      <label className={`dropzone ${over ? 'is-over' : ''} ${placed ? '' : 'is-disabled'}`} aria-disabled={!placed}
        onDragOver={(e) => { e.preventDefault(); if (placed) setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files[0]); }}>
        <Icon name="upload" size={28} />
        <strong>{busy ? 'Uploading…' : placed ? 'Drop a CSV file here' : 'Select subject, topic, severity and question type first'}</strong>
        <span className="pw-support">or click to choose · max 1000 rows, 2 MB</span>
        <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" disabled={!placed || busy} onChange={(e) => upload(e.target.files[0])} />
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

const ModalTitle = ({ icon, children }) => <span className="qf-modal-title"><span className="qf-modal-title__icon"><Icon name={icon} size={18} /></span>{children}</span>;

// mode 'admin': all questions. mode 'employer': TekTitans questions (read-only) plus the company's own.
export default function QuestionBank({ mode = 'admin' }) {
  return <QuestionMode.Provider value={mode}><Bank mode={mode} /></QuestionMode.Provider>;
}

function Bank({ mode }) {
  const isAdmin = mode === 'admin';
  const base = baseOf(mode);
  const [filters, setFilters] = useState({ skill: '', type: '', difficulty: '', status: '', page: 1, limit: 10 });
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const query = useMemo(() => qs({ ...filters, q }), [filters, q]);
  const { data, loading, error, reload } = useApi(`${base}${query}`);
  const toast = useToast();
  const [tab, setTab] = useState('single');
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState(null);
  const [remove, setRemove] = useState(null);
  const [busy, setBusy] = useState(false);
  const setFilter = (k, v) => setFilters({ ...filters, [k]: v, page: 1 });
  const skills = data?.skills || [];

  async function doRemove() {
    setBusy(true);
    try { const r = await api(`${base}/${remove._id}`, { method: 'DELETE' }); toast(r.deactivated ? 'Used in past tests, so it was deactivated' : 'Question deleted'); setRemove(null); reload(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }

  return (
    <>
      <div className="page-head">
        <div><h1 className="pw-h2">Question bank</h1><p className="pw-support">{isAdmin ? 'Skill tests use up to 10 random active single-answer questions per subject that are set to show in skill tests (minimum 5 to publish a test).' : 'Questions for your job tests. Questions you add are private to your company and can be used in your job tests straight away. TekTitans questions are read-only.'}{data ? <> <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{data.total}</strong> in total.</> : ''}</p></div>
      </div>

      {adding && (
        <Modal title={<ModalTitle icon="plus">Add Question</ModalTitle>} width={1040} onClose={() => setAdding(false)}>
          <div className="tabs" role="tablist" aria-label="Ways to add questions">
            {TABS.map(([k, l]) => (DISABLED_TABS[k]
              ? <span key={k} className="tip" data-tip={DISABLED_TABS[k]} tabIndex={0} aria-label={`${l}: ${DISABLED_TABS[k]}`}><button id={`tab-${k}`} role="tab" className="tab" aria-selected="false" aria-disabled="true" disabled tabIndex={-1}>{l}</button></span>
              : <button key={k} id={`tab-${k}`} role="tab" className="tab" aria-selected={tab === k} aria-controls={`panel-${k}`} onClick={() => setTab(k)}>{l}</button>))}
          </div>
          {/* Both panels stay mounted so switching tabs keeps half-filled forms. */}
          <div id="panel-single" role="tabpanel" aria-labelledby="tab-single" hidden={tab !== 'single'}>
            <QuestionForm idPrefix="add" onCancel={() => setAdding(false)}
              onSubmit={async (body, reset) => { await api(base, { method: 'POST', body }); toast('Question added'); reset(); reload(); }} />
          </div>
          <div id="panel-bulk" role="tabpanel" aria-labelledby="tab-bulk" hidden={tab !== 'bulk'}><BulkUpload onSaved={reload} /></div>
        </Modal>
      )}

      <section className="pw-card dt">
        <div className="dt__toolbar">
          <div className="dt__search" role="search">
            <div className="dt__input">
              <Icon name="search" size={18} />
              <label className="sr-only" htmlFor="qb-q">Search questions</label>
              <input id="qb-q" className="input" placeholder="Search question text" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <label className="sr-only" htmlFor="qb-s">Subject</label>
            <select id="qb-s" className="select" style={{ width: 'auto' }} value={filters.skill} onChange={(e) => setFilter('skill', e.target.value)}><option value="">All subjects</option>{skills.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            <label className="sr-only" htmlFor="qb-t">Type</label>
            <select id="qb-t" className="select" style={{ width: 'auto' }} value={filters.type} onChange={(e) => setFilter('type', e.target.value)}><option value="">All types</option>{QUESTION_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <label className="sr-only" htmlFor="qb-d">Severity</label>
            <select id="qb-d" className="select" style={{ width: 'auto' }} value={filters.difficulty} onChange={(e) => setFilter('difficulty', e.target.value)}><option value="">All levels</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select>
            <label className="sr-only" htmlFor="qb-st">Status</label>
            <select id="qb-st" className="select" style={{ width: 'auto' }} value={filters.status} onChange={(e) => setFilter('status', e.target.value)}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
          </div>
          <button className="pw-btn pw-btn--primary" onClick={() => { setTab('single'); setAdding(true); }}><Icon name="plus" size={18} />Add new</button>
        </div>
        {error && <div style={{ padding: '0 var(--space-6) var(--space-6)' }}><ErrorBox error={error} onRetry={reload} /></div>}
        {loading && !data ? <Spinner /> : !data?.items.length ? <Empty title="No questions found" text="Try a different search or filter." /> : (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 1020 }}>
            <thead><tr><th>Question</th><th>Type</th><th>Topic</th><th>Level</th><th>Marks</th><th>Usage</th><th>Status</th><th className="dt__actions">Actions</th></tr></thead>
            <tbody>{data.items.map((qn) => (
              <tr key={qn._id}>
                <td style={{ maxWidth: 420 }}><div className="cell-title"><strong style={{ fontWeight: 500 }}>{qn.text}</strong><span>{qn.skill}{isAdmin && !qn.company && qn.inSkillTest === false ? ' · Not in skill tests' : ''}</span></div></td>
                <td><span className="pill">{TYPE_LABEL[qn.type] || 'Single'}</span></td>
                <td className="muted">{qn.topic || '—'}</td>
                <td style={{ textTransform: 'capitalize' }}>{qn.difficulty}</td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{qn.marks || 1}</td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{qn.usage}</td>
                <td><Status value={qn.status} /></td>
                <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                  {isAdmin || qn.mine ? <>
                    <button className="icon-btn" title="Edit" aria-label="Edit question" onClick={() => setEdit(qn)}><Icon name="edit" size={18} /></button>
                    <button className="icon-btn" title="Delete" aria-label="Delete question" style={{ color: 'var(--danger)' }} onClick={() => setRemove(qn)}><Icon name="trash" size={18} /></button>
                  </> : <span className="muted" title="TekTitans questions are read-only">—</span>}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        {data && <Pager page={data.page} total={data.total} limit={filters.limit} onPage={(n) => setFilters({ ...filters, page: n })} onLimit={(n) => setFilters({ ...filters, limit: n, page: 1 })} />}
      </section>

      {edit && (
        <Modal title={<ModalTitle icon="edit">Edit Question</ModalTitle>} width={1040} onClose={() => setEdit(null)}>
          <QuestionForm idPrefix="edit" initial={questionToForm(edit)} companyOwned={!!edit.company} submitLabel="Save changes" onCancel={() => setEdit(null)}
            onSubmit={async (body) => { await api(`${base}/${edit._id}`, { method: 'PUT', body }); toast('Question updated'); setEdit(null); reload(); }} />
        </Modal>
      )}
      {remove && (
        <Modal title="Delete question?" onClose={() => setRemove(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setRemove(null)}>No</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={doRemove}>Yes</button></>}>
          <p style={{ overflowWrap: 'anywhere' }}>Delete <strong>{remove.text}</strong> from {remove.skill}? A question already used in tests is deactivated instead.</p>
        </Modal>
      )}
    </>
  );
}
