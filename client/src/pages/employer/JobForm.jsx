import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import BuyJobPosts from '../../components/BuyJobPosts';
import { api } from '../../api/client';
import { useApi } from '../../api/hooks';
import JobCard from '../../components/JobCard';
import SkillPicker, { hasSkill } from '../../components/SkillPicker';
import AiJobTest, { MAX_AI_SKILLS, emptyAiTest } from '../../components/AiJobTest';
import { ErrorBox, Icon, Spinner, useToast } from '../../components/ui';
import { DEFAULT_SELECTION, SELECTION_STEPS, joiningDays, joiningText } from '../../utils';

// Keeps ticked steps in the list's order (custom steps from older jobs go last).
const orderSteps = (list) => [...list].sort((a, b) => (SELECTION_STEPS.indexOf(a) + 1 || 99) - (SELECTION_STEPS.indexOf(b) + 1 || 99));
import { useAuth } from '../../api/auth';
import { isPlanActive, subscriptionOf } from '../../components/Layouts';

const EMPTY = {
  title: '', description: '', skills: [], location: '', workMode: 'onsite', ctcMin: '', ctcMax: '', experienceMin: 0, experienceMax: 1,
  openings: 1, deadline: '', eligibility: '', hiringProcess: '', screening: 'none', minScores: [], applyMode: 'direct', applyUrl: '', aiTest: emptyAiTest(), testCutoff: 60, testMinutes: 20, testAutoReject: false,
  employmentType: 'full-time', joining: '', responsibilities: '', requirements: '', perks: '', selectionSteps: DEFAULT_SELECTION, rejectStep: true
};
// These lists are edited as one-item-per-line text; the server splits them. The selection process is a checkbox list.
const LISTS = [
  ['responsibilities', 'What you’ll do', 'Build and test REST APIs in Spring Boot\nWrite efficient SQL queries\nFix bugs and take part in code reviews'],
  ['requirements', 'What we’re looking for', 'Strong Java and OOP fundamentals\nBasic SQL and Git'],
  ['perks', 'Perks', 'Health insurance and laptop provided\n2 days a week from office']
];
const EMPLOYMENT = [['full-time', 'Full-time'], ['internship', 'Internship'], ['contract', 'Contract'], ['part-time', 'Part-time']];
const APPLY_METHODS = [
  ['direct', 'check', 'Direct apply', 'One click. The application is sent straight away.'],
  ['test', 'badge', 'Skill test first', 'Apply opens a timed test. The application is sent when they submit.'],
  ['external', 'external', 'Company website', 'Apply opens your own careers page in a new tab.']
];
// The job test is part of every company plan (free trial included).
const TEST_PLAN_TIP = 'Choose a plan to use the job test';
// Eligibility is one of these (no overlaps), or Others with the employer's own text (older jobs' free text shows there too).
const ELIGIBILITY = ['Any graduate', 'Any post graduate', 'B.Tech / B.E.', 'M.Tech / M.E.', 'BCA', 'MCA', 'B.Sc', 'M.Sc', 'B.Com', 'BBA', 'MBA / PGDM', 'Diploma', '12th pass'];
const OTHER = '__other';
const lines = (a) => (Array.isArray(a) ? a.join('\n') : a || '');
const toLakh = (v) => (v === '' || v === null || v === undefined ? '' : String(v / 100000));
const fromLakh = (v) => (v === '' ? '' : Math.round(Number(v) * 100000));

export default function JobForm({ admin = false }) {
  const { user } = useAuth();
  // Any company plan (free trial included) unlocks the job test; the super admin can always use it.
  const testAllowed = admin || isPlanActive(subscriptionOf(user));
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const base = admin ? '/admin/jobs' : '/employer/jobs';
  const existing = useApi(id ? `/employer/jobs/${id}` : null);
  const meta = useApi('/meta/skills');
  const [f, setF] = useState(id ? null : EMPTY);
  const [skillInput, setSkillInput] = useState('');
  const [othersOpen, setOthersOpen] = useState(false);
  // Only skills the super admin has verified. One entry per skill, ignoring case.
  const skillSuggestions = useMemo(() => {
    const seen = new Map();
    (meta.data?.verifiedSkills || [])
      .forEach((s) => { const k = String(s).trim().toLowerCase(); if (k && !seen.has(k)) seen.set(k, String(s).trim()); });
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }, [meta.data]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(null);
  const [eligOther, setEligOther] = useState(false);
  // AI writing depends on the company plan (the super admin can always use it). aiUsed: this form used it, so the job counts.
  const quota = useApi(admin || id ? null : '/employer/job-quota'); // new job: are job posts left on the plan?
  const noPosts = !!(quota.data?.active && !quota.data.left);
  const aiAccess = useApi(admin ? null : `/job-ai/access${id ? `?job=${id}` : ''}`);
  const [aiUsed, setAiUsed] = useState(false);

  useEffect(() => {
    if (existing.data) {
      const j = existing.data.job;
      setF({
        ...EMPTY, ...j,
        ctcMin: toLakh(j.ctcMin), ctcMax: toLakh(j.ctcMax),
        deadline: j.deadline ? j.deadline.slice(0, 10) : '',
        minScores: j.minScores?.length ? j.minScores : [],
        joining: joiningDays(j.joining),
        // Older free text that is not a number of days ("2-3 weeks") is kept until the poster enters days.
        joiningRaw: joiningDays(j.joining) === '' ? j.joining || '' : '',
        responsibilities: lines(j.responsibilities), requirements: lines(j.requirements), perks: lines(j.perks),
        // Older jobs kept the process as "A → B → C" text.
        rejectStep: true, // Reject is always available
        selectionSteps: j.selectionSteps?.length ? j.selectionSteps : String(j.hiringProcess || '').split(/→|->|,/).map((x) => x.trim()).filter(Boolean),
        screening: j.screening || 'none',
        // Older jobs have no applyMode: a "screening test" meant test before applying.
        applyMode: j.applyMode || (j.screening === 'test' && j.minScores?.length ? 'test' : 'direct'),
        applyUrl: j.applyUrl || '',
        // Older jobs used questions picked from the bank; they switch to an AI test when edited.
        aiTest: j.aiTest?.skills?.length ? { skills: j.aiTest.skills, level: j.aiTest.level || 'mixed', perSkill: j.aiTest.perSkill || 10 } : emptyAiTest(j.skills || []),
        aiStatus: j.aiTest?.skills?.length ? j.aiTest.status : null,
        testCutoff: j.testCutoff ?? 60,
        testMinutes: j.testMinutes ?? 20,
        testAutoReject: !!j.testAutoReject
      });
    }
  }, [existing.data]);
  if (!f) return existing.error ? <ErrorBox error={existing.error} /> : <Spinner />;

  // Others: picked by the employer, or an older job's text that is not in the list.
  const otherElig = eligOther || (!!f.eligibility && !ELIGIBILITY.includes(f.eligibility));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  function closeOthers() {
    setOthersOpen(false); setSkillInput('');
    setTimeout(() => document.getElementById('j-skill')?.focus(), 0);
  }
  function addOtherSkills() {
    const next = [...f.skills];
    skillInput.split(',').map((s) => s.trim().slice(0, 40)).filter(Boolean).forEach((s) => { if (!hasSkill(next, s) && next.length < 15) next.push(s); });
    if (skillInput.split(',').filter((s) => s.trim()).length + f.skills.length > 15) toast('A job can have up to 15 skills', 'error');
    setF((p) => ({ ...p, skills: next }));
    closeOthers();
  }
  // AI writes one field from the details above it. The employer can edit the text, or press again for a new version.
  const aiLocked = !admin && aiAccess.data && !aiAccess.data.allowed;
  async function aiWrite(field) {
    if (aiLocked) { toast(aiAccess.data.reason === 'limit' ? (aiAccess.data.promo ? `Your promo plan includes AI writing on ${aiAccess.data.limit} job posts, and all are used. Choose a paid plan to keep using it.` : `Your plan includes AI writing on ${aiAccess.data.limit} job posts, and all are used. Upgrade your plan for more.`) : 'AI writing is for 6 months, 1 year and promo code plans. Upgrade your plan to use it.', 'error'); return; }
    if (!f.title.trim()) { toast('Enter the job title first, then AI can write this', 'error'); document.getElementById('j-title')?.focus(); return; }
    setAiBusy(field);
    try {
      const job = {
        title: f.title, skills: f.skills, eligibility: f.eligibility, experienceMin: f.experienceMin, experienceMax: f.experienceMax,
        employmentType: f.employmentType, workMode: f.workMode, location: f.location, ctcMin: fromLakh(f.ctcMin), ctcMax: fromLakh(f.ctcMax),
        joining: f.joining !== '' ? joiningText(f.joining) : f.joiningRaw, description: f.description, responsibilities: f.responsibilities, requirements: f.requirements, perks: f.perks,
        companyName: admin ? 'TekTitans' : user?.company?.name
      };
      const { text } = await api('/job-ai/generate', { method: 'POST', body: { field, job, jobId: id } });
      setF((p) => ({ ...p, [field]: text }));
      setAiUsed(true);
      toast('AI wrote this. Check it and edit as you need.');
    } catch (err) { toast(err.message || 'AI could not write this. Try again.', 'error'); } finally { setAiBusy(null); }
  }
  const aiBtn = (field) => (
    <button type="button" className={`ai-gen ${aiLocked ? 'is-locked' : ''}`} onClick={() => aiWrite(field)} disabled={!!aiBusy}
      title={aiLocked ? 'Upgrade your plan to use AI writing' : 'Write with AI, using the details above'} aria-label={`Write ${field === 'description' ? 'description' : 'this field'} with AI`}>
      {aiBusy === field ? <span className="ai-gen__spin" aria-hidden="true" /> : <Icon name={aiLocked ? 'star' : 'sparkle'} size={15} />}
      <span>{aiBusy === field ? 'Writing…' : aiLocked ? 'AI: upgrade plan' : f[field]?.trim() ? 'Rewrite with AI' : 'Generate with AI'}</span>
    </button>
  );
  const setMin = (i, k, v) => setF({ ...f, minScores: f.minScores.map((m, j) => (j === i ? { ...m, [k]: v } : m)) });

  async function submit(e) {
    e.preventDefault(); setError(null);
    const eMin = Number(f.experienceMin || 0); const eMax = f.experienceMax === '' ? eMin : Number(f.experienceMax);
    if (!Number.isInteger(eMin) || !Number.isInteger(eMax) || eMin < 0 || eMax > 50) { setError(new Error('Enter experience in whole years, from 0 to 50')); window.scrollTo(0, 0); return; }
    if (eMin > eMax) { setError(new Error('Experience from cannot be more than experience to')); window.scrollTo(0, 0); return; }
    if (f.applyMode === 'test' && !testAllowed) { setError(new Error('Choose a plan to use the job test, or pick another way to apply.')); window.scrollTo(0, 0); return; }
    if (f.applyMode === 'test') {
      const mins = Number(f.testMinutes);
      if (!Number.isInteger(mins) || mins < 1 || mins > 180) { setError(new Error('Set the test time in whole minutes, from 1 to 180')); window.scrollTo(0, 0); return; }
      if (!f.aiTest.skills.length) { setError(new Error('Job test: choose at least one skill')); window.scrollTo(0, 0); return; }
      if (f.aiTest.skills.length * f.aiTest.perSkill > 60) { setError(new Error('Job test: at most 60 questions in all. Choose fewer skills or fewer questions per skill.')); window.scrollTo(0, 0); return; }
    }
    setBusy(true);
    try {
      const isTestMode = f.applyMode === 'test';
      const body = {
        ...f,
        joining: f.joining !== '' ? joiningText(f.joining) : f.joiningRaw || '', joiningRaw: undefined,
        ctcMin: fromLakh(f.ctcMin), ctcMax: fromLakh(f.ctcMax),
        minScores: f.applyMode !== 'direct' ? [] : f.minScores.filter((m) => m.skill).map((m) => ({ skill: m.skill, score: Number(m.score) })),
        applyUrl: f.applyMode === 'external' ? f.applyUrl.trim() : '',
        aiTest: isTestMode ? f.aiTest : undefined,
        testBlocks: undefined, aiStatus: undefined,
        testCutoff: isTestMode ? f.testCutoff : '',
        testMinutes: isTestMode ? Number(f.testMinutes) : '',
        testAutoReject: isTestMode && f.testAutoReject,
        aiWritten: aiUsed || undefined
      };
      delete body.screening; // the server derives it from applyMode
      ['_id', 'company', 'postedBy', 'status', 'createdAt', 'updatedAt', '__v', 'views', 'spamFlag', 'reviewNote', 'aiWrittenAt'].forEach((k) => delete body[k]);
      const { job } = id ? await api(`/employer/jobs/${id}`, { method: 'PUT', body }) : await api(base, { method: 'POST', body });
      toast(job.status === 'approved' ? (id ? 'Job updated' : 'Job posted. It is now live.') : 'Job saved. It goes live after admin review.');
      nav(admin ? '/admin/jobs' : '/employer/jobs');
    } catch (err) { setError(err); window.scrollTo(0, 0); } finally { setBusy(false); }
  }

  const preview = {
    _id: 'preview', title: f.title || 'Job title', location: f.location || 'Location', workMode: f.workMode, skills: f.skills,
    ctcMin: fromLakh(f.ctcMin), ctcMax: fromLakh(f.ctcMax), experienceMin: f.experienceMin === '' ? 0 : Number(f.experienceMin), experienceMax: f.experienceMax === '' ? Number(f.experienceMin || 0) : Number(f.experienceMax),
    minScores: f.applyMode !== 'direct' ? [] : f.minScores.filter((m) => m.skill), company: { name: admin ? 'TekTitans' : 'Your company' }, createdAt: new Date().toISOString(),
    applyMode: f.applyMode, applyUrl: f.applyUrl
  };
  const isTest = f.applyMode === 'test';

  return (
    <>
      <div className="page-head"><div><h1 className="pw-h2">{id ? 'Edit job' : 'Post a job'}</h1><p className="pw-support">{admin ? 'Posted as TekTitans. The job goes live straight away, without review.' : 'Jobs go live as soon as you post them.'}</p></div></div>
      <ErrorBox error={error} />
      {noPosts && <div className="callout callout--danger job-quota"><span><strong>All {quota.data.limit} job {quota.data.limit === 1 ? 'post' : 'posts'} on your plan are used.</strong> Buy more job posts or upgrade your plan to post this job. Posted jobs cannot be deleted; make old ones inactive from Jobs.</span><span className="pw-actions"><BuyJobPosts quota={quota.data} onDone={() => quota.reload()} /><Link className="pw-btn pw-btn--secondary pw-btn--sm" to="/plans">Upgrade plan</Link></span></div>}
      {quota.data?.active && !noPosts && <p className="pw-support" style={{ fontSize: 14 }}>Job posts: {quota.data.used} of {quota.data.limit} used on your plan. A posted job cannot be deleted, only made inactive.</p>}
      <form className="two-col" onSubmit={submit}>
        <div className="main-col">
          <section className="pw-card stack-6">
            <h2 className="pw-h4">Job details</h2>
            <div className="field"><label htmlFor="j-title">Job title</label><input id="j-title" className="input" required value={f.title} onChange={set('title')} placeholder="e.g. Java Developer" /></div>
            <div className="form-grid form-grid--skills">
              <div className="field">
                <label htmlFor="j-skill">Skills<span className="req" aria-hidden="true">*</span></label>
                <SkillPicker id="j-skill" value={f.skills} suggestions={skillSuggestions} max={15} onChange={(skills) => setF((p) => ({ ...p, skills }))}
                  onOthers={() => { setOthersOpen(true); setTimeout(() => document.getElementById('j-other')?.focus(), 0); }} />
              </div>
              <div className="field">
                <label htmlFor="j-elig">Eligibility</label>
                <select id="j-elig" className="select" value={otherElig ? OTHER : f.eligibility || ''}
                  onChange={(e) => { const v = e.target.value; setEligOther(v === OTHER); setF((p) => ({ ...p, eligibility: v === OTHER ? (otherElig ? p.eligibility : '') : v })); if (v === OTHER) setTimeout(() => document.getElementById('j-elig-other')?.focus(), 0); }}>
                  <option value="">Select qualification</option>
                  {ELIGIBILITY.map((v) => <option key={v} value={v}>{v}</option>)}
                  <option value={OTHER}>Others</option>
                </select>
                {otherElig && <input id="j-elig-other" className="input" aria-label="Other eligibility" value={f.eligibility} maxLength={120}
                  onChange={(e) => { setEligOther(true); setF((p) => ({ ...p, eligibility: e.target.value })); }} placeholder="e.g. B.Tech CSE, 2025–2026 batch" />}
              </div>
            </div>
            {othersOpen && (
              <div className="field cp-others">
                <div className="row-between">
                  <label htmlFor="j-other">Add other skills</label>
                  <button type="button" className="cp-close" aria-label="Close other skills" title="Close" onClick={closeOthers}><Icon name="close" size={18} /></button>
                </div>
                <div className="cp-others__row">
                  <input id="j-other" className="input" value={skillInput} onChange={(e) => setSkillInput(e.target.value.slice(0, 60))} placeholder="Enter a skill (e.g. Kafka, Figma) and press Enter" aria-describedby="j-other-hint"
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOtherSkills(); } else if (e.key === 'Escape') closeOthers(); }} />
                  <button type="button" className="pw-btn pw-btn--secondary cp-soft-btn" onClick={addOtherSkills} disabled={!skillInput.trim()}><Icon name="plus" size={16} />Add</button>
                </div>
                <span className="hint" id="j-other-hint">Press Enter to add. Separate several skills with commas.</span>
              </div>
            )}
            <div className="form-grid">
              <div className="field"><label htmlFor="j-cmin">CTC min (LPA)</label><input id="j-cmin" className="input" inputMode="decimal" value={f.ctcMin} onChange={set('ctcMin')} placeholder="3.5" /></div>
              <div className="field"><label htmlFor="j-cmax">CTC max (LPA)</label><input id="j-cmax" className="input" inputMode="decimal" value={f.ctcMax} onChange={set('ctcMax')} placeholder="5" /></div>
              <div className="field"><label htmlFor="j-loc">Location</label><input id="j-loc" className="input" required value={f.location} onChange={set('location')} placeholder="Pune" /></div>
              <div className="field"><label htmlFor="j-mode">Work mode</label><select id="j-mode" className="select" value={f.workMode} onChange={set('workMode')}><option value="onsite">On-site</option><option value="hybrid">Hybrid</option><option value="remote">Remote</option></select></div>
              <div className="field"><label htmlFor="j-emin">Experience from (yrs)</label><input id="j-emin" className="input" type="number" inputMode="numeric" min={0} max={50} step={1} value={f.experienceMin} onChange={set('experienceMin')} placeholder="0" /></div>
              <div className="field"><label htmlFor="j-emax">Experience to (yrs)</label><input id="j-emax" className="input" type="number" inputMode="numeric" min={0} max={50} step={1} value={f.experienceMax} onChange={set('experienceMax')} placeholder="1" /></div>
              <div className="field"><label htmlFor="j-open">Openings</label><input id="j-open" className="input" type="number" min="1" value={f.openings} onChange={set('openings')} /></div>
              <div className="field"><label htmlFor="j-dl">Apply by</label><input id="j-dl" className="input" type="date" value={f.deadline} onChange={set('deadline')} min={new Date().toISOString().slice(0, 10)} /></div>
            </div>
            <div className="field"><div className="row-between"><label htmlFor="j-desc">Description</label>{aiBtn('description')}</div><textarea id="j-desc" className="textarea" required value={f.description} onChange={set('description')} style={{ minHeight: 180 }} />
              {!admin && aiAccess.data && (aiAccess.data.limit === null ? null : aiAccess.data.allowed
                ? <span className="hint">AI writing: {aiAccess.data.used} of {aiAccess.data.limit} job posts used on your plan.</span>
                : <span className="hint">{aiAccess.data.reason === 'limit' ? `AI writing: all ${aiAccess.data.limit} job posts on your ${aiAccess.data.promo ? 'promo plan are used. Choose a paid plan to keep using it' : 'plan are used'}.` : 'AI writing is for 6 months, 1 year and promo code plans.'} <Link to="/plans">Upgrade plan</Link></span>)}
            </div>
          </section>

          <section className="pw-card stack-6">
            <div className="stack-2"><h2 className="pw-h4">Role details</h2><p className="pw-support">Shown on the job page. Write one item per line.</p></div>
            <div className="form-grid">
              <div className="field"><label htmlFor="j-type">Employment type</label><select id="j-type" className="select" value={f.employmentType} onChange={set('employmentType')}>{EMPLOYMENT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
              <div className="field"><label htmlFor="j-join">Joining</label>
                <div className="input-suffix">
                  <input id="j-join" className="input" type="number" inputMode="numeric" min={0} max={365} step={1} value={f.joining}
                    onChange={(e) => setF({ ...f, joining: e.target.value.replace(/\D/g, '').slice(0, 3) })} placeholder={f.joiningRaw ? f.joiningRaw : 'e.g. 30'} aria-describedby="j-join-hint" />
                  <span className="input-suffix__text" aria-hidden="true">days</span>
                </div>
                <span className="hint" id="j-join-hint">Days to join after the offer. 0 means immediate.</span>
              </div>
            </div>
            {LISTS.map(([k, label, ph]) => (
              <div key={k} className="field">
                <div className="row-between"><label htmlFor={`j-${k}`}>{label}</label>{aiBtn(k)}</div>
                <textarea id={`j-${k}`} className="textarea" style={{ minHeight: 104 }} value={f[k]} onChange={set(k)} placeholder={ph} />
              </div>
            ))}
            <fieldset className="sel-steps">
              <legend>Selection process</legend>
              <span className="hint">Tick the steps of your hiring process. Candidates see these steps on their application, and you move them through these steps from Applicants. Rejected is always available, at any step.</span>
              <div className="sel-steps__grid">
                {/* Steps of older jobs that are not in the list stay available so they are not lost. */}
                {[...SELECTION_STEPS, ...f.selectionSteps.filter((s) => !SELECTION_STEPS.includes(s))].map((s) => {
                  const on = f.selectionSteps.includes(s);
                  return (
                    <label key={s} className={`sel-step ${on ? 'is-on' : ''}`}>
                      <input type="checkbox" checked={on} onChange={() => setF({ ...f, selectionSteps: on ? f.selectionSteps.filter((x) => x !== s) : orderSteps([...f.selectionSteps, s]) })} />
                      <span>{s}</span>
                    </label>
                  );
                })}
                <label className="sel-step sel-step--reject is-on" title="Always available">
                  <input type="checkbox" checked readOnly disabled />
                  <span>Reject</span>
                </label>
              </div>
              {f.selectionSteps.length > 0 && <p className="sel-steps__flow"><strong>Applied</strong>{f.selectionSteps.map((s) => <span key={s}> → {s}</span>)}<span className="sel-steps__rej"> · or Rejected at any step</span></p>}
            </fieldset>
          </section>

          <section className="pw-card stack-6">
            <div className="stack-2"><h2 className="pw-h4">How candidates apply</h2><p className="pw-support">Choose what happens when a candidate clicks Apply.</p></div>
            <div className="apply-methods" role="radiogroup" aria-label="How candidates apply">
              {APPLY_METHODS.map(([v, icon, l, d]) => {
                const locked = v === 'test' && !testAllowed;
                return (
                <label key={v} className={`apply-method ${f.applyMode === v ? 'is-active' : ''} ${locked ? 'is-locked' : ''}`} data-tip={locked ? TEST_PLAN_TIP : undefined} tabIndex={locked ? 0 : undefined}>
                  <input type="radio" name="applyMode" value={v} checked={f.applyMode === v} disabled={locked} aria-describedby={locked ? 'test-plan-note' : undefined}
                    onChange={() => setF({ ...f, applyMode: v, aiTest: v === 'test' && !f.aiTest.skills.length ? emptyAiTest(f.skills) : f.aiTest })} />
                  <span className="apply-method__icon"><Icon name={icon} size={20} /></span>
                  <strong>{l}{locked && <span className="plan-lock"><Icon name="star" size={13} />Plan needed</span>}</strong><span id={locked ? 'test-plan-note' : undefined}>{locked ? TEST_PLAN_TIP + '.' : d}</span>
                </label>
                );
              })}
            </div>
            {f.applyMode === 'external' && (
              <div className="field">
                <label htmlFor="j-url">Application link<span className="req" aria-hidden="true">*</span></label>
                <input id="j-url" className="input" type="url" required value={f.applyUrl} onChange={set('applyUrl')} placeholder="https://careers.yourcompany.com/jobs/123" maxLength={500} />
                <span className="hint">Candidates are sent to this page in a new tab. Applications made there are not tracked here.</span>
              </div>
            )}
            {isTest && (
              <div className="stack-4">
                <div className="stack-2">
                  <strong style={{ fontSize: 15 }}>Job test</strong>
                  <p className="pw-support" style={{ fontSize: 14 }}>Choose up to {MAX_AI_SKILLS} skills. After you save, AI writes the questions, just like the candidate skill tests. Candidates take them as one timed test; the application is sent when they submit.</p>
                </div>
                <AiJobTest value={f.aiTest} onChange={(aiTest) => setF((p) => ({ ...p, aiTest }))} status={f.aiStatus}
                  suggestions={[...new Set([...f.skills, ...(meta.data?.testSkills || [])])]}
                  cutoff={f.testCutoff} onCutoff={(testCutoff) => setF((p) => ({ ...p, testCutoff }))}
                  minutes={f.testMinutes} onMinutes={(testMinutes) => setF((p) => ({ ...p, testMinutes }))}
                  autoReject={f.testAutoReject} onAutoReject={(testAutoReject) => setF((p) => ({ ...p, testAutoReject }))} />
              </div>
            )}
            {f.applyMode === 'direct' && (
              <div className="stack-4">
                <div className="stack-2">
                  <strong style={{ fontSize: 15 }}>Minimum scores (optional)</strong>
                  <p className="pw-support" style={{ fontSize: 14 }}>Anyone can apply. Applicants below these scores are highlighted, and you can filter them out on the applicants page.</p>
                </div>
                {f.minScores.map((m, i) => (
                  <div key={i} className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}>
                    <div className="field" style={{ flex: 2 }}><label htmlFor={`ms-s-${i}`}>Skill</label>
                      <select id={`ms-s-${i}`} className="select" value={m.skill} onChange={(e) => setMin(i, 'skill', e.target.value)}>
                        <option value="">Choose a tested skill</option>{(meta.data?.testSkills || []).map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div className="field" style={{ flex: 1 }}><label htmlFor={`ms-v-${i}`}>{isTest ? 'Cutoff' : 'Min score'}</label><input id={`ms-v-${i}`} className="input" type="number" min="0" max="100" value={m.score} onChange={(e) => setMin(i, 'score', e.target.value)} /></div>
                    <button type="button" className="icon-btn" aria-label="Remove" onClick={() => setF({ ...f, minScores: f.minScores.filter((_, j) => j !== i) })} disabled={isTest && f.minScores.length === 1}><Icon name="trash" size={18} /></button>
                  </div>
                ))}
                <div><button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => setF({ ...f, minScores: [...f.minScores, { skill: '', score: 60 }] })}><Icon name="plus" size={16} />{isTest ? 'Add test' : 'Add skill'}</button></div>
              </div>
            )}
          </section>

          <div className="pw-actions"><button className="pw-btn pw-btn--primary pw-btn--lg" disabled={busy || noPosts}>{busy ? 'Saving…' : id ? 'Save changes' : 'Post job'}</button><button type="button" className="pw-btn pw-btn--ghost pw-btn--lg" onClick={() => nav(-1)}>Cancel</button></div>
        </div>
        <aside className="side-col" style={{ position: 'sticky', top: 24 }}>
          <p className="pw-label">Live preview</p>
          <div style={{ pointerEvents: 'none' }}><JobCard job={preview} /></div>
        </aside>
      </form>
    </>
  );
}
