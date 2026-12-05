import { useEffect, useMemo, useState } from 'react';
import { api, qs } from '../api/client';
import { useApi } from '../api/hooks';
import { PlacementPicker } from '../pages/admin/QuestionForm';
import { SeverityTag } from '../pages/admin/Topics';
import { Empty, ErrorBox, Icon, Modal, Spinner } from './ui';

// A job's own test: one or more blocks, each a subject → topic → severity with questions picked from the bank.
export const emptyBlock = () => ({ subjectId: '', topicId: '', difficulty: '', questions: [] });
export const blockReady = (b) => !!(b.subjectId && b.topicId && b.difficulty);
export const MAX_TEST_QUESTIONS = 60;

// Saved job blocks ({subject, topic, difficulty, questions}) in form shape.
export const blocksToForm = (blocks) => (blocks || []).map((b) => ({
  subjectId: String(b.subject || ''), topicId: String(b.topic || ''), difficulty: b.difficulty || '', questions: (b.questions || []).map(String)
}));
export const blocksToBody = (blocks) => blocks.map((b) => ({ subject: b.subjectId, topic: b.topicId, difficulty: b.difficulty, questions: b.questions }));

export default function JobTestBuilder({ blocks, onChange, cutoff, onCutoff, minutes, onMinutes, autoReject, onAutoReject }) {
  const subjects = useApi('/bank/subjects');
  const topics = useApi('/bank/topics');
  const subjectList = subjects.data?.items || [];
  const topicList = topics.data?.items || [];
  const [picking, setPicking] = useState(null); // index of the block whose question list is open
  const [preview, setPreview] = useState(false);
  // Question text for the picked ids, so each block can list what it holds.
  const [known, setKnown] = useState({});

  // When editing a job, load the text of the questions it already has.
  const savedIds = blocks.flatMap((b) => b.questions).filter((id) => !known[id]);
  const savedKey = savedIds.join(',');
  useEffect(() => {
    if (!savedKey) return;
    api(`/bank/questions${qs({ ids: savedKey })}`)
      .then((d) => setKnown((k) => ({ ...k, ...Object.fromEntries(d.items.map((q) => [q._id, q])) })))
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);

  const total = new Set(blocks.flatMap((b) => b.questions)).size;
  const setBlock = (i, next) => onChange(blocks.map((b, j) => (j === i ? next : b)));
  const nameOf = (list, id) => (list.find((x) => x._id === id) || {}).name || '';

  if (subjects.error || topics.error) return <ErrorBox error={subjects.error || topics.error} />;
  if (subjects.loading || topics.loading) return <Spinner />;
  if (!subjectList.length) return <Empty title="No subjects in the question bank yet" text="Questions are added by the TekTitans team. Choose another way to apply for now." />;

  return (
    <div className="stack-4">
      {blocks.map((b, i) => (
        <div key={i} className="jt-block">
          <div className="row-between">
            <strong>Test {i + 1}{b.subjectId ? ` · ${nameOf(subjectList, b.subjectId)}` : ''}</strong>
            <button type="button" className="icon-btn" style={{ color: 'var(--danger)' }} title="Remove test" aria-label={`Remove test ${i + 1}`}
              disabled={blocks.length === 1} onClick={() => onChange(blocks.filter((_, j) => j !== i))}><Icon name="trash" size={18} /></button>
          </div>
          <PlacementPicker idPrefix={`jt-${i}`} subjects={subjectList} topics={topicList}
            value={b} onChange={(p) => setBlock(i, { ...p, questions: [] })} />
          {blockReady(b) && (
            <div className="jt-block__questions">
              {b.questions.length > 0 && (
                <ol className="jt-qlist">
                  {b.questions.map((id) => (
                    <li key={id}>
                      <span>{known[id]?.text || 'Loading…'}</span>
                      <button type="button" className="icon-btn" style={{ color: 'var(--danger)' }} title="Remove question" aria-label="Remove question"
                        onClick={() => setBlock(i, { ...b, questions: b.questions.filter((x) => x !== id) })}><Icon name="close" size={16} /></button>
                    </li>
                  ))}
                </ol>
              )}
              <div className="row">
                <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => setPicking(i)}>
                  <Icon name="plus" size={16} />{b.questions.length ? 'Add or change questions' : 'Add questions'}
                </button>
                <span className="pw-support" style={{ fontSize: 14 }}>{b.questions.length} selected</span>
              </div>
            </div>
          )}
        </div>
      ))}
      <div className="row-between" style={{ flexWrap: 'wrap', gap: 'var(--space-3)' }}>
        <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => onChange([...blocks, emptyBlock()])} disabled={blocks.length >= 20}>
          <Icon name="plus" size={16} />Add test
        </button>
        <div className="row" style={{ gap: 'var(--space-3)' }}>
          <span className="pw-support" style={{ fontSize: 14 }}>{total} question{total === 1 ? '' : 's'} in total · {minutes || '—'} min</span>
          {total > 0 && (
            <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => setPreview(true)}>
              <Icon name="eye" size={16} />Preview test
            </button>
          )}
        </div>
      </div>
      <div className="jt-settings">
        <div className="field">
          <label htmlFor="jt-minutes">Test time (minutes)<span className="req" aria-hidden="true">*</span></label>
          <input id="jt-minutes" className="input" type="number" min="1" max="180" step="1" required value={minutes} onChange={(e) => onMinutes(e.target.value)} />
          <span className="hint">The countdown candidates see. The test submits itself when it reaches zero.</span>
        </div>
        <div className="field">
          <label htmlFor="jt-cutoff">Pass cutoff (%)</label>
          <input id="jt-cutoff" className="input" type="number" min="0" max="100" value={cutoff} onChange={(e) => onCutoff(e.target.value)} />
          <span className="hint">Scores below this are highlighted on the applicants page.</span>
        </div>
      </div>
      <label className="jt-autoreject">
        <input type="checkbox" checked={!!autoReject} onChange={(e) => onAutoReject(e.target.checked)} />
        <span><strong>Auto-reject below the pass cutoff</strong>
          <small>Candidates who score under {cutoff === '' ? 60 : cutoff}% are moved to Rejected as soon as they apply. You can still move them back later.</small></span>
      </label>

      {preview && (
        <TestPreview onClose={() => setPreview(false)} total={total} cutoff={cutoff} minutes={minutes} known={known}
          sections={blocks.filter((b) => b.questions.length).map((b, i) => ({
            key: i, title: `Test ${blocks.indexOf(b) + 1}: ${nameOf(subjectList, b.subjectId)} · ${nameOf(topicList, b.topicId)}`,
            difficulty: b.difficulty, questions: b.questions
          }))} />
      )}

      {picking !== null && blocks[picking] && (
        <QuestionPicker block={blocks[picking]} title={`Test ${picking + 1}: ${nameOf(subjectList, blocks[picking].subjectId)} · ${nameOf(topicList, blocks[picking].topicId)}`}
          otherCount={total - blocks[picking].questions.length}
          onClose={() => setPicking(null)}
          onDone={(ids, items) => {
            setKnown((k) => ({ ...k, ...Object.fromEntries(items.map((q) => [q._id, q])) }));
            setBlock(picking, { ...blocks[picking], questions: ids });
            setPicking(null);
          }} />
      )}
    </div>
  );
}

// The whole job test as the poster set it, with the correct answers marked.
function TestPreview({ sections, known, total, cutoff, minutes, onClose }) {
  let n = 0;
  return (
    <Modal title="Test preview" onClose={onClose} wide footer={<button type="button" className="pw-btn pw-btn--primary" onClick={onClose}>Close preview</button>}>
      <div className="jt-preview__meta">
        <span><Icon name="layers" size={16} />{total} question{total === 1 ? '' : 's'}</span>
        <span><Icon name="clock" size={16} />{minutes || '—'} min</span>
        <span><Icon name="badge" size={16} />Pass mark {cutoff === '' ? 60 : cutoff}%</span>
      </div>
      <p className="pw-support" style={{ fontSize: 14 }}>Candidates take this test in full screen with a countdown. It submits itself if they leave full screen or switch tabs. Questions come in a random order and the correct answers are not shown to them.</p>
      {sections.map((s) => (
        <section key={s.key} className="jt-preview__section">
          <div className="row-between"><h3 className="pw-h4" style={{ fontSize: 16 }}>{s.title}</h3><SeverityTag value={s.difficulty} /></div>
          {s.questions.map((id) => {
            const q = known[id];
            n += 1;
            if (!q) return <p key={id} className="pw-support">{n}. Loading…</p>;
            return (
              <div key={id} className="jt-preview__q">
                <strong>{n}. {q.text}</strong>
                {(q.options || []).map((o, k) => (
                  <div key={k} className={`option ${k === q.correctIndex ? 'is-correct' : ''}`} style={{ cursor: 'default' }}>
                    <span style={{ width: 18, flexShrink: 0 }}>{k === q.correctIndex ? <Icon name="check" size={18} label="Correct answer" /> : String.fromCharCode(65 + k)}</span><span>{o}</span>
                  </div>
                ))}
                <span className="pw-label" style={{ fontWeight: 500 }}>{q.marks || 1} mark{q.marks > 1 ? 's' : ''}</span>
              </div>
            );
          })}
        </section>
      ))}
    </Modal>
  );
}

function QuestionPicker({ block, title, otherCount, onClose, onDone }) {
  const list = useApi(`/bank/questions${qs({ subject: block.subjectId, topic: block.topicId, difficulty: block.difficulty })}`);
  const items = list.data?.items || [];
  const [chosen, setChosen] = useState(() => new Set(block.questions));
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? items.filter((x) => x.text.toLowerCase().includes(s)) : items;
  }, [items, q]);
  const allShown = shown.length > 0 && shown.every((x) => chosen.has(x._id));
  const over = otherCount + chosen.size > MAX_TEST_QUESTIONS;
  const toggle = (id) => setChosen((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setChosen((c) => { const n = new Set(c); shown.forEach((x) => (allShown ? n.delete(x._id) : n.add(x._id))); return n; });

  return (
    <Modal title={title} onClose={onClose} wide footer={<>
      <button type="button" className="pw-btn pw-btn--secondary" onClick={onClose}>Cancel</button>
      <button type="button" className="pw-btn pw-btn--primary" disabled={over}
        onClick={() => onDone([...chosen].filter((id) => items.some((x) => x._id === id) || block.questions.includes(id)), items.filter((x) => chosen.has(x._id)))}>
        Add {chosen.size} question{chosen.size === 1 ? '' : 's'}
      </button>
    </>}>
      <div className="row" style={{ gap: 'var(--space-2)' }}><SeverityTag value={block.difficulty} /><span className="pw-support" style={{ fontSize: 14 }}>Single-answer questions from the question bank</span></div>
      <div className="dt__input">
        <Icon name="search" size={18} />
        <input className="input" type="search" placeholder="Search questions" aria-label="Search questions" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <ErrorBox error={list.error} />
      {list.loading ? <Spinner /> : !items.length ? (
        <Empty title="No questions here yet" text="There are no active single-answer questions for this subject, topic and severity. Try another severity or topic." />
      ) : (
        <div className="jt-pick">
          <label className="jt-pick__all">
            <input type="checkbox" checked={allShown} onChange={toggleAll} />
            <span>Select all{q ? ' shown' : ''} ({shown.length})</span>
            <span className="jt-pick__count">{chosen.size} selected</span>
          </label>
          <ul>
            {shown.map((x) => (
              <li key={x._id}>
                <label>
                  <input type="checkbox" checked={chosen.has(x._id)} onChange={() => toggle(x._id)} />
                  <span className="jt-pick__text">{x.text}
                    <small>{(x.options || []).length} options · {x.marks || 1} mark{x.marks > 1 ? 's' : ''}</small>
                  </span>
                </label>
              </li>
            ))}
            {!shown.length && <li className="pw-support" style={{ padding: 'var(--space-3)' }}>No questions match “{q}”.</li>}
          </ul>
        </div>
      )}
      {over && <p className="pw-support" style={{ color: 'var(--danger)' }}>A job test can have at most {MAX_TEST_QUESTIONS} questions in total.</p>}
    </Modal>
  );
}
