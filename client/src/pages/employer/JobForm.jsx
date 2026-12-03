import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useApi } from '../../api/hooks';
import JobCard from '../../components/JobCard';
import { ErrorBox, Icon, Spinner, useToast } from '../../components/ui';

const EMPTY = {
  title: '', description: '', skills: [], location: '', workMode: 'onsite', ctcMin: '', ctcMax: '', experienceMin: 0, experienceMax: 1,
  openings: 1, deadline: '', eligibility: '', hiringProcess: '', screening: 'minScore', minScores: [{ skill: '', score: 60 }], plan: 'basic'
};
const toLakh = (v) => (v === '' || v === null || v === undefined ? '' : String(v / 100000));
const fromLakh = (v) => (v === '' ? '' : Math.round(Number(v) * 100000));

export default function JobForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const existing = useApi(id ? `/employer/jobs/${id}` : null);
  const meta = useApi('/meta/skills');
  const [f, setF] = useState(id ? null : EMPTY);
  const [skillInput, setSkillInput] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (existing.data) {
      const j = existing.data.job;
      setF({
        ...EMPTY, ...j,
        ctcMin: toLakh(j.ctcMin), ctcMax: toLakh(j.ctcMax),
        deadline: j.deadline ? j.deadline.slice(0, 10) : '',
        minScores: j.minScores?.length ? j.minScores : [{ skill: '', score: 60 }],
        screening: j.screening || 'none'
      });
    }
  }, [existing.data]);
  if (!f) return existing.error ? <ErrorBox error={existing.error} /> : <Spinner />;

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const addSkill = (s = skillInput) => {
    const v = s.trim();
    if (v && !f.skills.some((x) => x.toLowerCase() === v.toLowerCase())) setF((p) => ({ ...p, skills: [...p.skills, v] }));
    setSkillInput('');
  };
  const setMin = (i, k, v) => setF({ ...f, minScores: f.minScores.map((m, j) => (j === i ? { ...m, [k]: v } : m)) });

  async function submit(e) {
    e.preventDefault(); setError(null); setBusy(true);
    try {
      const body = {
        ...f,
        ctcMin: fromLakh(f.ctcMin), ctcMax: fromLakh(f.ctcMax),
        minScores: f.screening === 'none' ? [] : f.minScores.filter((m) => m.skill).map((m) => ({ skill: m.skill, score: Number(m.score) }))
      };
      ['_id', 'company', 'postedBy', 'status', 'createdAt', 'updatedAt', '__v', 'views', 'spamFlag', 'reviewNote'].forEach((k) => delete body[k]);
      const { job } = id ? await api(`/employer/jobs/${id}`, { method: 'PUT', body }) : await api('/employer/jobs', { method: 'POST', body });
      toast(job.status === 'approved' ? (id ? 'Job updated' : 'Job posted. It is now live.') : 'Job saved. It goes live after admin review.');
      nav('/employer/jobs');
    } catch (err) { setError(err); window.scrollTo(0, 0); } finally { setBusy(false); }
  }

  const preview = {
    _id: 'preview', title: f.title || 'Job title', location: f.location || 'Location', workMode: f.workMode, skills: f.skills,
    ctcMin: fromLakh(f.ctcMin), ctcMax: fromLakh(f.ctcMax), experienceMin: Number(f.experienceMin), experienceMax: Number(f.experienceMax),
    minScores: f.screening === 'none' ? [] : f.minScores.filter((m) => m.skill), company: { name: 'Your company' }, createdAt: new Date().toISOString()
  };

  return (
    <>
      <div className="page-head"><div><h1 className="pw-h2">{id ? 'Edit job' : 'Post a job'}</h1><p className="pw-support">Jobs go live as soon as you post them.</p></div></div>
      <ErrorBox error={error} />
      <form className="two-col" onSubmit={submit}>
        <div className="main-col">
          <section className="pw-card stack-6">
            <h2 className="pw-h4">Job details</h2>
            <div className="field"><label htmlFor="j-title">Job title</label><input id="j-title" className="input" required value={f.title} onChange={set('title')} placeholder="e.g. Java Developer — Fresher" /></div>
            <div className="field">
              <label htmlFor="j-skill">Skills</label>
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <input id="j-skill" className="input" list="skill-list" value={skillInput} onChange={(e) => setSkillInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSkill(); } }} placeholder="Type a skill and press Enter" />
                <button type="button" className="pw-btn pw-btn--secondary" onClick={() => addSkill()}>Add</button>
              </div>
              <datalist id="skill-list">{[...(meta.data?.testSkills || []), ...(meta.data?.jobSkills || [])].filter((v, i, a) => a.indexOf(v) === i).map((s) => <option key={s} value={s} />)}</datalist>
              <div className="chips">{f.skills.map((s) => <button type="button" key={s} className="chip" onClick={() => setF({ ...f, skills: f.skills.filter((x) => x !== s) })} aria-label={`Remove ${s}`}>{s}<Icon name="close" size={14} /></button>)}</div>
            </div>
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
            <div className="field"><label htmlFor="j-proc">Hiring process</label><textarea id="j-proc" className="textarea" style={{ minHeight: 88 }} value={f.hiringProcess} onChange={set('hiringProcess')} placeholder="e.g. Skill score screening → Technical interview → HR" /></div>
          </section>

          <section className="pw-card stack-6">
            <div className="stack-2"><h2 className="pw-h4">Screening</h2><p className="pw-support">Only candidates who meet every minimum verified score can apply.</p></div>
            <div className="segmented" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }} role="group" aria-label="Screening type">
              {[['minScore', 'Minimum score'], ['test', 'Screening test'], ['none', 'None']].map(([v, l]) => <button type="button" key={v} aria-pressed={f.screening === v} onClick={() => setF({ ...f, screening: v })}>{l}</button>)}
            </div>
            {f.screening !== 'none' && (
              <div className="stack-4">
                {f.screening === 'test' && <p className="pw-support">Candidates without a score must take the platform test for each skill below before applying.</p>}
                {f.minScores.map((m, i) => (
                  <div key={i} className="row" style={{ flexWrap: 'nowrap', alignItems: 'flex-end' }}>
                    <div className="field" style={{ flex: 2 }}><label htmlFor={`ms-s-${i}`}>Skill</label>
                      <select id={`ms-s-${i}`} className="select" value={m.skill} onChange={(e) => setMin(i, 'skill', e.target.value)}>
                        <option value="">Choose a tested skill</option>{(meta.data?.testSkills || []).map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </div>
                    <div className="field" style={{ flex: 1 }}><label htmlFor={`ms-v-${i}`}>Min score</label><input id={`ms-v-${i}`} className="input" type="number" min="0" max="100" value={m.score} onChange={(e) => setMin(i, 'score', e.target.value)} /></div>
                    <button type="button" className="icon-btn" aria-label="Remove" onClick={() => setF({ ...f, minScores: f.minScores.filter((_, j) => j !== i) })} disabled={f.minScores.length === 1}><Icon name="trash" size={18} /></button>
                  </div>
                ))}
                <div><button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => setF({ ...f, minScores: [...f.minScores, { skill: '', score: 60 }] })}><Icon name="plus" size={16} />Add skill</button></div>
              </div>
            )}
          </section>

          <section className="pw-card stack-6">
            <h2 className="pw-h4">Visibility plan</h2>
            <div style={{ display: 'grid', gap: 'var(--space-3)', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
              {[['basic', 'Basic', 'Free'], ['standard', 'Standard', '[Price]'], ['featured', 'Featured', '[Price]']].map(([v, l, p]) => (
                <label key={v} className="option" style={{ flexDirection: 'column', gap: 'var(--space-2)' }}>
                  <span className="row" style={{ gap: 'var(--space-2)' }}><input type="radio" name="plan" checked={f.plan === v} onChange={() => setF({ ...f, plan: v })} /><strong>{l}</strong></span>
                  <span className="pw-support">{p}</span>
                </label>
              ))}
            </div>
            <p className="pw-label" style={{ fontWeight: 500 }}>Paid plans are recorded with the job; online payment is planned for the next phase.</p>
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
