import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import { homeFor, useAuth } from '../../api/auth';
import { useApi } from '../../api/hooks';
import { useTheme } from '../../api/theme';
import { topicsUrl } from './testLinks';
import { BrandLogo, ThemeToggle, UserMenu } from '../../components/Layouts';
import { ErrorBox, Icon, Modal, Spinner } from '../../components/ui';

// Full screen is optional where the browser has no support for it (for example Safari on iPhone).
const canFullscreen = () => !!(document.documentElement.requestFullscreen && document.fullscreenEnabled !== false);
const AUTO_REASON = { 'tab-switch': 'you switched tabs or apps', 'fullscreen-exit': 'you left full screen' };
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

export default function TestRunner() {
  const { theme } = useTheme();
  const { user, logout } = useAuth();
  const [params] = useSearchParams();
  const skill = params.get('skill') || '';
  const topic = params.get('topic') || ''; // with level: a practice test on one topic
  const level = params.get('level') || '';
  const jobTest = params.get('job') || ''; // the job's own test, picked by the employer
  const applyJob = params.get('applyJob') || ''; // set when the test was opened from a job's Apply button
  const nav = useNavigate();
  // A job test opens on a rules screen: full screen can only be entered from a click.
  const [phase, setPhase] = useState(jobTest ? 'intro' : 'run');
  const jobInfo = useApi(jobTest ? `/jobs/${jobTest}` : null);
  const fsActive = useRef(false); // true while the test runs in full screen
  const [attempt, setAttempt] = useState(null);
  const [answers, setAnswers] = useState([]);
  const [current, setCurrent] = useState(0);
  const [left, setLeft] = useState(0);
  const [tabSwitches, setTabSwitches] = useState(0);
  const [error, setError] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [leave, setLeave] = useState(null); // { go }: where to go after leaving (Exit button, logo or profile menu)
  const [submitting, setSubmitting] = useState(false);
  const deadline = useRef(0);
  const submitted = useRef(false);
  const started = useRef(false);
  const mounted = useRef(false);
  const [preparing, setPreparing] = useState(false); // AI is writing the questions

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const storeKey = attempt ? `test_${attempt._id}` : null;

  useEffect(() => {
    if (phase !== 'run' || started.current) return; // StrictMode runs effects twice in development
    started.current = true;
    // AI writes a practice test's questions first: ask again until they are ready. The countdown starts only then.
    const start = async () => {
      for (;;) {
        const r = await api('/tests/start', { method: 'POST', body: jobTest ? { jobId: jobTest } : { skill, topic, level } });
        if (!r.preparing) return r;
        setPreparing(true);
        await new Promise((done) => setTimeout(done, 3000));
        if (!mounted.current) return null;
      }
    };
    start()
      .then((r) => {
        if (!r) return;
        const a = r.attempt;
        setAttempt(a);
        let saved = null;
        try { saved = JSON.parse(sessionStorage.getItem(`test_${a._id}`) || 'null'); } catch { /* ignore */ }
        setAnswers(saved && saved.length === a.questions.length ? saved : a.questions.map((_, i) => (a.answers?.[i] >= 0 ? a.answers[i] : null)));
        setTabSwitches(a.tabSwitches || 0);
        deadline.current = Date.now() + a.remainingSec * 1000;
        setLeft(a.remainingSec);
      })
      .catch(setError);
  }, [skill, topic, level, jobTest, phase]);

  async function startJobTest() {
    if (!user?.resume?.name) { setError(new ApiError(403, 'Upload your resume before taking this job’s test. You need it to apply.', { needsResume: true })); return; }
    if (canFullscreen()) {
      try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); fsActive.current = true; } catch { /* the browser refused: carry on without it */ }
    }
    setPhase('run');
  }

  useEffect(() => { if (storeKey) try { sessionStorage.setItem(storeKey, JSON.stringify(answers)); } catch { /* ignore */ } }, [answers, storeKey]);

  const submit = useCallback(async (reason = 'manual', then = null) => {
    if (!attempt || submitted.current) return;
    submitted.current = true; setSubmitting(true); setConfirm(false);
    try {
      const r = await api(`/tests/${attempt._id}/submit`, { method: 'POST', body: { answers: answers.map((a) => (a === null ? -1 : a)), reason } });
      fsActive.current = false;
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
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
      if (then) { then(); return; }
      nav(`/candidate/tests/result/${r.resultId}`, { replace: true, state: { badgeEarned: r.badgeEarned, apply, autoReason: AUTO_REASON[reason] } });
    } catch (e) { submitted.current = false; setSubmitting(false); setError(e); }
  }, [attempt, answers, nav, applyJob]);

  const submitRef = useRef(submit);
  submitRef.current = submit;

  // Timer
  useEffect(() => {
    if (!attempt) return undefined;
    const t = setInterval(() => {
      const s = Math.max(0, Math.round((deadline.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) { clearInterval(t); submit('time'); }
    }, 500);
    return () => clearInterval(t);
  }, [attempt, submit]);

  // Proctoring: tab switches are recorded; copy/paste and right-click are blocked.
  useEffect(() => {
    if (!attempt) return undefined;
    const onVis = () => {
      if (document.visibilityState === 'hidden' && !submitted.current) {
        // A job test ends as soon as the candidate looks away; practice tests only record it.
        if (jobTest) { submitRef.current('tab-switch'); return; }
        api(`/tests/${attempt._id}/tab-switch`, { method: 'POST' }).then((r) => setTabSwitches(r.tabSwitches)).catch(() => {});
      }
    };
    const block = (e) => e.preventDefault();
    const beforeUnload = (e) => { if (!submitted.current) { e.preventDefault(); e.returnValue = ''; } };
    const onFs = () => { if (jobTest && fsActive.current && !document.fullscreenElement && !submitted.current) submitRef.current('fullscreen-exit'); };
    document.addEventListener('visibilitychange', onVis);
    document.addEventListener('fullscreenchange', onFs);
    ['copy', 'cut', 'paste', 'contextmenu'].forEach((ev) => document.addEventListener(ev, block));
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('fullscreenchange', onFs);
      ['copy', 'cut', 'paste', 'contextmenu'].forEach((ev) => document.removeEventListener(ev, block));
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [attempt, jobTest]);

  const doLogout = () => { logout(); nav('/'); };

  if (error) return <div className="pw-root" data-theme={theme}><div className="pw-container" style={{ padding: 'var(--space-16) var(--gutter-mobile)', maxWidth: 640 }}><div className="stack-4"><ErrorBox error={error} />{error.details?.needsResume ? <Link className="pw-btn pw-btn--primary" to="/candidate/profile#resume"><Icon name="upload" size={18} />Upload resume</Link> : <Link className="pw-btn pw-btn--secondary" to="/candidate/tests">Back to practice hub</Link>}</div></div></div>;
  if (phase === 'intro') {
    const j = jobInfo.data?.job;
    return (
      <div className="pw-root" data-theme={theme} style={{ background: 'var(--surface-subtle)', minHeight: '100vh' }}>
        <header className="pw-header"><div className="pw-container pw-header__inner"><Link className="pw-logo" to={homeFor(user)} aria-label="TekTitans home"><BrandLogo /></Link><div className="test-head"><ThemeToggle />{user && <UserMenu user={user} onLogout={doLogout} />}</div></div></header>
        <main className="pw-container" style={{ paddingBlock: 'var(--space-12) var(--space-16)', maxWidth: 680 }}>
          {jobInfo.loading ? <Spinner /> : (
            <section className="pw-card stack-6 jt-intro">
              <div className="stack-2">
                <p className="pw-label">{j?.company?.name ? `${j.company.name} · ` : ''}Job test</p>
                <h1 className="pw-h3">{j?.title || 'Job test'}</h1>
              </div>
              <div className="jt-preview__meta">
                {j?.testQuestions ? <span><Icon name="layers" size={16} />{j.testQuestions} questions</span> : null}
                <span><Icon name="clock" size={16} />{j?.testMinutes || 20} minutes</span>
                {j?.testCutoff != null && <span><Icon name="badge" size={16} />Pass mark {j.testCutoff}%</span>}
              </div>
              <ul className="apply-steps">
                <li><Icon name="clock" size={18} />The countdown starts when you click Start. When it reaches zero the test is submitted.</li>
                <li><Icon name="shield" size={18} />The test runs in full screen. <strong>Leaving full screen (for example pressing Esc) or switching to another tab or app submits your test straight away</strong> with the answers you have given.</li>
                <li><Icon name="check" size={18} />Your application is sent with your score when the test is submitted. You can take this test only once.</li>
              </ul>
              <div className="pw-actions">
                <button type="button" className="pw-btn pw-btn--primary pw-btn--lg" onClick={startJobTest}><Icon name="expand" size={18} />{canFullscreen() ? 'Start in full screen' : 'Start test'}</button>
                <Link className="pw-btn pw-btn--ghost pw-btn--lg" to={`/jobs/${jobTest}`}>Not now</Link>
              </div>
            </section>
          )}
        </main>
      </div>
    );
  }
  if (!attempt) {
    return (
      <div className="pw-root" data-theme={theme}>
        {!preparing ? <Spinner /> : (
          <div className="pw-container test-prep" role="status">
            <Spinner />
            <h1 className="pw-h3">Preparing your {topic ? `${skill} > ${topic}` : skill} test</h1>
            <p className="pw-support">AI is writing new questions for you. This usually takes less than a minute. The countdown starts when they are ready.</p>
            <Link className="pw-btn pw-btn--secondary" to={topicsUrl(skill)}>Back</Link>
          </div>
        )}
      </div>
    );
  }

  const q = attempt.questions[current];
  // Practice tests can be resumed until time runs out; leaving a job test submits it, like switching tabs does.
  const doLeave = () => (jobTest ? submit('manual', leave.go) : leave.go());
  // Exit: a job test is submitted and shows its result; a practice test goes back to where it was opened.
  const exit = () => setLeave({ go: jobTest ? null : () => nav(applyJob ? `/jobs/${applyJob}` : topicsUrl(attempt.skill)) });
  const answered = answers.filter((a) => a !== null).length;
  // Each answer is also saved on the server, so it counts if the candidate leaves and time runs out.
  const pick = (i) => {
    const next = answers.map((x, k) => (k === current ? i : x));
    setAnswers(next);
    api(`/tests/${attempt._id}/answers`, { method: 'PUT', body: { answers: next.map((a) => (a === null ? -1 : a)) } }).catch(() => { /* the next answer saves them all again */ });
  };

  return (
    <div className="pw-root no-select" data-theme={theme} style={{ background: 'var(--surface-subtle)' }}>
      <header className="pw-header"><div className="pw-container pw-header__inner">
        <Link className="pw-logo" to={homeFor(user)} aria-label="TekTitans home" onClick={(e) => { e.preventDefault(); setLeave({ go: () => nav(homeFor(user)) }); }}><BrandLogo /></Link>
        <div className="test-head"><ThemeToggle />{user && <UserMenu user={user} onLogout={doLogout} onLeave={(go) => setLeave({ go })} />}</div>
      </div></header>
      {jobTest && <div className="jt-warning" role="note"><Icon name="alert" size={16} />Stay in full screen on this tab. Leaving it submits your test.</div>}
      <main className="pw-container" style={{ paddingBlock: '0 var(--space-16)' }}>
        <div className="test-bar">
          <strong className="test-bar__name">{[q.skill || attempt.skill, q.topic].filter(Boolean).join(' > ')}</strong>
          <div className="test-bar__time"><span className={`timer ${left <= 60 ? 'is-low' : ''}`} aria-live={left <= 60 ? 'polite' : 'off'} aria-label={`Time left ${fmt(left)}`}>{fmt(left)}</span></div>
        </div>
        <div className="test-layout">
          <section className="pw-card stack-6" aria-labelledby="q-text">
            <div className="row-between"><span className="pw-label">Question {current + 1} of {attempt.questions.length}</span><span className="status status--pending">{q.difficulty}</span></div>
            <h1 id="q-text" className="pw-h4" style={{ lineHeight: 1.45 }}>{q.text}</h1>
            <fieldset className="stack-2" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="sr-only">Choose one answer</legend>
              {q.options.map((o, i) => (
                <label key={i} className="option"><input type="radio" name={`q-${q._id}`} checked={answers[current] === i} onChange={() => pick(i)} /><span>{o}</span></label>
              ))}
            </fieldset>
            <div className="row-between">
              <button type="button" className="pw-btn pw-btn--secondary" onClick={exit}><Icon name="logout" size={18} />Exit</button>
              <div className="row">
                {answers[current] !== null && <button className="pw-btn pw-btn--ghost" onClick={() => pick(null)}>Clear answer</button>}
                <button className="pw-btn pw-btn--secondary" disabled={current === 0} onClick={() => setCurrent(current - 1)}>Previous</button>
                {current < attempt.questions.length - 1
                  ? <button className="pw-btn pw-btn--primary" onClick={() => setCurrent(current + 1)}>Next</button>
                  : <button className="pw-btn pw-btn--primary" onClick={() => setConfirm(true)}>Submit</button>}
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
            </div>
            <div className="callout callout--muted" style={{ fontSize: 14 }}>
              <Icon name="shield" size={18} />
              <span>{jobTest ? 'Proctored: leaving full screen or switching tabs submits the test. Copy-paste is blocked. The test submits automatically when time runs out.' : `Proctored: tab switches are recorded (${tabSwitches} so far) and copy-paste is blocked. The test submits automatically when time runs out.`}</span>
            </div>
          </aside>
        </div>
      </main>
      {leave && (
        <Modal title="Leave the test?" onClose={() => setLeave(null)}
          footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setLeave(null)}>No</button><button className="pw-btn pw-btn--primary" disabled={submitting} onClick={doLeave}>{submitting ? 'Submitting…' : 'Yes'}</button></>}>
          <p className="pw-body">{jobTest ? 'Leaving submits your test now with the answers you have given. You can take this test only once.' : 'The countdown keeps running while you are away. Open this test again before time runs out to continue.'}</p>
        </Modal>
      )}
      {confirm && (
        <Modal title="Submit your test?" onClose={() => setConfirm(false)}
          footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setConfirm(false)}>Keep going</button><button className="pw-btn pw-btn--primary" disabled={submitting} onClick={() => submit('manual')}>{submitting ? 'Submitting…' : 'Submit'}</button></>}>
          <p className="pw-body">You have answered {answered} of {attempt.questions.length} questions{answered < attempt.questions.length ? '. Unanswered questions count as wrong.' : '.'}</p>
        </Modal>
      )}
    </div>
  );
}
