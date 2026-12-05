import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useApi } from '../../api/hooks';
import JobCard from '../../components/JobCard';
import SkillPicker, { hasSkill } from '../../components/SkillPicker';
import JobTestBuilder, { blockReady, blocksToBody, blocksToForm, emptyBlock } from '../../components/JobTestBuilder';
import { ErrorBox, Icon, Spinner, useToast } from '../../components/ui';

const EMPTY = {
  title: '', description: '', skills: [], location: '', workMode: 'onsite', ctcMin: '', ctcMax: '', experienceMin: 0, experienceMax: 1,
  openings: 1, deadline: '', eligibility: '', hiringProcess: '', screening: 'none', minScores: [], plan: 'basic', applyMode: 'direct', applyUrl: '', testBlocks: [], testCutoff: 60, testMinutes: 30, testAutoReject: false,
  employmentType: 'full-time', joining: '', responsibilities: '', requirements: '', perks: '', selectionSteps: ''
};
// The four lists are edited as one-item-per-line text; the server splits them.
const LISTS = [
  ['responsibilities', 'What you’ll do', 'Build and test REST APIs in Spring Boot\nWrite efficient SQL queries\nFix bugs and take part in code reviews'],
  ['requirements', 'What we’re looking for', 'Strong Java and OOP fundamentals\nBasic SQL and Git'],
  ['selectionSteps', 'Selection process (one step per line)', 'Java test\nTechnical round\nHR round\nOffer'],
  ['perks', 'Perks', 'Health insurance and laptop provided\n2 days a week from office']
];
const EMPLOYMENT = [['full-time', 'Full-time'], ['internship', 'Internship'], ['contract', 'Contract'], ['part-time', 'Part-time']];
const APPLY_METHODS = [
  ['direct', 'check', 'Direct apply', 'One click. The application is sent straight away.'],
  ['test', 'badge', 'Skill test first', 'Apply opens a timed test. The application is sent when they submit.'],
  ['external', 'external', 'Company website', 'Apply opens your own careers page in a new tab.']
];
// [value, icon, name, price, period, what it adds]. The job test needs a paid plan.
const PLANS = [
  ['basic', 'briefcase', 'Basic', 'Free', '', 'Listed in search. Direct apply or your own website.'],
  ['standard', 'star', 'Standard', '₹499', '/month', 'Higher in search, plus a job test before applying.'],
  ['featured', 'badge', 'Featured', '₹999', '/year', 'Featured placement, plus a job test before applying.']
];
const planAllowsTest = (plan) => plan === 'standard' || plan === 'featured';
const TEST_PLAN_TIP = 'Available on Standard and Featured plans only';
const JOINING = ['Immediate', 'Within 15 days', 'Within 30 days', 'Within 60 days'];
const lines = (a) => (Array.isArray(a) ? a.join('\n') : a || '');
const toLakh = (v) => (v === '' || v === null || v === undefined ? '' : String(v / 100000));
const fromLakh = (v) => (v === '' ? '' : Math.round(Number(v) * 100000));

export default function JobForm({ admin = false }) {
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

  useEffect(() => {
    if (existing.data) {
      const j = existing.data.job;
      setF({
        ...EMPTY, ...j,
        ctcMin: toLakh(j.ctcMin), ctcMax: toLakh(j.ctcMax),
        deadline: j.deadline ? j.deadline.slice(0, 10) : '',
        minScores: j.minScores?.length ? j.minScores : [],
        responsibilities: lines(j.responsibilities), requirements: lines(j.requirements), perks: lines(j.perks),
        // Older jobs kept the process as "A → B → C" text.
        selectionSteps: j.selectionSteps?.length ? lines(j.selectionSteps) : String(j.hiringProcess || '').split(/→|->|,/).map((x) => x.trim()).filter(Boolean).join('\n'),
        screening: j.screening || 'none',
        // Older jobs have no applyMode: a "screening test" meant test before applying.
        applyMode: j.applyMode || (j.screening === 'test' && j.minScores?.length ? 'test' : 'direct'),
        applyUrl: j.applyUrl || '',
        testBlocks: j.testBlocks?.length ? blocksToForm(j.testBlocks) : (j.applyMode === 'test' ? [emptyBlock()] : []),
        testCutoff: j.testCutoff ?? 60,
        testMinutes: j.testMinutes ?? 30,
        testAutoReject: !!j.testAutoReject
      });
    }
  }, [existing.data]);
  if (!f) return existing.error ? <ErrorBox error={existing.error} /> : <Spinner />;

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
  const setMin = (i, k, v) => setF({ ...f, minScores: f.minScores.map((m, j) => (j === i ? { ...m, [k]: v } : m)) });

  async function submit(e) {
    e.preventDefault(); setError(null);
    if (f.applyMode === 'test' && !planAllowsTest(f.plan)) { setError(new Error('The job test is available on Standard and Featured plans only. Choose one of them, or another way to apply.')); window.scrollTo(0, 0); return; }
    if (f.applyMode === 'test') {
      const mins = Number(f.testMinutes);
      if (!Number.isInteger(mins) || mins < 1 || mins > 180) { setError(new Error('Set the test time in whole minutes, from 1 to 180')); window.scrollTo(0, 0); return; }
      const n = f.testBlocks.findIndex((b) => !blockReady(b) || !b.questions.length);
      if (!f.testBlocks.length || n >= 0) {
        const msg = !f.testBlocks.length ? 'Add at least one test' : !blockReady(f.testBlocks[n]) ? `Test ${n + 1}: choose a subject, topic and severity` : `Test ${n + 1}: add at least one question`;
        setError(new Error(msg)); window.scrollTo(0, 0); return;
      }
    }
    setBusy(true);
    try {
      const isTestMode = f.applyMode === 'test';
      const body = {
        ...f,
        ctcMin: fromLakh(f.ctcMin), ctcMax: fromLakh(f.ctcMax),
        minScores: f.applyMode !== 'direct' ? [] : f.minScores.filter((m) => m.skill).map((m) => ({ skill: m.skill, score: Number(m.score) })),
        applyUrl: f.applyMode === 'external' ? f.applyUrl.trim() : '',
        testBlocks: isTestMode ? blocksToBody(f.testBlocks) : [],
        testCutoff: isTestMode ? f.testCutoff : '',
        testMinutes: isTestMode ? Number(f.testMinutes) : '',
        testAutoReject: isTestMode && f.testAutoReject
      };
      delete body.screening; // the server derives it from applyMode
      ['_id', 'company', 'postedBy', 'status', 'createdAt', 'updatedAt', '__v', 'views', 'spamFlag', 'reviewNote'].forEach((k) => delete body[k]);
      const { job } = id ? await api(`/employer/jobs/${id}`, { method: 'PUT', body }) : await api(base, { method: 'POST', body });
      toast(job.status === 'approved' ? (id ? 'Job updated' : 'Job posted. It is now live.') : 'Job saved. It goes live after admin review.');
      nav(admin ? '/admin/jobs' : '/employer/jobs');
    } catch (err) { setError(err); window.scrollTo(0, 0); } finally { setBusy(false); }
  }

  const preview = {
    _id: 'preview', title: f.title || 'Job title', location: f.location || 'Location', workMode: f.workMode, skills: f.skills,
    ctcMin: fromLakh(f.ctcMin), ctcMax: fromLakh(f.ctcMax), experienceMin: Number(f.experienceMin), experienceMax: Number(f.experienceMax),
    minScores: f.applyMode !== 'direct' ? [] : f.minScores.filter((m) => m.skill), company: { name: admin ? 'TekTitans' : 'Your company' }, createdAt: new Date().toISOString(),
    applyMode: f.applyMode, applyUrl: f.applyUrl
  };
  const isTest = f.applyMode === 'test';
  const testAllowed = planAllowsTest(f.plan);
  // Moving to Basic turns off the job test; the picked questions are kept in case the plan changes back.
  function choosePlan(plan) {
    if (!planAllowsTest(plan) && f.applyMode === 'test') { setF({ ...f, plan, applyMode: 'direct' }); toast('Basic does not include the job test, so Direct apply is selected'); }
    else setF({ ...f, plan });
  }

  return (
    <>
      <div className="page-head"><div><h1 className="pw-h2">{id ? 'Edit job' : 'Post a job'}</h1><p className="pw-support">{admin ? 'Posted as TekTitans. The job goes live straight away, without review.' : 'Jobs go live as soon as you post them.'}</p></div></div>
      <ErrorBox error={error} />
      <form className="two-col" onSubmit={submit}>
        <div className="main-col">
          <section className="pw-card stack-6">
            <h2 className="pw-h4">Job details</h2>
            <div className="field"><label htmlFor="j-title">Job title</label><input id="j-title" className="input" required value={f.title} onChange={set('title')} placeholder="e.g. Java Developer — Fresher" /></div>
            <div className="field">
              <label htmlFor="j-skill">Skills<span className="req" aria-hidden="true">*</span></label>
              <SkillPicker id="j-skill" value={f.skills} suggestions={skillSuggestions} max={15} onChange={(skills) => setF((p) => ({ ...p, skills }))}
                onOthers={() => { setOthersOpen(true); setTimeout(() => document.getElementById('j-other')?.focus(), 0); }} />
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
              <div className="field"><label htmlFor="j-emin">Experience from (yrs)</label><select id="j-emin" className="select" value={f.experienceMin} onChange={set('experienceMin')}>{[0, 1, 2].map((n) => <option key={n} value={n}>{n}</option>)}</select></div>
              <div className="field"><label htmlFor="j-emax">Experience to (yrs)</label><select id="j-emax" className="select" value={f.experienceMax} onChange={set('experienceMax')}>{[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}</select></div>
              <div className="field"><label htmlFor="j-open">Openings</label><input id="j-open" className="input" type="number" min="1" value={f.openings} onChange={set('openings')} /></div>
              <div className="field"><label htmlFor="j-dl">Apply by</label><input id="j-dl" className="input" type="date" value={f.deadline} onChange={set('deadline')} min={new Date().toISOString().slice(0, 10)} /></div>
            </div>
            <div className="field"><label htmlFor="j-desc">Description</label><textarea id="j-desc" className="textarea" required value={f.description} onChange={set('description')} style={{ minHeight: 180 }} /></div>
            <div className="field"><label htmlFor="j-elig">Eligibility</label><textarea id="j-elig" className="textarea" style={{ minHeight: 88 }} value={f.eligibility} onChange={set('eligibility')} placeholder="e.g. B.Tech / BCA / MCA, 2025–2026 graduates" /></div>
          </section>

          <section className="pw-card stack-6">
            <div className="stack-2"><h2 className="pw-h4">Role details</h2><p className="pw-support">Shown on the job page. Write one item per line.</p></div>
            <div className="form-grid">
              <div className="field"><label htmlFor="j-type">Employment type</label><select id="j-type" className="select" value={f.employmentType} onChange={set('employmentType')}>{EMPLOYMENT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
              <div className="field"><label htmlFor="j-join">Joining</label>
                <input id="j-join" className="input" list="joining-list" value={f.joining} onChange={set('joining')} placeholder="e.g. Within 30 days" maxLength={60} />
                <datalist id="joining-list">{JOINING.map((v) => <option key={v} value={v} />)}</datalist>
              </div>
            </div>
            {LISTS.map(([k, label, ph]) => (
              <div key={k} className="field">
                <label htmlFor={`j-${k}`}>{label}</label>
                <textarea id={`j-${k}`} className="textarea" style={{ minHeight: 104 }} value={f[k]} onChange={set(k)} placeholder={ph} />
              </div>
            ))}
          </section>

          <section className="pw-card stack-6">
            <div className="stack-2"><h2 className="pw-h4">Visibility plan</h2><p className="pw-support">The job test before applying is available on Standard and Featured.</p></div>
            <div className="apply-methods plan-tabs" role="radiogroup" aria-label="Visibility plan">
              {PLANS.map(([v, icon, l, price, period, d]) => (
                <label key={v} className={`apply-method ${f.plan === v ? 'is-active' : ''}`}>
                  <input type="radio" name="plan" value={v} checked={f.plan === v} onChange={() => choosePlan(v)} />
                  <span className="apply-method__icon"><Icon name={icon} size={20} /></span>
                  <strong>{l}</strong>
                  <span className="plan-price">{price}{period && <small>{period}</small>}</span>
                  <span>{d}</span>
                </label>
              ))}
            </div>
            <p className="pw-label" style={{ fontWeight: 500 }}>Paid plans are recorded with the job; online payment is planned for the next phase.</p>
          </section>

          <section className="pw-card stack-6">
            <div className="stack-2"><h2 className="pw-h4">How candidates apply</h2><p className="pw-support">Choose what happens when a candidate clicks Apply.</p></div>
            <div className="apply-methods" role="radiogroup" aria-label="How candidates apply">
              {APPLY_METHODS.map(([v, icon, l, d]) => {
                const locked = v === 'test' && !testAllowed;
                return (
                <label key={v} className={`apply-method ${f.applyMode === v ? 'is-active' : ''} ${locked ? 'is-locked' : ''}`} data-tip={locked ? TEST_PLAN_TIP : undefined} tabIndex={locked ? 0 : undefined}>
                  <input type="radio" name="applyMode" value={v} checked={f.applyMode === v} disabled={locked} aria-describedby={locked ? 'test-plan-note' : undefined}
                    onChange={() => setF({ ...f, applyMode: v, testBlocks: v === 'test' && !f.testBlocks.length ? [emptyBlock()] : f.testBlocks })} />
                  <span className="apply-method__icon"><Icon name={icon} size={20} /></span>
                  <strong>{l}{locked && <span className="plan-lock"><Icon name="star" size={13} />Standard & Featured</span>}</strong><span id={locked ? 'test-plan-note' : undefined}>{locked ? TEST_PLAN_TIP + '.' : d}</span>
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
                  <p className="pw-support" style={{ fontSize: 14 }}>Choose a subject, topic and severity, then add questions from the question bank. Use “Add test” to add questions from another subject. Candidates take all of them as one timed test; the application is sent when they submit.</p>
                </div>
                <JobTestBuilder blocks={f.testBlocks} onChange={(testBlocks) => setF((p) => ({ ...p, testBlocks }))}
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

          <div className="pw-actions"><button className="pw-btn pw-btn--primary pw-btn--lg" disabled={busy}>{busy ? 'Saving…' : id ? 'Save changes' : 'Post job'}</button><button type="button" className="pw-btn pw-btn--ghost pw-btn--lg" onClick={() => nav(-1)}>Cancel</button></div>
        </div>
        <aside className="side-col" style={{ position: 'sticky', top: 24 }}>
          <p className="pw-label">Live preview</p>
          <div style={{ pointerEvents: 'none' }}><JobCard job={preview} /></div>
        </aside>
      </form>
    </>
  );
}
