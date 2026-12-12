// AI mock interview: AI asks open questions on a subject, the candidate answers by typing or speaking,
// then AI marks each answer with feedback and a model answer.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useApi } from '../../api/hooks';
import { Empty, ErrorBox, Icon, Spinner, useToast } from '../../components/ui';
import { date } from '../../utils';
import { LEVEL_LABEL } from './testLinks';

const interviewUrl = (id) => `/candidate/interviews/${id}`;
const SpeechRecognition = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

// ---------- the Interview prep tab of the practice hub ----------
export function InterviewPrep() {
  const { data, loading, error, reload } = useApi('/interviews');
  const [skill, setSkill] = useState('');
  const [level, setLevel] = useState('easy');
  const [busy, setBusy] = useState(false);
  const [startError, setStartError] = useState(null);
  const nav = useNavigate();

  const general = data?.subjects.general || [];
  const own = data?.subjects.own || [];
  const others = data?.subjects.others || [];
  useEffect(() => { const first = general[0] || own[0] || others[0]; if (!skill && first) setSkill(first); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = data?.items.find((i) => i.status === 'in_progress' || i.status === 'reviewing');
  const done = (data?.items || []).filter((i) => i.status === 'completed');

  async function start() {
    setBusy(true); setStartError(null);
    try {
      const r = await api('/interviews', { method: 'POST', body: { skill, level } });
      nav(interviewUrl(r.interview._id));
    } catch (e) { setStartError(e); setBusy(false); }
  }

  if (loading && !data) return <Spinner />;
  return (
    <div className="stack-6">
      <ErrorBox error={error} onRetry={reload} />
      {open && <div className="callout"><Icon name="clock" /><span>You have a <strong>{open.skill}</strong> mock interview in progress. <Link to={interviewUrl(open._id)}>Continue it</Link></span></div>}
      <section className="pw-card stack-4" aria-labelledby="iv-title">
        <div className="stack-2">
          <h2 id="iv-title" className="pw-h4"><Icon name="message" size={18} /> AI mock interview</h2>
          <p className="pw-support">AI asks you {data?.questionsPerInterview || 5} interview questions on a subject. Answer each one in your own words: type it, or tap the mic and speak. When you finish, AI gives every answer a score out of 10, says what was good and what to improve, and shows a model answer.</p>
        </div>
        {!general.length && !own.length && !others.length ? (
          <div className="callout callout--muted"><span>Add skills to your profile to practise interviews for them. <Link to="/candidate/profile">Go to profile</Link></span></div>
        ) : (
          <div className="iv-start">
            <div className="field">
              <label className="pw-label" htmlFor="iv-skill">Subject</label>
              <select id="iv-skill" className="select" value={skill} onChange={(e) => setSkill(e.target.value)}>
                {general.length > 0 && <optgroup label="General">{general.map((s) => <option key={s} value={s}>{s === 'Communication' ? 'Communication (HR round)' : s}</option>)}</optgroup>}
                {own.length > 0 && <optgroup label="Your skills">{own.map((s) => <option key={s} value={s}>{s}</option>)}</optgroup>}
                {others.length > 0 && <optgroup label="Other subjects">{others.map((s) => <option key={s} value={s}>{s}</option>)}</optgroup>}
              </select>
            </div>
            <div className="field">
              <span className="pw-label">Level</span>
              <div className="chips" role="group" aria-label="Level">
                {Object.entries(LEVEL_LABEL).map(([v, l]) => <button key={v} type="button" className="chip" aria-pressed={level === v} onClick={() => setLevel(v)}>{l}</button>)}
              </div>
            </div>
            <button type="button" className="pw-btn pw-btn--primary" disabled={busy || !skill || !!open} title={open ? 'Finish the interview in progress first' : undefined} onClick={start}>
              <Icon name="play" size={16} />{busy ? 'Preparing questions…' : 'Start interview'}
            </button>
          </div>
        )}
        {busy && <p className="pw-support" role="status">AI is writing your questions. This takes a few seconds.</p>}
        <ErrorBox error={startError} />
        <p className="pw-support" style={{ fontSize: 14 }}>Up to {data?.perDay || 5} mock interviews in 24 hours. Mock interview scores are for practice and are not shown to employers.</p>
      </section>

      <section className="pw-card stack-4" aria-labelledby="iv-history">
        <h2 id="iv-history" className="pw-h4">Your mock interviews</h2>
        {!done.length ? <Empty title="No interviews yet" text="Finish a mock interview to see your feedback here." /> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Subject</th><th>Level</th><th>Score</th><th>Date</th><th /></tr></thead>
            <tbody>{done.map((i) => (
              <tr key={i._id}><td><strong>{i.skill}</strong></td><td>{LEVEL_LABEL[i.level]}</td><td>{i.score}/100</td><td className="muted" style={{ whiteSpace: 'nowrap' }}>{date(i.submittedAt)}</td><td><Link to={interviewUrl(i._id)}>View feedback</Link></td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </div>
  );
}

// ---------- speech to text for one answer ----------
function useDictation(onText) {
  const rec = useRef(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const cb = useRef(onText);
  cb.current = onText;
  useEffect(() => () => rec.current?.abort(), []);
  const stop = () => rec.current?.stop();
  const start = () => {
    if (!SpeechRecognition) return;
    setError('');
    const r = new SpeechRecognition();
    r.lang = 'en-IN';
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      const said = Array.from(e.results).slice(e.resultIndex).filter((x) => x.isFinal).map((x) => x[0].transcript).join(' ').trim();
      if (said) cb.current(said);
    };
    r.onerror = (e) => setError(e.error === 'not-allowed' ? 'Allow microphone access in your browser to answer by voice.' : e.error === 'no-speech' ? 'We did not hear anything. Try again.' : 'Voice input stopped. You can type your answer instead.');
    r.onend = () => setListening(false);
    rec.current = r;
    try { r.start(); setListening(true); } catch { setListening(false); }
  };
  return { supported: !!SpeechRecognition, listening, error, start, stop };
}

// ---------- the interview page ----------
export default function MockInterview() {
  const { id } = useParams();
  const { data, loading, error, reload, setData } = useApi(`/interviews/${id}`);
  const iv = data?.interview;

  if (loading && !data) return <Spinner />;
  if (error) return <div className="pw-container" style={{ padding: 48 }}><ErrorBox error={error} onRetry={reload} /></div>;
  return (
    <div className="pw-container" style={{ paddingBlock: 'var(--space-12) var(--space-20)' }}>
      {iv.status === 'completed' ? <Feedback iv={iv} /> : <Run iv={iv} onDone={(next) => setData({ interview: next })} />}
    </div>
  );
}

function Run({ iv, onDone }) {
  const [answers, setAnswers] = useState(() => iv.questions.map((q) => q.answer || ''));
  const [current, setCurrent] = useState(() => Math.max(0, iv.questions.findIndex((q) => !q.answer)));
  const [submitting, setSubmitting] = useState(iv.status === 'reviewing');
  const [error, setError] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const toast = useToast();
  const nav = useNavigate();
  const q = iv.questions[current];
  const last = current === iv.questions.length - 1;
  const answered = answers.filter((a) => a.trim()).length;

  const setAnswer = (fn) => setAnswers((list) => list.map((a, i) => (i === current ? fn(a) : a)));
  const dictation = useDictation((said) => setAnswer((a) => (a ? `${a.trimEnd()} ${said}` : said)));

  // Saves a few seconds after typing stops, so the candidate can come back to it.
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return undefined; }
    if (submitting) return undefined;
    const t = setTimeout(() => api(`/interviews/${iv._id}/answers`, { method: 'PUT', body: { answers } }).catch(() => {}), 1500);
    return () => clearTimeout(t);
  }, [answers]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reads the question out loud, like an interviewer.
  const speak = () => {
    if (!canSpeak) return;
    window.speechSynthesis.cancel();
    if (speaking) { setSpeaking(false); return; }
    const u = new SpeechSynthesisUtterance(q.text);
    u.lang = 'en-IN';
    u.onend = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(u);
  };
  useEffect(() => { if (canSpeak) window.speechSynthesis.cancel(); setSpeaking(false); dictation.stop(); }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  async function finish() {
    dictation.stop();
    setSubmitting(true); setError(null);
    try {
      const r = await api(`/interviews/${iv._id}/submit`, { method: 'POST', body: { answers } });
      window.scrollTo({ top: 0 });
      onDone(r.interview);
    } catch (e) { setError(e); setSubmitting(false); }
  }
  async function discard() {
    try { await api(`/interviews/${iv._id}`, { method: 'DELETE' }); toast('Interview discarded'); nav('/candidate/tests?tab=interview'); }
    catch (e) { setError(e); }
  }

  if (submitting) {
    return (
      <div className="pw-card stack-4" style={{ maxWidth: 720, marginInline: 'auto', textAlign: 'center' }} role="status">
        <div className="spinner" style={{ marginInline: 'auto' }} />
        <h1 className="pw-h4">AI is reviewing your answers</h1>
        <p className="pw-support">This takes about 10 to 20 seconds. Please keep this page open.</p>
      </div>
    );
  }
  return (
    <div className="stack-6" style={{ maxWidth: 820, marginInline: 'auto' }}>
      <div className="page-head">
        <div><p className="pw-label">AI mock interview · {LEVEL_LABEL[iv.level]}</p><h1 className="pw-h2">{iv.skill}</h1></div>
        <Link className="pw-btn pw-btn--secondary" to="/candidate/tests?tab=interview">Save and exit</Link>
      </div>
      <div className="stack-2">
        <div className="row-between"><span className="pw-label">Question {current + 1} of {iv.questions.length}</span><span className="pw-label" style={{ fontWeight: 500 }}>{answered} answered</span></div>
        <div className="bar"><span style={{ width: `${((current + 1) / iv.questions.length) * 100}%` }} /></div>
      </div>
      <section className="pw-card stack-4" aria-labelledby="iv-q">
        {q.topic && <span className="pw-badge" style={{ alignSelf: 'flex-start' }}>{q.topic}</span>}
        <div className="row-between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
          <h2 id="iv-q" className="pw-h4" style={{ lineHeight: 1.4 }}>{q.text}</h2>
          {canSpeak && <button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" onClick={speak} aria-label={speaking ? 'Stop reading the question' : 'Read the question aloud'} title={speaking ? 'Stop' : 'Read aloud'}><Icon name={speaking ? 'close' : 'volume'} size={18} /></button>}
        </div>
        <label className="sr-only" htmlFor="iv-answer">Your answer</label>
        <textarea id="iv-answer" className="textarea iv-answer" value={answers[current]} maxLength={3000}
          placeholder={dictation.supported ? 'Type your answer, or tap the mic and speak. Explain it the way you would to an interviewer.' : 'Type your answer. Explain it the way you would to an interviewer.'}
          onChange={(e) => { const v = e.target.value; setAnswer(() => v); }} />
        <div className="row-between">
          {dictation.supported ? (
            <button type="button" className={`pw-btn ${dictation.listening ? 'pw-btn--primary iv-mic--on' : 'pw-btn--secondary'}`} onClick={dictation.listening ? dictation.stop : dictation.start} aria-pressed={dictation.listening}>
              <Icon name="mic" size={18} />{dictation.listening ? 'Listening… tap to stop' : 'Answer by voice'}
            </button>
          ) : <span className="pw-support" style={{ fontSize: 14 }}>Voice answers work in Chrome and Edge.</span>}
          <span className="pw-label" style={{ fontWeight: 500 }}>{answers[current].length}/3000</span>
        </div>
        {dictation.error && <p className="pw-support" role="alert" style={{ color: 'var(--danger)' }}>{dictation.error}</p>}
      </section>
      <ErrorBox error={error} />
      <div className="row-between">
        <button type="button" className="pw-btn pw-btn--secondary" disabled={current === 0} onClick={() => setCurrent(current - 1)}><Icon name="chevronLeft" size={18} />Previous</button>
        {last
          ? <button type="button" className="pw-btn pw-btn--primary" disabled={!answered} title={!answered ? 'Answer at least one question' : undefined} onClick={finish}><Icon name="check" size={18} />Finish and get feedback</button>
          : <button type="button" className="pw-btn pw-btn--primary" onClick={() => setCurrent(current + 1)}>{answers[current].trim() ? 'Next question' : 'Skip'}<Icon name="chevronRight" size={18} /></button>}
      </div>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" onClick={discard}>Discard this interview</button>
      </div>
    </div>
  );
}

function Feedback({ iv }) {
  const tone = (s) => (s >= 7 ? 'var(--accent)' : s >= 4 ? 'var(--warning, #d98e04)' : 'var(--danger)');
  return (
    <div className="stack-6" style={{ maxWidth: 900, marginInline: 'auto' }}>
      <div className="page-head">
        <div><p className="pw-label">AI mock interview · {LEVEL_LABEL[iv.level]} · {date(iv.submittedAt)}</p><h1 className="pw-h2">{iv.skill} feedback</h1></div>
        <Link className="pw-btn pw-btn--secondary" to="/candidate/tests?tab=interview">Back to interview prep</Link>
      </div>
      <div className="tiles">
        <div className="tile"><span className="pw-label">Overall score</span><span className="tile__value">{iv.score}<span className="pw-label" style={{ fontSize: 15 }}> / 100</span></span></div>
        <div className="tile"><span className="pw-label">Answered</span><span className="tile__value">{iv.questions.filter((q) => q.answer).length}<span className="pw-label" style={{ fontSize: 15 }}> of {iv.questions.length}</span></span></div>
      </div>
      {iv.summary && <section className="pw-card stack-2"><h2 className="pw-h4">Interviewer’s summary</h2><p className="pw-support" style={{ color: 'var(--ink)' }}>{iv.summary}</p></section>}
      {iv.questions.map((q, i) => (
        <section key={i} className="pw-card stack-4" aria-labelledby={`iv-f${i}`}>
          <div className="row-between" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
            <h2 id={`iv-f${i}`} className="pw-h4" style={{ lineHeight: 1.4 }}>{i + 1}. {q.text}</h2>
            <span className="pw-badge" style={{ color: tone(q.score), flexShrink: 0 }}>{q.score}/10</span>
          </div>
          <div className="stack-2"><span className="pw-label">Your answer</span><p className="iv-quote">{q.answer || <em className="muted">Not answered</em>}</p></div>
          {q.feedback && <p className="pw-support" style={{ color: 'var(--ink)' }}>{q.feedback}</p>}
          {q.strengths && <div className="stack-2"><span className="pw-label"><Icon name="check" size={14} /> What was good</span><p className="pw-support">{q.strengths}</p></div>}
          {q.improve && <div className="stack-2"><span className="pw-label"><Icon name="zap" size={14} /> What to improve</span><p className="pw-support">{q.improve}</p></div>}
          {q.sampleAnswer && <details className="iv-model"><summary>See a model answer</summary><p className="pw-support">{q.sampleAnswer}</p></details>}
        </section>
      ))}
      <div className="row" style={{ justifyContent: 'center' }}><Link className="pw-btn pw-btn--primary" to="/candidate/tests?tab=interview"><Icon name="play" size={16} />Practise another interview</Link></div>
    </div>
  );
}
