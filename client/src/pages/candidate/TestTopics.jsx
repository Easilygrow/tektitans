import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { qs } from '../../api/client';
import { Empty, ErrorBox, Icon, Spinner } from '../../components/ui';
import { date, dateTime } from '../../utils';
import { LEVEL_LABEL, runUrl, testTitle } from './testLinks';

const STATUSES = [['', 'All'], ['in_progress', 'In progress'], ['completed', 'Completed']];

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
            <div className="pw-grid pw-grid--3">
              {items.map((t) => {
                const running = t.status === 'in_progress';
                const locked = !running && !!t.retakeAvailableAt;
                return (
                  <article key={`${t.topic}|${t.level}`} className="pw-card">
                    <div className="row-between"><h2 className="pw-h4">{t.topic || 'Full test'}</h2>{t.score !== null && <span className="pw-badge"><Icon name={t.topic ? 'check' : 'badge'} size={14} />{t.score}/100</span>}</div>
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
          )}
        </>}
      </div>
    </div>
  );
}
