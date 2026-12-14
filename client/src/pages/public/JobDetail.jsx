import { useApply } from '../../components/useApply';
import Seo, { SITE_URL } from '../../components/Seo';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { useAuth } from '../../api/auth';
import { CompanyLogo, ErrorBox, Icon, Spinner, Status, useToast } from '../../components/ui';
import { useEffect } from 'react';
import { ago, ctcRange, date, expRange, idFromParam, joiningText, jobPath, modeLabel, stepTrack } from '../../utils';

export const EMPLOYMENT = { 'full-time': 'Full-time', internship: 'Internship', contract: 'Contract', 'part-time': 'Part-time' };

// Google Jobs structured data (schema.org JobPosting) for one job.
const GOOGLE_EMPLOYMENT = { 'full-time': 'FULL_TIME', internship: 'INTERN', contract: 'CONTRACTOR', 'part-time': 'PART_TIME' };
function jobPostingLd(job, url) {
  const list = (a) => (a?.length ? `<ul>${a.map((x) => `<li>${x}</li>`).join('')}</ul>` : '');
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: job.title,
    description: [job.description, list(job.responsibilities), list(job.requirements), job.eligibility].filter(Boolean).join('\n'),
    datePosted: job.createdAt,
    employmentType: GOOGLE_EMPLOYMENT[job.employmentType] || 'FULL_TIME',
    hiringOrganization: { '@type': 'Organization', name: job.company?.name || 'Company', ...(job.company?.website && { sameAs: job.company.website }) },
    identifier: { '@type': 'PropertyValue', name: job.company?.name || 'TekTitans', value: String(job._id) },
    url,
    skills: (job.skills || []).join(', '),
    directApply: job.applyMode !== 'external',
    experienceRequirements: job.experienceMax === 0
      ? 'No experience required'
      : { '@type': 'OccupationalExperienceRequirements', monthsOfExperience: (job.experienceMin || 0) * 12 }
  };
  if (job.deadline) ld.validThrough = job.deadline;
  if (job.workMode === 'remote') {
    ld.jobLocationType = 'TELECOMMUTE';
    ld.applicantLocationRequirements = { '@type': 'Country', name: 'India' };
  }
  if (job.workMode !== 'remote' || (job.location && !/remote/i.test(job.location))) {
    ld.jobLocation = { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: job.location, addressCountry: 'IN' } };
  }
  if (job.ctcMin || job.ctcMax) {
    ld.baseSalary = {
      '@type': 'MonetaryAmount', currency: 'INR',
      value: { '@type': 'QuantitativeValue', minValue: job.ctcMin || job.ctcMax, maxValue: job.ctcMax || job.ctcMin, unitText: 'YEAR' }
    };
  }
  return ld;
}

// Older jobs only have free-text hiring process / eligibility; turn them into lists.
const stepsOf = (job) => (job.selectionSteps?.length ? job.selectionSteps : String(job.hiringProcess || '').split(/→|->|\n|,/).map((s) => s.trim()).filter(Boolean));

function Bullets({ items }) {
  return <ul className="jd-list">{items.map((t, i) => <li key={i}>{t}</li>)}</ul>;
}

const testSkillsOf = (job) => (job.minScores || []).map((m) => m.skill);
export function applyMethodText(job) {
  if (job.applyMode === 'external') return 'On the company website';
  if (job.applyMode === 'test' && job.testQuestions) return `Job test first (${job.testQuestions} questions${job.testCutoff != null ? `, pass mark ${job.testCutoff}%` : ''})`;
  if (job.applyMode === 'test') return `Skill test first (${(job.minScores || []).map((m) => `${m.skill} ${m.score}+`).join(', ')})`;
  return 'Direct apply';
}

function ScoreCard({ job, user, onApplied, id }) {
  const isCandidate = user?.role === 'candidate';
  const app = job.application;
  const mode = job.applyMode;
  const { apply, busy, dialog } = useApply(job, { onApplied });
  const externalBtn = (
    <>
      <button type="button" className="pw-btn pw-btn--primary pw-btn--block" onClick={apply}>Apply on company website<Icon name="external" size={17} /></button>
      <span className="jd-score__hint">Opens {job.company?.name || 'the company'}’s careers page in a new tab.</span>
    </>
  );
  if (!user) {
    return (
      <section className="db-card">
        <h2 className="jd-side-title">Apply for this job</h2>
        {mode === 'external' ? externalBtn : <>
          <p className="db-muted">Log in to see how your verified skill scores match this job{mode === 'test' ? ', take the required test' : ''} and apply.</p>
          <Link className="pw-btn pw-btn--primary pw-btn--block" to="/login" state={{ from: `/jobs/${id}` }}>Log in to apply</Link>
        </>}
      </section>
    );
  }
  if (!isCandidate) {
    return (
      <section className="db-card">
        <h2 className="jd-side-title">How candidates apply</h2>
        <p className="db-muted">{applyMethodText(job)}</p>
        {mode === 'external' && job.applyUrl && <a className="db-more jd-url" href={job.applyUrl} target="_blank" rel="noopener noreferrer">{job.applyUrl}<Icon name="external" size={15} /></a>}
      </section>
    );
  }
  if (app) {
    // The steps this job's poster chose (Applied first); older jobs use Applied → Shortlisted → Interview → Offer.
    const { labels, n, rejected } = stepTrack(app, job);
    return (
      <section className="db-card">
        <div className="row-between"><h2 className="jd-side-title">Your application</h2><Status value={app.status} /></div>
        <ol className={`jd-stages jd-stages--many ${rejected ? 'is-rejected' : ''}`}>
          {[...labels, ...(rejected ? ['Rejected'] : [])].map((s, i) => {
            // Done steps get a tick (green, or red once rejected). After a rejection the steps not reached get a cross, then a final Rejected step.
            const isEnd = rejected && i === labels.length;
            const done = !isEnd && i < n;
            const cls = [done && 'is-on', (i + 1 < n || (rejected && i < labels.length)) && 'is-done', isEnd && 'is-end'].filter(Boolean).join(' ');
            const icon = done ? 'check' : rejected ? 'close' : null;
            return <li key={s + i} className={cls}><span>{icon && <Icon name={icon} size={12} strokeWidth={3} />}</span>{s}</li>;
          })}
        </ol>
        <p className="db-muted" style={{ fontSize: 13 }}>Applied {date(app.createdAt)}</p>
        {app.status === 'interview' && app.interviewAt && <div className="callout"><Icon name="calendar" size={18} />Interview on {new Date(app.interviewAt).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{app.interviewNote ? ` · ${app.interviewNote}` : ''}</div>}
      </section>
    );
  }

  const required = (job.matchBreakdown || []).filter((b) => b.required);
  const main = required[0];
  const gap = required.find((b) => !b.meets); // only skills with an employer minimum have a test to suggest
  const untested = testSkillsOf(job).filter((s) => !required.some((b) => b.skill === s && b.yours != null));
  const value = main ? (main.yours ?? 0) : (job.match ?? 0);
  const ok = main ? main.meets : job.qualifies !== false;
  return (
    <section className="db-card">
      <span className="jd-score__label">{main ? `Your ${main.skill} skill score` : 'Your skill match'}</span>
      <strong className="jd-score__value">{main && main.yours == null ? '—' : `${value}%`}</strong>
      <div className={`jd-score__bar ${ok ? '' : 'is-low'}`}><span style={{ width: `${Math.max(2, value)}%` }} /></div>
      <span className={`jd-score__state ${ok ? 'is-ok' : 'is-low'}`}>
        <Icon name={ok ? 'check' : 'alert'} size={15} />
        {main ? (ok ? `Meets the ${main.required}% cutoff` : main.yours == null ? `Needs a verified ${main.skill} score (${main.required}%+)` : `Below the ${main.required}% cutoff`) : (ok ? 'You can apply' : 'Add the listed skills to match')}
      </span>
      {required.length > 1 && (
        <ul className="jd-score__more">
          {required.slice(1).map((b) => <li key={b.skill}><span>{b.skill}</span><span>{b.yours ?? '—'} / {b.required}+</span><Icon name={b.meets ? 'check' : 'close'} size={14} /></li>)}
        </ul>
      )}
      {mode === 'external' ? externalBtn : <>
        {mode === 'test' && job.testQuestions > 0 && (
          <div className="callout jd-test-note"><Icon name="badge" size={18} /><span>This employer asks you to take a <strong>{job.testQuestions}-question test</strong> ({job.testMinutes || 20} min, in full screen) before applying. Apply opens the test, and your application is sent when you submit it.</span></div>
        )}
        {mode === 'test' && !job.testQuestions && untested.length > 0 && (
          <div className="callout jd-test-note"><Icon name="badge" size={18} /><span>This employer asks for a <strong>{untested.join(' and ')}</strong> {untested.length === 1 ? 'test' : 'tests'} before applying. Apply opens the test, and your application is sent when you submit it.</span></div>
        )}
        <button type="button" className="pw-btn pw-btn--primary pw-btn--block" onClick={apply} disabled={busy}>{busy ? 'Applying…' : 'Apply now'}</button>
        {mode === 'direct' && gap && (
          <Link className="pw-btn pw-btn--secondary pw-btn--block jd-test-btn" to={`/candidate/tests?skill=${encodeURIComponent(gap.skill)}`}>
            <Icon name="badge" size={18} />Take {gap.skill} test <span className="jd-optional">Optional</span>
          </Link>
        )}
        <span className="jd-score__hint">{mode === 'test' && (job.testQuestions || untested.length) ? 'Tests are timed. Find a quiet moment before you start.' : mode === 'direct' && gap ? 'Apply now, or take the test first: a verified score helps employers shortlist you.' : 'One tap. Your profile and verified scores are shared.'}</span>
      </>}
      {isCandidate && (
        <Link className="pw-btn pw-btn--ghost pw-btn--block jd-resume-btn" to={`/candidate/resume?job=${job._id}`}>
          <Icon name="zap" size={18} />Check my resume for this job <span className="jd-optional">Pro</span>
        </Link>
      )}
      {dialog}
    </section>
  );
}

export default function JobDetail() {
  const { id: param } = useParams();
  const id = idFromParam(param); // "/jobs/react-developer-acme-noida-<id>" or an old "/jobs/<id>" link
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const { data, loading, error, reload } = useApi(`/jobs/${id}`);
  // Show the keyword URL in the address bar (and in shared links) once the job is loaded.
  const canonical = data?.job && String(data.job._id) === id ? jobPath(data.job) : null;
  useEffect(() => {
    if (canonical && window.location.pathname !== canonical) nav(canonical + window.location.search, { replace: true });
  }, [canonical, nav]);

  // Opening another job (e.g. from Similar jobs) shows the spinner instead of the previous job while it loads.
  const stale = data && String(data.job?._id) !== id;
  if ((loading && !data) || (stale && !error)) return <Spinner />;
  if (error) return <div className="pw-container" style={{ padding: 'var(--space-12) 0' }}><ErrorBox error={error} /><p style={{ marginTop: 16 }}><Link to="/jobs">Back to jobs</Link></p></div>;
  const job = data.job;
  const similar = data.similar || [];
  const isCandidate = user?.role === 'candidate';
  const steps = stepsOf(job);
  const companyName = job.company?.name || 'Company';

  async function save() {
    if (!user) return nav('/login', { state: { from: `/jobs/${id}` } });
    try { const r = await api(`/jobs/${id}/save`, { method: 'POST' }); toast(r.saved ? 'Job saved' : 'Removed from saved'); reload(); }
    catch (e) { toast(e.message, 'error'); }
  }
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: job.title, text: `${job.title} at ${companyName}`, url });
      else { await navigator.clipboard.writeText(url); toast('Link copied'); }
    } catch { /* share sheet closed */ }
  }

  const overview = [
    ['Type', EMPLOYMENT[job.employmentType] || 'Full-time'],
    ['Experience', expRange(job)],
    ['Salary', ctcRange(job)],
    job.joining && ['Joining', joiningText(job.joining)],
    job.deadline && ['Apply by', date(job.deadline)],
    ['Openings', job.openings],
    ['Apply via', job.applyMode === 'external' ? 'Company website' : job.applyMode === 'test' ? 'Skill test + apply' : 'Direct apply']
  ].filter(Boolean);
  // Shown in the sidebar on desktop and inside the "About the role" card on phones/tablets.
  const companyInfo = (showMoreJobs = true) => (
    <>
      <p className="db-muted">{job.company?.about || [job.company?.industry, job.company?.size && `${job.company.size} employees`, job.company?.city && `based in ${job.company.city}`].filter(Boolean).join(', ') || companyName}</p>
      <div className="row" style={{ gap: 'var(--space-4)' }}>
        {showMoreJobs && job.moreFromCompany > 0 && <Link className="db-more" to={`/jobs?q=${encodeURIComponent(companyName)}`}>View {job.moreFromCompany} more {job.moreFromCompany === 1 ? 'job' : 'jobs'}<Icon name="arrowRight" size={16} /></Link>}
        {job.company?.website && <a className="db-more" href={job.company.website} target="_blank" rel="noopener noreferrer">Website<Icon name="arrowRight" size={16} /></a>}
      </div>
    </>
  );

  return (
    <div className="db-page">
      {/* Unapproved jobs (seen only by their employer or an admin) stay out of search engines. */}
      <Seo type="article" path={jobPath(job)}
        title={`${job.title} at ${companyName}${job.location ? `, ${job.location}` : ''}`}
        desc={`${job.title} at ${companyName}. ${[job.location, expRange(job), ctcRange(job)].filter(Boolean).join(' · ')}. ${job.description || ''}`}
        noindex={job.status !== 'approved'}
        jsonLd={job.status === 'approved' ? jobPostingLd(job, SITE_URL + jobPath(job)) : undefined} />
      <div className="pw-container db-wrap">
        <Link to="/jobs" className="jd-back"><Icon name="arrowLeft" size={18} />Back to jobs</Link>
        {job.status !== 'approved' && <div className="callout callout--muted">This job is <Status value={job.status} /> and is not visible to candidates.</div>}

        {/* ---------- header ---------- */}
        <section className="db-card jd-hero" aria-labelledby="jd-title">
          <CompanyLogo className="jc__logo jd-hero__logo" name={companyName} jobId={job._id} />
          <div className="jd-hero__body">
            <span className="jd-hero__co">{companyName}{job.company?.verification === 'verified' && <span className="jd-verified"><Icon name="badge" size={15} label="Verified employer" /></span>}</span>
            <h1 id="jd-title">{job.title}</h1>
            <ul className="jc__meta jd-hero__meta">
              <li><Icon name="mapPin" size={16} />{job.location}</li>
              <li><Icon name="monitor" size={16} />{modeLabel[job.workMode]}</li>
              <li><Icon name="briefcase" size={16} />{expRange(job)}</li>
              <li><Icon name="rupee" size={16} />{ctcRange(job)}</li>
              <li><Icon name="clock" size={16} />{ago(job.createdAt)}</li>
            </ul>
            <div className="jc__tags">
              {job.skills.map((s) => <span key={s} className="pill jd-skill">{s}</span>)}
              <span className="pill">{job.openings} {job.openings === 1 ? 'opening' : 'openings'}</span>
              <span className="pill">{job.applicants ?? 0} {job.applicants === 1 ? 'applicant' : 'applicants'}</span>
            </div>
          </div>
          <div className="jd-hero__actions">
            {(!user || isCandidate) && <button type="button" className="icon-btn" aria-pressed={!!job.saved} aria-label={job.saved ? 'Unsave job' : 'Save job'} title={job.saved ? 'Saved' : 'Save'} onClick={save}><Icon name="bookmark" size={18} /></button>}
            <button type="button" className="icon-btn" aria-label="Share job" title="Share" onClick={share}><Icon name="share" size={18} /></button>
          </div>
        </section>

        <div className="db-grid jd-grid">
          <div className="db-main">
            {/* ---------- description ---------- */}
            <section className="db-card jd-body">
              <div className="jd-sec"><h2>About the role</h2><p className="prose">{job.description}</p></div>
              {job.responsibilities?.length > 0 && <div className="jd-sec"><h2>What you’ll do</h2><Bullets items={job.responsibilities} /></div>}
              {(job.requirements?.length > 0 || job.eligibility) && (
                <div className="jd-sec"><h2>What we’re looking for</h2>
                  {job.requirements?.length > 0 ? <Bullets items={job.requirements} /> : <p className="prose">{job.eligibility}</p>}
                  {job.requirements?.length > 0 && job.eligibility && <p className="jd-elig"><strong>Eligibility:</strong> {job.eligibility}</p>}
                </div>
              )}
              {/* jd-sec--mobile blocks show here on phones/tablets; desktop shows them in the sidebar (switched in CSS). */}
              <div className="jd-sec jd-sec--mobile"><h2>Job overview</h2>
                <dl className="jd-overview">{overview.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
              </div>
              {steps.length > 0 && (
                <div className="jd-sec"><h2>Selection process</h2>
                  <ol className="jd-steps">{steps.map((s, i) => <li key={i} className={i === 0 ? 'is-first' : ''}><span>{i + 1}. {s}</span>{i < steps.length - 1 && <Icon name="arrowRight" size={16} />}</li>)}</ol>
                </div>
              )}
              {job.perks?.length > 0 && <div className="jd-sec"><h2>Perks</h2><Bullets items={job.perks} /></div>}
              <div className="jd-sec jd-sec--mobile"><h2>About the company</h2>{companyInfo(false)}</div>
            </section>

            {/* ---------- similar ---------- */}
            {similar.length > 0 && (
              <section className="db-card jd-similar-card" aria-labelledby="sim-h">
                <div className="row-between"><h2 id="sim-h" className="jd-side-title">Similar jobs</h2><Link className="db-more" to={`/jobs?skills=${encodeURIComponent(job.skills[0] || '')}`}>View all<Icon name="arrowRight" size={16} /></Link></div>
                <div className="jd-similar">
                  {similar.map((s) => {
                    const gap = s.matchBreakdown?.find((b) => !b.meets && b.required);
                    return (
                      <Link key={s._id} to={jobPath(s)} className="jd-sim">
                        <span className="jd-sim__co">{s.company?.name}</span>
                        <strong>{s.title}</strong>
                        <span className="jd-sim__meta">{s.location} · {ctcRange(s)}</span>
                        {/* Phones/tablets: full details (switched in CSS). */}
                        <div className="jd-sim__full">
                          <ul className="jc__meta">
                            <li><Icon name="mapPin" size={15} />{s.location}</li>
                            {s.workMode && <li><Icon name="monitor" size={15} />{modeLabel[s.workMode]}</li>}
                            <li><Icon name="briefcase" size={15} />{expRange(s)}</li>
                            <li><Icon name="rupee" size={15} />{ctcRange(s)}</li>
                            {s.createdAt && <li><Icon name="clock" size={15} />{ago(s.createdAt)}</li>}
                          </ul>
                          <div className="jc__tags">
                            {(s.skills || []).map((k) => <span key={k} className="pill jd-skill">{k}</span>)}
                            {s.openings != null && <span className="pill">{s.openings} {s.openings === 1 ? 'opening' : 'openings'}</span>}
                            <span className="pill">{s.applicants ?? 0} {s.applicants === 1 ? 'applicant' : 'applicants'}</span>
                          </div>
                        </div>
                        {isCandidate && s.qualifies != null && (
                          <span className={`jd-sim__state ${s.qualifies ? 'is-ok' : 'is-low'}`}><Icon name={s.qualifies ? 'check' : 'shield'} size={14} />{s.qualifies ? 'You qualify' : gap ? `${gap.skill} test recommended` : 'Partial match'}</span>
                        )}
                        {/* The whole card is the link; this only looks like a button (a link cannot hold another link). */}
                        <span className="pw-btn pw-btn--secondary pw-btn--sm job-actions__secondary jd-sim__btn" aria-hidden="true">View details<Icon name="arrowRight" size={16} /></span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}
          </div>

          <aside className="db-side">
            <div className="jd-apply"><ScoreCard job={job} user={user} onApplied={reload} id={id} /></div>

            <section className="db-card jd-desktop-card" aria-labelledby="ov-h">
              <h2 id="ov-h" className="jd-side-title">Job overview</h2>
              <dl className="jd-overview">{overview.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            </section>

            <section className="db-card jd-desktop-card" aria-labelledby="co-h">
              <h2 id="co-h" className="jd-side-title">About the company</h2>
              {companyInfo()}
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
