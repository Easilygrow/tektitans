import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { BRAND } from '../../components/Layouts';
import { ErrorBox, Icon, Modal, Spinner } from '../../components/ui';

const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

export default function TestRunner() {
  const [params] = useSearchParams();
  const skill = params.get('skill') || '';
  const applyJob = params.get('applyJob') || ''; // set when the test was opened from a job's Apply button
  const nav = useNavigate();
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [current, setCurrent] = useState(0);
  const [left, setLeft] = useState(0);
  const [tabSwitches, setTabSwitches] = useState(0);
  const [error, setError] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const deadline = useRef(0);
  const submitted = useRef(false);
  const started = useRef(false);

  const storeKey = attempt ? `test_${attempt._id}` : null;

  useEffect(() => {
    if (started.current) return; // StrictMode runs effects twice in development
    started.current = true;
    api('/tests/start', { method: 'POST', body: { skill } })
      .then(({ attempt: a }) => {
        setAttempt(a);
        let saved = null;
        try { saved = JSON.parse(sessionStorage.getItem(`test_${a._id}`) || 'null'); } catch { /* ignore */ }
        setAnswers(saved && saved.length === a.questions.length ? saved : Array(a.questions.length).fill(null));
        setTabSwitches(a.tabSwitches || 0);
        deadline.current = Date.now() + a.remainingSec * 1000;
        setLeft(a.remainingSec);
      })
      .catch(setError);
  }, [skill]);

  useEffect(() => { if (storeKey) try { sessionStorage.setItem(storeKey, JSON.stringify(answers)); } catch { /* ignore */ } }, [answers, storeKey]);

  const submit = useCallback(async () => {
    if (!attempt || submitted.current) return;
    submitted.current = true; setSubmitting(true);
    try {
      const r = await api(`/tests/${attempt._id}/submit`, { method: 'POST', body: { answers: answers.map((a) => (a === null ? -1 : a)) } });
      try { sessionStorage.removeItem(`test_${attempt._id}`); } catch { /* ignore */ }
      // Started from a job's Apply button: send the application now (the score is already on the profile).
      let apply = null;
      if (applyJob) {
        try { await api(`/jobs/${applyJob}/apply`, { method: 'POST', body: {} }); apply = { status: 'applied', jobId: applyJob }; }
        catch (e) {
          apply = e.details?.needsTest ? { status: 'next', jobId: applyJob, skill: e.details.needsTest }
            : e.status === 409 ? { status: 'applied', jobId: applyJob }
              : { status: 'error', jobId: applyJob, message: e.message };
        }
      }
      nav(`/candidate/tests/result/${r.resultId}`, { replace: true, state: { badgeEarned: r.badgeEarned, apply } });
    } catch (e) { submitted.current = false; setSubmitting(false); setError(e); }
  }, [attempt, answers, nav, applyJob]);

  // Timer
  useEffect(() => {
    if (!attempt) return undefined;
    const t = setInterval(() => {
      const s = Math.max(0, Math.round((deadline.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) { clearInterval(t); submit(); }
    }, 500);
    return () => clearInterval(t);
  }, [attempt, submit]);

  // Proctoring: tab switches are recorded; copy/paste and right-click are blocked.
  useEffect(() => {
    if (!attempt) return undefined;
    const onVis = () => {
      if (document.visibilityState === 'hidden' && !submitted.current) {
        api(`/tests/${attempt._id}/tab-switch`, { method: 'POST' }).then((r) => setTabSwitches(r.tabSwitches)).catch(() => {});
      }
    };
    const block = (e) => e.preventDefault();
    const beforeUnload = (e) => { if (!submitted.current) { e.preventDefault(); e.returnValue = ''; } };
    document.addEventListener('visibilitychange', onVis);
    ['copy', 'cut', 'paste', 'contextmenu'].forEach((ev) => document.addEventListener(ev, block));
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      ['copy', 'cut', 'paste', 'contextmenu'].forEach((ev) => document.removeEventListener(ev, block));
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [attempt]);

  if (error) return <div className="pw-root"><div className="pw-container" style={{ padding: 'var(--space-16) var(--gutter-mobile)', maxWidth: 640 }}><div className="stack-4"><ErrorBox error={error} /><Link className="pw-btn pw-btn--secondary" to="/candidate/tests">Back to practice hub</Link></div></div></div>;
  if (!attempt) return <div className="pw-root"><Spinner /></div>;

  const q = attempt.questions[current];
  const answered = answers.filter((a) => a !== null).length;
  const pick = (i) => setAnswers((xs) => xs.map((x, k) => (k === current ? i : x)));

  return (
    <div className="pw-root no-select" style={{ background: 'var(--surface-subtle)' }}>
      <header className="pw-header"><div className="pw-container pw-header__inner">
        <span className="pw-logo"><span className="pw-logo__mark" />{BRAND}</span>
        <div className="row"><span className="pw-support">{attempt.skill} test</span><span className={`timer ${left <= 60 ? 'is-low' : ''}`} aria-live={left <= 60 ? 'polite' : 'off'} aria-label={`Time left ${fmt(left)}`}>{fmt(left)}</span></div>
      </div></header>
      <main className="pw-container" style={{ paddingBlock: 'var(--space-8) var(--space-16)' }}>
        <div className="test-layout">
          <section className="pw-card stack-6" aria-labelledby="q-text">
            <div className="row-between"><span className="pw-label">Question {current + 1} of {attempt.questions.length}{q.topic ? ` · ${q.topic}` : ''}</span><span className="status status--pending">{q.difficulty}</span></div>
            <h1 id="q-text" className="pw-h4" style={{ lineHeight: 1.45 }}>{q.text}</h1>
            <fieldset className="stack-2" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="sr-only">Choose one answer</legend>
              {q.options.map((o, i) => (
                <label key={i} className="option"><input type="radio" name={`q-${q._id}`} checked={answers[current] === i} onChange={() => pick(i)} /><span>{o}</span></label>
              ))}
            </fieldset>
            <div className="row-between">
              <button className="pw-btn pw-btn--secondary" disabled={current === 0} onClick={() => setCurrent(current - 1)}>Previous</button>
              <div className="row">
                {answers[current] !== null && <button className="pw-btn pw-btn--ghost" onClick={() => pick(null)}>Clear answer</button>}
                {current < attempt.questions.length - 1
                  ? <button className="pw-btn pw-btn--primary" onClick={() => setCurrent(current + 1)}>Next</button>
                  : <button className="pw-btn pw-btn--primary" onClick={() => setConfirm(true)}>Finish test</button>}
              </div>
            </div>
          </section>
          <aside className="stack-4">
            <div className="pw-card stack-4">
              <h2 className="pw-h4" style={{ fontSize: 18 }}>Questions</h2>
              <div className="qnav">{attempt.questions.map((_, i) => (
                <button key={i} className={`${answers[i] !== null ? 'answered' : ''} ${i === current ? 'current' : ''}`} onClick={() => setCurrent(i)} aria-label={`Question ${i + 1}${answers[i] !== null ? ', answered' : ''}`} aria-current={i === current ? 'step' : undefined}>{i + 1}</button>
              ))}</div>
              <span className="pw-support">{answered} of {attempt.questions.length} answered</span>
              <button className="pw-btn pw-btn--primary pw-btn--block" onClick={() => setConfirm(true)}>Submit test</button>
            </div>
            <div className="callout callout--muted" style={{ fontSize: 14 }}>
              <Icon name="shield" size={18} />
              <span>Proctored: tab switches are recorded ({tabSwitches} so far) and copy-paste is blocked. The test submits automatically when time runs out.</span>
            </div>
          </aside>
        </div>
      </main>
      {confirm && (
        <Modal title="Submit your test?" onClose={() => setConfirm(false)}
          footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setConfirm(false)}>Keep going</button><button className="pw-btn pw-btn--primary" disabled={submitting} onClick={submit}>{submitting ? 'Submitting…' : 'Submit'}</button></>}>
          <p className="pw-body">You have answered {answered} of {attempt.questions.length} questions{answered < attempt.questions.length ? '. Unanswered questions count as wrong.' : '.'}</p>
        </Modal>
      )}
    </div>
  );
}
