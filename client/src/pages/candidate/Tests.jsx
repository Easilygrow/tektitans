import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { Empty, ErrorBox, Icon, Spinner, Pager, usePaged } from '../../components/ui';
import { date, dateTime } from '../../utils';
import { useState } from 'react';

export default function Tests() {
  const { data, loading, error, reload } = useApi('/tests');
  const history = useApi('/tests/attempts');
  const historyPaged = usePaged(history.data?.items);
  const [params] = useSearchParams();
  const focus = (params.get('skill') || '').toLowerCase();
  const [tab, setTab] = useState('topics');
  const nav = useNavigate();

  const items = data ? [...data.items].sort((a, b) => (b.skill.toLowerCase() === focus) - (a.skill.toLowerCase() === focus)) : [];
  const missing = focus && data && !data.items.some((i) => i.skill.toLowerCase() === focus);

  return (
    <div className="pw-container" style={{ paddingBlock: 'var(--space-12) var(--space-20)' }}>
      <div className="stack-6">
        <div className="page-head">
          <div><h1 className="pw-h2">Practice hub</h1><p className="pw-support">Each test: up to 10 questions, 1 minute per question. Your best score becomes your verified score.</p></div>
        </div>
        {data?.inProgress && (
          <div className="callout"><Icon name="clock" /><span>You have a <strong>{data.inProgress.skill}</strong> test in progress. <Link to={data.inProgress.job ? `/candidate/tests/run?job=${data.inProgress.job}&applyJob=${data.inProgress.job}` : `/candidate/tests/run?skill=${encodeURIComponent(data.inProgress.skill)}`}>Resume it</Link></span></div>
        )}
        {missing && <div className="callout callout--muted">A {params.get('skill')} test is not available yet. Try a related skill below.</div>}
        <div className="tabs" role="tablist">
          {[['topics', 'Skill tests'], ['history', 'My results'], ['interview', 'Interview prep']].map(([k, l]) => <button key={k} role="tab" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
        </div>

        {tab === 'topics' && <>
          <ErrorBox error={error} onRetry={reload} />
          {loading && !data ? <Spinner /> : (
            <div className="pw-grid pw-grid--3">
              {items.map((t) => {
                const locked = !!t.retakeAvailableAt;
                return (
                  <article key={t.skill} className="pw-card" style={t.skill.toLowerCase() === focus ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 1px var(--accent)' } : undefined}>
                    <div className="row-between"><h2 className="pw-h4">{t.skill}</h2>{t.score !== null && <span className="pw-badge"><Icon name="badge" size={14} />{t.score}/100</span>}</div>
                    <p className="pw-support">{t.questionCount} questions · {t.minutes} min{t.topics.length ? ` · ${t.topics.slice(0, 3).join(', ')}` : ''}</p>
                    {t.score !== null && <div className="bar"><span style={{ width: `${t.score}%` }} /></div>}
                    <span className="pw-label" style={{ fontWeight: 500 }}>{t.attempts ? `${t.attempts} ${t.attempts === 1 ? 'attempt' : 'attempts'}${t.verifiedAt ? ` · verified ${date(t.verifiedAt)}` : ''}` : 'Not attempted yet'}</span>
                    <button className={`pw-btn ${t.score === null ? 'pw-btn--primary' : 'pw-btn--secondary'} pw-btn--block`} disabled={locked}
                      onClick={() => nav(`/candidate/tests/run?skill=${encodeURIComponent(t.skill)}`)}>
                      {locked ? `Retake after ${dateTime(t.retakeAvailableAt)}` : t.score === null ? 'Start test' : 'Retake to improve'}
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </>}

        {tab === 'history' && (
          <div className="pw-card">
            {!history.data?.items.length ? <Empty title="No results yet" text="Finish a test to see your results here." /> : (
              <div className="table-wrap"><table className="table" style={{ minWidth: 560 }}>
                <thead><tr><th>Test</th><th>Score</th><th>Correct</th><th>Percentile</th><th>Date</th><th /></tr></thead>
                <tbody>{historyPaged.items.map((a) => (
                  <tr key={a._id}><td style={{ fontWeight: 600 }}>{a.skill}</td><td>{a.score}/100</td><td>{a.correct}/{a.total}</td><td>{a.percentile}th</td><td className="muted">{date(a.submittedAt)}</td><td><Link to={`/candidate/tests/result/${a._id}`}>View</Link></td></tr>
                ))}</tbody>
              </table></div>
            )}
            <Pager {...historyPaged.pager} />
          </div>
        )}

        {tab === 'interview' && (
          <div className="pw-card stack-4">
            <h2 className="pw-h4">AI mock interview</h2>
            <p className="pw-support">Practise a spoken technical interview and get feedback on your answers. This arrives in Phase 3; for now, use the skill tests to prepare for technical rounds.</p>
            <div><span className="status status--pending">Coming in Phase 3</span></div>
          </div>
        )}
      </div>
    </div>
  );
}
