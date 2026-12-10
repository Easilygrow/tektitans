import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api, qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Pager, Spinner, usePaged } from '../../components/ui';
import { date, dateTime } from '../../utils';
import { LEVEL_LABEL, runUrl, testTitle } from './testLinks';

const STATUSES = [['', 'All'], ['in_progress', 'In progress'], ['completed', 'Completed']];

// "Practise with AI": the candidate says what they want to practise, AI suggests topics, and the chosen topic becomes the test.
function PractiseWithAi({ skill, blocked }) {
  const nav = useNavigate();
  const [goal, setGoal] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [topics, setTopics] = useState(null);
  const [pick, setPick] = useState('');
  const [level, setLevel] = useState('easy');

  async function ask(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = await api('/tests/suggest-topics', { method: 'POST', body: { skill, goal } });
      setTopics(r.topics); setPick(r.topics[0]?.topic || '');
    } catch (x) { setError(x.message); } finally { setBusy(false); }
  }

  return (
    <section className="pw-card ai-practice" aria-labelledby="ai-practice-title">
      <div className="stack-2">
        <h2 id="ai-practice-title" className="pw-h4"><Icon name="zap" size={18} /> Practise with AI</h2>
        <p className="pw-support">What do you want to practise in {skill}? Tell us in your own words and AI will suggest topics. Questions are written for the topic you choose.</p>
      </div>
      <form className="ai-practice__ask" onSubmit={ask}>
        <label className="sr-only" htmlFor="ai-goal">What do you want to practise?</label>
        <input id="ai-goal" className="input" value={goal} maxLength={300} onChange={(e) => setGoal(e.target.value)}
          placeholder={`e.g. I get confused with ${skill === 'SQL' ? 'joins and subqueries' : 'the basics and want to revise'}`} />
        <button type="submit" className="pw-btn pw-btn--primary" disabled={busy || goal.trim().length < 3}>{busy ? 'Thinking…' : topics ? 'Suggest again' : 'Suggest topics'}</button>
      </form>
      {error && <p className="pw-support" role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
      {topics && (
        <div className="stack-4">
          <div className="av-steps" role="radiogroup" aria-label="Suggested topics">
            {topics.map((t) => (
              <label key={t.topic} className={`av-step ai-practice__topic ${pick === t.topic ? 'is-active' : ''}`}>
                <input type="radio" name="ai-topic" checked={pick === t.topic} onChange={() => setPick(t.topic)} />
                <span className="av-step__num">{pick === t.topic ? <Icon name="check" size={14} /> : <Icon name="book" size={14} />}</span>
                <span className="stack-1"><strong>{t.topic}</strong>{t.reason && <span className="pw-support" style={{ fontSize: 14 }}>{t.reason}</span>}</span>
              </label>
            ))}
          </div>
          <div className="row-between" style={{ gap: 'var(--space-3)' }}>
            <div className="chips" role="group" aria-label="Level">
              {Object.entries(LEVEL_LABEL).map(([v, l]) => <button key={v} type="button" className="chip" aria-pressed={level === v} onClick={() => setLevel(v)}>{l}</button>)}
            </div>
            <button type="button" className="pw-btn pw-btn--primary" disabled={!pick || blocked} title={blocked ? 'Finish the test in progress first' : undefined}
              onClick={() => nav(runUrl({ skill, topic: pick, level }))}>
              <Icon name="play" size={16} />Start practice
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

// The tests inside one subject: the full test, then each topic at the levels it has questions for.
export default function TestTopics() {
  const [params] = useSearchParams();
  const skill = params.get('skill') || '';
  const { data, loading, error, reload } = useApi(`/tests/topics${qs({ skill })}`);
  const [status, setStatus] = useState('');
  const [level, setLevel] = useState('');
  const nav = useNavigate();

  const ofLevel = (data?.items || []).filter((t) => !level || t.level === level);
  const items = ofLevel.filter((t) => !status || t.status === status);
  const open = data?.inProgress;
  const cards = usePaged(items, { initialLimit: 6, resetKey: `${skill}|${status}|${level}` });

  return (
    <div className="pw-container" style={{ paddingBlock: 'var(--space-12) var(--space-20)' }}>
      <div className="stack-6">
        <div className="page-head">
          <div><h1 className="pw-h2">{data?.skill || skill}</h1><p className="pw-support">Practise one topic at a time, or take the full test to earn your verified score.</p></div>
          <Link className="pw-btn pw-btn--secondary" to="/candidate/tests">Back to practice hub</Link>
        </div>
        {open && <div className="callout"><Icon name="clock" /><span>You have a <strong>{testTitle(open)}</strong> test in progress. Finish it before starting another. <Link to={runUrl(open)}>Resume it</Link></span></div>}
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? <Spinner /> : data && <>
          {data.ai && <PractiseWithAi skill={data.skill} blocked={!!open} />}
          <div className="row-between">
            <div className="chips" role="group" aria-label="Filter by status">
              {STATUSES.map(([v, l]) => <button key={l} type="button" className="chip" aria-pressed={status === v} onClick={() => setStatus(v)}>{l} · {v ? ofLevel.filter((t) => t.status === v).length : ofLevel.length}</button>)}
            </div>
            <div>
              <label className="sr-only" htmlFor="tt-level">Level</label>
              <select id="tt-level" className="select" style={{ width: 'auto' }} value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="">All levels</option>{Object.entries(LEVEL_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
          </div>
          {!items.length ? <div className="pw-card"><Empty title="No tests here" text="Try a different status or level." /></div> : (
            <div className="stack-6"><div className="pw-grid pw-grid--3">
              {cards.items.map((t) => {
                const running = t.status === 'in_progress';
                const locked = !running && !!t.retakeAvailableAt;
                return (
                  <article key={`${t.topic}|${t.level}`} className="pw-card">
                    <div className="row-between"><h2 className="pw-h4">{t.topic || 'Full test'}{t.own && <span className="pw-badge" style={{ marginLeft: 8, verticalAlign: 'middle' }}>Your topic</span>}</h2>{t.score !== null && <span className="pw-badge"><Icon name={t.topic ? 'check' : 'badge'} size={14} />{t.score}/100</span>}</div>
                    <p className="pw-support">{t.level ? LEVEL_LABEL[t.level] : 'All topics and levels'} · {t.questionCount} {t.questionCount === 1 ? 'question' : 'questions'} · {t.minutes} min</p>
                    {t.score !== null && <div className="bar"><span style={{ width: `${t.score}%` }} /></div>}
                    <span className="pw-label" style={{ fontWeight: 500 }}>
                      {running ? 'In progress' : t.attempts ? <>Completed {date(t.lastAt)} · <Link to={`/candidate/tests/result/${t.resultId}`}>View result</Link></> : 'Not attempted yet'}
                    </span>
                    <button type="button" className={`pw-btn ${running || !t.attempts ? 'pw-btn--primary' : 'pw-btn--secondary'} pw-btn--block`} disabled={locked || (!!open && !running)}
                      onClick={() => nav(runUrl({ skill: data.skill, topic: t.topic, level: t.level }))}>
                      {running ? 'Resume test' : locked ? `Retake after ${dateTime(t.retakeAvailableAt)}` : t.attempts ? 'Retake test' : 'Start test'}
                    </button>
                  </article>
                );
              })}
            </div>
            <Pager page={cards.pager.page} total={cards.pager.total} limit={cards.pager.limit} onPage={cards.pager.onPage} /></div>
          )}
        </>}
      </div>
    </div>
  );
}
