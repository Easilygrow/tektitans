import { Link, useLocation, useParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { qs } from '../../api/client';
import JobCard from '../../components/JobCard';
import { ErrorBox, Icon, Spinner } from '../../components/ui';
import { date } from '../../utils';
import { testRunUrl } from '../../components/useApply';
import { testTitle, topicsUrl } from './testLinks';

export default function TestResult() {
  const { id } = useParams();
  const loc = useLocation();
  const applyState = loc.state?.apply; // set when this test was taken as part of applying to a job
  const { data, loading, error } = useApi(`/tests/attempts/${id}`);
  const isJobTest = !!data?.attempt.job; // a job's own test: answers stay hidden, no verified badge
  const skill = isJobTest ? null : data?.attempt.skill;
  const jobs = useApi(skill ? `/jobs${qs({ skills: skill, qualifyOnly: 'true', sort: 'match', limit: 3 })}` : null, [skill]);
  if (loading) return <Spinner />;
  if (error) return <div className="pw-container" style={{ padding: 48 }}><ErrorBox error={error} /></div>;
  const a = data.attempt;
  const mins = a.durationTaken !== null ? `${Math.floor(a.durationTaken / 60)}m ${a.durationTaken % 60}s` : '—';
  const accuracy = a.total ? Math.round((a.correct / a.total) * 100) : 0;
  const weakest = [...(a.topicBreakdown || [])].sort((x, y) => x.correct / x.total - y.correct / y.total)[0];

  return (
    <div className="pw-container" style={{ paddingBlock: 'var(--space-12) var(--space-20)' }}>
      <div className="stack-6">
        <div className="page-head"><div><p className="pw-label">{isJobTest ? `Job test: ${a.skill}` : a.topic ? testTitle(a) : `${a.skill} test`} · {date(a.submittedAt)}</p><h1 className="pw-h2">Your result</h1></div><Link className="pw-btn pw-btn--secondary" to={isJobTest ? '/candidate/tests' : topicsUrl(a.skill)}>{isJobTest ? 'Back to practice hub' : `Back to ${a.skill} tests`}</Link></div>
        {applyState?.status === 'applied' && (
          <div className="callout apply-result"><Icon name="check" /><span><strong>Application sent.</strong> Your {isJobTest ? 'job test' : a.skill} score of {a.score} was shared with the employer.</span><Link className="pw-btn pw-btn--secondary pw-btn--sm" to={`/jobs/${applyState.jobId}`}>View job</Link></div>
        )}
        {applyState?.status === 'next' && (
          <div className="callout apply-result"><Icon name="badge" /><span><strong>One more step.</strong> This job also asks for a {applyState.skill} test. Your application is sent when you submit it.</span><Link className="pw-btn pw-btn--primary pw-btn--sm" to={testRunUrl(applyState.skill, applyState.jobId)}>Start {applyState.skill} test</Link></div>
        )}
        {applyState?.status === 'error' && (
          <div className="callout callout--danger apply-result" role="alert"><Icon name="alert" /><span><strong>Your application was not sent.</strong> {applyState.message}</span><Link className="pw-btn pw-btn--secondary pw-btn--sm" to={`/jobs/${applyState.jobId}`}>Back to job</Link></div>
        )}
        {loc.state?.badgeEarned &&<div className="callout"><Icon name="badge" /><span><strong>Verified badge earned.</strong> Your {a.skill} score of {a.score} is now on your profile and used to match you with jobs.</span></div>}
        {isJobTest && ['tab-switch', 'fullscreen-exit'].includes(a.endReason) && (
          <div className="callout callout--muted"><Icon name="alert" /><span><strong>Submitted automatically</strong> because {a.endReason === 'tab-switch' ? 'you switched tabs or apps' : 'you left full screen'}. Answers given up to that point were graded.</span></div>
        )}
        {a.status === 'expired' && <div className="callout callout--muted">Time ran out before submission; answers saved up to that point were graded.</div>}
        <div className="tiles">
          <div className="tile"><span className="pw-label">Score</span><span className="tile__value">{a.score}<span className="pw-label" style={{ fontSize: 15 }}> / 100</span></span></div>
          <div className="tile"><span className="pw-label">Percentile</span><span className="tile__value">{a.percentile}<span className="pw-label" style={{ fontSize: 15 }}>th</span></span></div>
          <div className="tile"><span className="pw-label">Accuracy</span><span className="tile__value">{accuracy}%</span><span className="pw-label" style={{ fontWeight: 500 }}>{a.correct} of {a.total} correct</span></div>
          <div className="tile"><span className="pw-label">Time taken</span><span className="tile__value" style={{ fontSize: 28 }}>{mins}</span><span className="pw-label" style={{ fontWeight: 500 }}>{a.tabSwitches} tab {a.tabSwitches === 1 ? 'switch' : 'switches'}</span></div>
        </div>
        <div className="two-col">
          <div className="main-col">
            <section className="pw-card stack-4">
              <h2 className="pw-h4">Topic-wise strengths</h2>
              {(a.topicBreakdown || []).map((t) => {
                const pct = Math.round((t.correct / t.total) * 100);
                return (
                  <div key={t.topic} className="stack-2">
                    <div className="row-between"><span style={{ fontWeight: 600, fontSize: 15 }}>{t.topic}</span><span className="pw-support">{t.correct}/{t.total}</span></div>
                    <div className="bar"><span style={{ width: `${Math.max(pct, 2)}%`, background: pct < 50 ? 'var(--danger)' : 'var(--accent)' }} /></div>
                  </div>
                );
              })}
              {weakest && weakest.correct < weakest.total && <p className="pw-support">Improve next: <strong>{weakest.topic}</strong>. {isJobTest ? 'Practise it in the practice hub before your next job test.' : a.topic ? 'Review the explanations below, then take the full test for your verified score.' : 'Review the explanations below, then retake to raise your verified score.'}</p>}
            </section>
            {isJobTest ? (
              <section className="pw-card stack-2">
                <h2 className="pw-h4">Answer review</h2>
                <p className="pw-support">This test was set by the employer for this job, so its answers are not shown.</p>
              </section>
            ) : (
            <section className="pw-card stack-6">
              <h2 className="pw-h4">Answer review</h2>
              {data.review.map((r, i) => (
                <div key={i} className="stack-2">
                  <strong style={{ fontSize: 16 }}>{i + 1}. {r.text}</strong>
                  {r.options.map((o, k) => (
                    <div key={k} className={`option ${k === r.correctIndex ? 'is-correct' : k === r.yourAnswer ? 'is-wrong' : ''}`} style={{ cursor: 'default' }}>
                      <span style={{ width: 18, flexShrink: 0, fontWeight: 700 }}>{k === r.correctIndex ? <Icon name="check" size={18} label="Correct answer" /> : k === r.yourAnswer ? <Icon name="close" size={18} label="Your answer" /> : null}</span><span>{o}</span>
                    </div>
                  ))}
                  {r.yourAnswer === -1 && <span className="pw-label">Not answered</span>}
                  {r.explanation && <p className="pw-support">{r.explanation}</p>}
                </div>
              ))}
            </section>
            )}
          </div>
          {!isJobTest && <aside className="side-col">
            <section className="stack-4">
              <h2 className="pw-h4">Jobs you now qualify for</h2>
              {jobs.data?.items.length ? jobs.data.items.map((j) => <JobCard key={j._id} job={j} />) : <div className="pw-card"><p className="pw-support">No {a.skill} jobs match your scores yet. <Link to="/jobs">Browse all jobs</Link></p></div>}
            </section>
          </aside>}
        </div>
      </div>
    </div>
  );
}
