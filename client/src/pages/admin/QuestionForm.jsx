import { createContext, useContext, useState } from 'react';
import { useApi } from '../../api/hooks';
import { Icon } from '../../components/ui';
import { SEVERITIES } from './Topics';

// Where the question bank talks to: the super admin's API, or a company's ('employer').
export const QuestionMode = createContext('admin');
export const useQuestionMode = () => useContext(QuestionMode);

export const QUESTION_TYPES = [['single', 'Single Answer', 'Select one correct option'], ['multiple', 'Multiple Answer', 'Select one or more options']];
export const TYPE_LABEL = { single: 'Single', mcq: 'Single', multiple: 'Multiple' };
const LETTER = (i) => String.fromCharCode(65 + i);
const PLACEHOLDERS = ['First option', 'Second option', 'Third option', 'Fourth option', 'Fifth option', 'Sixth option'];

// Subject → topic → severity. Choosing a topic fills in its severity, which can still be changed.
export function PlacementPicker({ value, onChange, idPrefix, subjects, topics }) {
  const id = (s) => `${idPrefix}-${s}`;
  const topicList = topics.filter((t) => (t.subject?._id || t.subject) === value.subjectId);
  return (
    <div className="qf-place">
      <div className="field"><label htmlFor={id('sub')}>Subject<span className="req" aria-hidden="true">*</span></label>
        <select id={id('sub')} className="select" value={value.subjectId} onChange={(e) => onChange({ subjectId: e.target.value, topicId: '', difficulty: '' })}>
          <option value="">Select subject</option>{subjects.map((s) => <option key={s._id} value={s._id}>{s.name}{s.status === 'pending' ? ' (pending approval)' : ''}</option>)}
        </select>
      </div>
      <div className="field"><label htmlFor={id('top')}>Topic<span className="req" aria-hidden="true">*</span></label>
        <select id={id('top')} className="select" disabled={!value.subjectId} value={value.topicId} onChange={(e) => {
          const t = topicList.find((x) => x._id === e.target.value);
          onChange({ ...value, topicId: e.target.value, difficulty: t ? t.severity : '' });
        }}>
          <option value="">{value.subjectId && !topicList.length ? 'No topics in this subject' : 'Select topic'}</option>
          {topicList.map((t) => <option key={t._id} value={t._id}>{t.name}{t.status === 'pending' ? ' (pending approval)' : ''}</option>)}
        </select>
      </div>
      <div className="field"><label htmlFor={id('sev')}>Severity<span className="req" aria-hidden="true">*</span></label>
        <select id={id('sev')} className="select" disabled={!value.topicId} value={value.difficulty} onChange={(e) => onChange({ ...value, difficulty: e.target.value })}>
          <option value="">Select severity</option>{SEVERITIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
    </div>
  );
}

// Loads subjects and topics for the pickers.
export function usePlacementData() {
  const mode = useQuestionMode();
  const subjects = useApi(mode === 'admin' ? '/admin/subjects' : '/bank/manage/subjects');
  const topics = useApi(mode === 'admin' ? '/admin/topics' : '/bank/manage/topics');
  // Questions go under approved subjects and topics; a company may also use its own pending requests.
  const live = (x) => !x.status || x.status === 'approved' || (mode !== 'admin' && x.mine && x.status === 'pending');
  return { subjects: (subjects.data?.items || []).filter(live), topics: (topics.data?.items || []).filter((t) => live(t) && live(t.subject || {})), loading: subjects.loading || topics.loading };
}

// Super admin only: whether candidate skill tests may use the question.
export function SkillTestSelect({ id, value, onChange, type }) {
  const multiple = type === 'multiple';
  return (
    <div className="field">
      <label htmlFor={id}>Show in skill tests</label>
      <select id={id} className="select" disabled={multiple} value={value && !multiple ? 'yes' : 'no'} onChange={(e) => onChange(e.target.value === 'yes')}><option value="yes">Yes</option><option value="no">No</option></select>
      {multiple && <span className="hint">Skill tests use single-answer questions only.</span>}
    </div>
  );
}

export function emptyQuestion() {
  return { subjectId: '', topicId: '', difficulty: '', type: '', text: '', marks: 1, options: ['', '', '', ''], correctIndex: 0, correctIndexes: [], shuffle: true, status: 'active', inSkillTest: true };
}

// An existing question in form shape.
export function questionToForm(q) {
  const opts = q.options?.length ? [...q.options] : ['', '', '', ''];
  return {
    ...emptyQuestion(),
    subjectId: q.subject || '', topicId: q.topicRef || '', difficulty: q.difficulty || '',
    type: q.type === 'mcq' ? 'single' : q.type || 'single',
    text: q.text || '', marks: q.marks || 1, options: opts,
    correctIndex: q.correctIndex ?? 0, correctIndexes: q.correctIndexes || [],
    shuffle: q.shuffle !== false, status: q.status || 'active', inSkillTest: q.inSkillTest !== false
  };
}

export default function QuestionForm({ initial, onSubmit, onCancel, submitLabel = 'Add Question', idPrefix = 'qf', companyOwned = false }) {
  const isAdmin = useQuestionMode() === 'admin';
  const { subjects, topics } = usePlacementData();
  const [q, setQ] = useState(initial || emptyQuestion);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const id = (s) => `${idPrefix}-${s}`;
  const placed = q.subjectId && q.topicId && q.difficulty;
  const ready = placed && q.type;
  const isChoice = q.type === 'single' || q.type === 'multiple';
  const set = (patch) => { setQ((cur) => ({ ...cur, ...patch })); setError(''); };

  const setOption = (i, v) => set({ options: q.options.map((o, k) => (k === i ? v : o)) });
  const removeOption = (i) => set({
    options: q.options.filter((_, k) => k !== i),
    correctIndex: q.correctIndex === i ? 0 : q.correctIndex > i ? q.correctIndex - 1 : q.correctIndex,
    correctIndexes: q.correctIndexes.filter((k) => k !== i).map((k) => (k > i ? k - 1 : k))
  });
  const isCorrect = (i) => (q.type === 'multiple' ? q.correctIndexes.includes(i) : q.correctIndex === i);
  const toggleCorrect = (i) => (q.type === 'multiple'
    ? set({ correctIndexes: q.correctIndexes.includes(i) ? q.correctIndexes.filter((k) => k !== i) : [...q.correctIndexes, i].sort() })
    : set({ correctIndex: i }));

  async function submit(e) {
    e.preventDefault();
    if (!placed) return setError('Select subject, topic and severity first');
    if (!q.type) return setError('Choose a question type');
    setBusy(true);
    try {
      const body = { ...q, marks: Number(q.marks) };
      if (isChoice) body.options = q.options.map((o) => o.trim());
      await onSubmit(body, () => setQ({ ...emptyQuestion(), subjectId: q.subjectId, topicId: q.topicId, difficulty: q.difficulty, type: q.type, inSkillTest: q.inSkillTest }));
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  const marksLabel = `${Number(q.marks) || 1} ${Number(q.marks) === 1 ? 'mark' : 'marks'}`;

  return (
    <form className="qf" onSubmit={submit} noValidate>
      <PlacementPicker idPrefix={id('p')} subjects={subjects} topics={topics} value={q} onChange={(v) => set(v)} />

      <div className="field qf-type">
        <label htmlFor={id('type')}>Question type<span className="req" aria-hidden="true">*</span></label>
        <select id={id('type')} className="select" disabled={!placed} value={q.type} onChange={(e) => set({ type: e.target.value })}>
          <option value="">{placed ? 'Select question type' : 'Select subject, topic and severity first'}</option>
          {QUESTION_TYPES.map(([v, l, d]) => <option key={v} value={v}>{l} — {d}</option>)}
        </select>
      </div>

      {ready && (
        <div className="qf-body">
          <div className="qf-main">
            <div className="qf-title-row">
              <div className="field" style={{ flex: 1 }}><label htmlFor={id('text')}>Question Title<span className="req" aria-hidden="true">*</span></label>
                <textarea id={id('text')} className="textarea" style={{ minHeight: 76 }} value={q.text} onChange={(e) => set({ text: e.target.value })} placeholder="Enter your question here..." />
              </div>
              <div className="field qf-marks"><label htmlFor={id('marks')}>Marks<span className="req" aria-hidden="true">*</span></label>
                <input id={id('marks')} className="input" type="number" min={1} max={100} value={q.marks} onChange={(e) => set({ marks: e.target.value })} />
              </div>
            </div>

            {isChoice && (
              <fieldset className="qf-options">
                <legend>Options <span className="hint">— {q.type === 'multiple' ? 'tick every correct option' : 'select the correct option'}</span></legend>
                {q.options.map((o, i) => (
                  <div key={i} className="qf-option">
                    <input type={q.type === 'multiple' ? 'checkbox' : 'radio'} name={id('correct')} checked={isCorrect(i)} onChange={() => toggleCorrect(i)} aria-label={`Option ${LETTER(i)} is correct`} />
                    <div className="qf-option__input"><span aria-hidden="true">{LETTER(i)}.</span><input className="input" aria-label={`Option ${LETTER(i)}`} value={o} maxLength={500} placeholder={PLACEHOLDERS[i]} onChange={(e) => setOption(i, e.target.value)} /></div>
                    <button type="button" className="icon-btn" title="Remove option" aria-label={`Remove option ${LETTER(i)}`} disabled={q.options.length <= 2} onClick={() => removeOption(i)}><Icon name="trash" size={18} /></button>
                  </div>
                ))}
                {q.options.length < 6 && <div><button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => set({ options: [...q.options, ''] })}><Icon name="plus" size={16} />Add Option</button></div>}
                <label className="qf-check">
                  <input type="checkbox" checked={q.shuffle} onChange={(e) => set({ shuffle: e.target.checked })} />Shuffle Options
                  <span className="tip" data-tip="Show the options in a different order to each candidate" tabIndex={0} aria-label="Show the options in a different order to each candidate"><Icon name="info" size={16} /></span>
                </label>
              </fieldset>
            )}

            <div className="qf-settings">
              <div className="field"><label htmlFor={id('st')}>Status</label><select id={id('st')} className="select" value={q.status} onChange={(e) => set({ status: e.target.value })}><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
              {/* A company's own questions are never in skill tests. */}
              {isAdmin && !companyOwned && <SkillTestSelect id={id('skt')} value={q.inSkillTest} type={q.type} onChange={(inSkillTest) => set({ inSkillTest })} />}
            </div>
          </div>

          <aside className="qf-preview" aria-label="Question preview">
            <strong className="qf-preview__title">Question Preview</strong>
            <div className="qf-preview__card">
              <div className="qf-preview__head"><strong>{q.text.trim() || 'Enter your question here...'}</strong><span className="qf-badge">{marksLabel}</span></div>
              {isChoice && (
                <ul className="qf-preview__opts">
                  {q.options.map((o, i) => (
                    <li key={i}><span className={`qf-dot ${q.type === 'multiple' ? 'is-square' : ''}`} aria-hidden="true" />{LETTER(i)}. {o.trim() || PLACEHOLDERS[i]}</li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      )}

      {error && <div className="callout callout--danger" role="alert">{error}</div>}
      <div className="qf-foot">
        <button type="button" className="pw-btn pw-btn--secondary" onClick={onCancel}>Cancel</button>
        <button className="pw-btn pw-btn--primary" disabled={busy || !ready}>{busy ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  );
}
