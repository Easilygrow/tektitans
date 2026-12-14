// AI Resume Builder + ATS Checker (paid and promo code plans only).
// Check: upload or paste a resume, get an ATS score, missing keywords and fixes. Tailor it to a job. Build one from the profile.
// Every resume can be edited here and downloaded as a PDF (the browser's print to PDF).
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client';
import { useApi } from '../../api/hooks';
import { useAuth } from '../../api/auth';
import { Empty, ErrorBox, Icon, Spinner, useToast } from '../../components/ui';
import { date } from '../../utils';

const reportUrl = (id) => `/candidate/resume/${id}`;

// The resume as a PDF file (made on the server), downloaded by the browser. With reportId: a Resume AI resume,
// which counts toward the plan's monthly download limit (and saves the edits first).
export async function downloadPdf(resume, reportId) {
  const res = reportId
    ? await api(`/resume-ai/${reportId}/pdf`, { method: 'POST', body: { resume }, raw: true })
    : await api('/candidate/resume/pdf', { method: 'POST', body: { resume }, raw: true });
  const name = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'Resume.pdf';
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// Makes the PDF and sets it as the profile resume (the one sent when applying for jobs).
export const setAsProfileResume = (resume) => api('/candidate/resume/generate', { method: 'POST', body: { resume } });
const KIND = { check: 'ATS check', tailor: 'Tailored', build: 'Built by AI' };
const tone = (s) => (s >= 75 ? 'good' : s >= 50 ? 'ok' : 'low');
const MAX = 2 * 1024 * 1024;

// ---------- locked: free trial or no plan ----------
export function Locked({ access }) {
  const why = access.reason === 'trial'
    ? 'Your free trial does not include Resume AI.'
    : 'You need an active paid plan or a promo code plan to use Resume AI.';
  return (
    <section className="pw-card rz-locked stack-4" aria-labelledby="rz-lock">
      <span className="rz-locked__icon"><Icon name="key" size={26} /></span>
      <h2 id="rz-lock" className="pw-h3">Unlock AI Resume Builder + ATS Checker</h2>
      <p className="pw-support">{why} Upgrade to a paid plan, or apply a promo code, to get:</p>
      <ul className="rz-perks">
        <li><Icon name="check" size={18} />An ATS score for your resume, with a breakdown of what to fix</li>
        <li><Icon name="check" size={18} />Keywords from the job that your resume is missing</li>
        <li><Icon name="check" size={18} />Your resume rewritten for a specific job, without made-up details</li>
        <li><Icon name="check" size={18} />A new ATS-friendly resume built from your profile, ready to download as PDF</li>
      </ul>
      <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
        <Link className="pw-btn pw-btn--primary" to="/plans"><Icon name="star" size={18} />Upgrade plan</Link>
        <Link className="pw-btn pw-btn--secondary" to="/plans#promo"><Icon name="gift" size={18} />Apply promo code</Link>
      </div>
    </section>
  );
}

// ---------- target job: a TekTitans job from ?job=, or a pasted description ----------
function JobPicker({ value, onChange }) {
  const [params, setParams] = useSearchParams();
  const jobId = params.get('job');
  const portal = useApi(jobId ? `/jobs/${jobId}` : null);
  const pj = portal.data?.job;
  useEffect(() => { onChange({ ...value, jobId: pj ? pj._id : null }); }, [pj?._id]); // eslint-disable-line react-hooks/exhaustive-deps
  const drop = () => { params.delete('job'); setParams(params, { replace: true }); onChange({ ...value, jobId: null }); };

  if (jobId && pj) {
    return (
      <div className="rz-job">
        <Icon name="briefcase" size={20} />
        <div><strong>{pj.title}</strong><span>{pj.company?.name} · {pj.location}</span></div>
        <button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" onClick={drop}>Change</button>
      </div>
    );
  }
  return (
    <div className="stack-3">
      <div className="field"><label className="pw-label" htmlFor="rz-jt">Job title <span className="muted">(optional)</span></label>
        <input id="rz-jt" className="input" maxLength={120} placeholder="e.g. React Developer" value={value.jobTitle} onChange={(e) => onChange({ ...value, jobTitle: e.target.value })} /></div>
      <div className="field"><label className="pw-label" htmlFor="rz-jd">Job description <span className="muted">(optional, but gives the best keyword match)</span></label>
        <textarea id="rz-jd" className="textarea" maxLength={8000} placeholder="Paste the job description from the job post" value={value.jobDescription} onChange={(e) => onChange({ ...value, jobDescription: e.target.value })} /></div>
      <span className="hint rz-hint">Applying for a TekTitans job? Open the job and tap “Check my resume for this job”.</span>
    </div>
  );
}
const jobBody = (j) => (j.jobId ? { jobId: j.jobId } : { jobTitle: j.jobTitle.trim(), jobDescription: j.jobDescription.trim() });

function Working({ text }) {
  return (
    <div className="pw-card stack-4" style={{ textAlign: 'center' }} role="status">
      <div className="spinner" style={{ marginInline: 'auto' }} />
      <h2 className="pw-h4">{text}</h2>
      <p className="pw-support">This takes about 20 to 40 seconds. Please keep this page open.</p>
    </div>
  );
}

function CheckForm({ data }) {
  const [source, setSource] = useState(data.hasProfileResume ? 'profile' : 'upload');
  const [file, setFile] = useState(null);
  const [text, setText] = useState('');
  const [job, setJob] = useState({ jobId: null, jobTitle: '', jobDescription: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const input = useRef(null);
  const nav = useNavigate();
  const toast = useToast();

  const pick = (f) => {
    if (!f) return;
    if (!/\.(pdf|docx)$/i.test(f.name)) return toast('Upload a PDF or Word (.docx) file', 'error');
    if (f.size > MAX) return toast('The file is too large. Upload a file under 2 MB.', 'error');
    setFile(f);
  };
  async function run(e) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      let r;
      if (source === 'upload') {
        const form = new FormData();
        form.append('file', file);
        Object.entries(jobBody(job)).forEach(([k, v]) => v && form.append(k, v));
        r = await api('/resume-ai/check', { method: 'POST', form });
      } else r = await api('/resume-ai/check', { method: 'POST', body: { source, text, ...jobBody(job) } });
      nav(reportUrl(r.report._id));
    } catch (err) { setError(err); setBusy(false); }
  }
  const ready = source === 'profile' || (source === 'upload' && file) || (source === 'text' && text.trim().length >= 200);

  if (busy) return <Working text="AI is reading your resume and checking it like an ATS" />;
  return (
    <form className="pw-card stack-6" onSubmit={run}>
      <div className="stack-3">
        <h2 className="pw-h4">1. Your resume</h2>
        <div className="chips" role="group" aria-label="Resume">
          {data.hasProfileResume && <button type="button" className="chip" aria-pressed={source === 'profile'} onClick={() => setSource('profile')}>My profile resume</button>}
          <button type="button" className="chip" aria-pressed={source === 'upload'} onClick={() => setSource('upload')}>Upload a file</button>
          <button type="button" className="chip" aria-pressed={source === 'text'} onClick={() => setSource('text')}>Paste text</button>
        </div>
        {source === 'upload' && (
          <>
            <input ref={input} type="file" accept=".pdf,.docx" hidden onChange={(e) => pick(e.target.files?.[0])} />
            <button type="button" className="ru-drop" onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files?.[0]); }}>
              <Icon name={file ? 'file' : 'upload'} size={22} />
              <strong>{file ? file.name : 'Choose your resume'}</strong>
              <span>{file ? 'Tap to choose another file' : 'PDF or Word (.docx), up to 2 MB. Your profile resume does not change.'}</span>
            </button>
          </>
        )}
        {source === 'text' && (
          <textarea className="textarea" style={{ minHeight: 220 }} maxLength={30000} aria-label="Resume text" placeholder="Paste the full text of your resume" value={text} onChange={(e) => setText(e.target.value)} />
        )}
      </div>
      <div className="stack-3">
        <h2 className="pw-h4">2. The job you are applying for</h2>
        <JobPicker value={job} onChange={setJob} />
      </div>
      <ErrorBox error={error} />
      <button className="pw-btn pw-btn--primary" disabled={!ready} style={{ alignSelf: 'flex-start' }}><Icon name="zap" size={18} />Check my ATS score</button>
    </form>
  );
}

function BuildForm() {
  const [extra, setExtra] = useState('');
  const [job, setJob] = useState({ jobId: null, jobTitle: '', jobDescription: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const nav = useNavigate();
  async function run(e) {
    e.preventDefault();
    setBusy(true); setError(null);
    try { const r = await api('/resume-ai/build', { method: 'POST', body: { extra, ...jobBody(job) } }); nav(reportUrl(r.report._id)); }
    catch (err) { setError(err); setBusy(false); }
  }
  if (busy) return <Working text="AI is writing your resume" />;
  return (
    <form className="pw-card stack-6" onSubmit={run}>
      <div className="stack-3">
        <h2 className="pw-h4">1. About you</h2>
        <p className="pw-support">AI uses your <Link to="/candidate/profile">profile</Link> (education, skills, experience, links and verified scores). Add anything else here: projects, internships, college activities, achievements.</p>
        <textarea className="textarea" style={{ minHeight: 180 }} maxLength={6000} aria-label="More about you"
          placeholder={'e.g.\nProject: Food delivery app in React + Node, 200 users in college\nInternship: 2 months at XYZ, tested APIs with Postman\nWon 2nd prize in college hackathon'}
          value={extra} onChange={(e) => setExtra(e.target.value)} />
      </div>
      <div className="stack-3">
        <h2 className="pw-h4">2. Target job <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></h2>
        <JobPicker value={job} onChange={setJob} />
      </div>
      <ErrorBox error={error} />
      <button className="pw-btn pw-btn--primary" style={{ alignSelf: 'flex-start' }}><Icon name="rocket" size={18} />Build my resume</button>
    </form>
  );
}

// ---------- the main page ----------
export default function ResumeAi() {
  const { data, loading, error, reload } = useApi('/resume-ai');
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get('tab') === 'build' ? 'build' : params.get('tab') === 'reports' ? 'reports' : 'check');

  return (
    <div className="pw-container" style={{ paddingBlock: 'var(--space-12) var(--space-20)' }}>
      <div className="stack-6" style={{ maxWidth: 900, marginInline: 'auto' }}>
        <div className="page-head">
          <div>
            <h1 className="pw-h2">Resume AI <span className="rz-pro">PRO</span></h1>
            <p className="pw-support">Check your ATS score, find missing keywords, tailor your resume to a job, or build a new one.</p>
          </div>
          <Link className="pw-btn pw-btn--secondary" to="/candidate/profile#resume"><Icon name="arrowLeft" size={18} />My profile</Link>
        </div>
        <ErrorBox error={error} onRetry={reload} />
        {loading && !data ? <Spinner /> : data && (!data.access.allowed ? <Locked access={data.access} /> : (
          <>
            <div className="tabs" role="tablist">
              {[['check', 'ATS checker'], ['build', 'Resume builder'], ['reports', `My resumes (${data.items.length})`]].map(([k, l]) => <button key={k} role="tab" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}
            </div>
            {tab === 'check' && <CheckForm data={data} />}
            {tab === 'build' && <BuildForm />}
            {tab === 'reports' && (
              <div className="pw-card">
                {!data.items.length ? <Empty title="No resumes yet" text="Check or build a resume to see it here." /> : (
                  <div className="table-wrap"><table className="table">
                    <thead><tr><th>Resume</th><th>Type</th><th>Job</th><th>ATS score</th><th>Date</th><th /></tr></thead>
                    <tbody>{data.items.map((i) => (
                      <tr key={i._id}><td><strong>{i.fileName || i.name || 'Resume'}</strong></td><td>{KIND[i.kind]}</td><td>{i.jobTitle || '—'}</td>
                        <td>{i.score != null ? <span className={`rz-score-pill is-${tone(i.score)}`}>{i.score}/100</span> : '—'}</td>
                        <td className="muted" style={{ whiteSpace: 'nowrap' }}>{date(i.createdAt)}</td><td><Link to={reportUrl(i._id)}>Open</Link></td></tr>
                    ))}</tbody>
                  </table></div>
                )}
              </div>
            )}
            <p className="pw-support" style={{ fontSize: 14 }}>{data.limits ? `This month (last 30 days): ${data.limits.generate.used} of ${data.limits.generate.per} resumes generated, ${data.limits.downloads.used} of ${data.limits.downloads.per} downloads, ${data.limits.checks.used} of ${data.limits.checks.per} ATS checks. ` : ''}Used {data.usedToday} of {data.perDay} AI runs in the last 24 hours. Your plan: {data.access.plan}{data.access.endsAt ? `, until ${date(data.access.endsAt)}` : ''}.</p>
          </>
        ))}
      </div>
    </div>
  );
}

// ---------- one report: ATS score, keywords, fixes, and the resume ----------
function ScoreRing({ score }) {
  const r = 52; const c = 2 * Math.PI * r;
  return (
    <div className={`rz-ring is-${tone(score)}`} role="img" aria-label={`ATS score ${score} out of 100`}>
      <svg viewBox="0 0 120 120" width="132" height="132" aria-hidden="true">
        <circle cx="60" cy="60" r={r} className="rz-ring__track" />
        <circle cx="60" cy="60" r={r} className="rz-ring__value" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} transform="rotate(-90 60 60)" />
      </svg>
      <span className="rz-ring__num">{score}<small>/100</small></span>
    </div>
  );
}

function AtsReport({ report }) {
  const a = report.ats;
  if (!a) return null;
  return (
    <section className="pw-card stack-6" aria-labelledby="rz-ats">
      <div className="rz-ats-head">
        <ScoreRing score={a.score} />
        <div className="stack-2">
          <h2 id="rz-ats" className="pw-h3">ATS score{a.targetRole ? ` for ${report.jobTitle || a.targetRole}` : ''}</h2>
          <p className="pw-support" style={{ color: 'var(--ink)' }}>{a.summary}</p>
          {!report.jobText && <p className="pw-support" style={{ fontSize: 14 }}>No job description was given, so keywords were checked against the role your resume aims at. Add a job for an exact match.</p>}
        </div>
      </div>
      <div className="rz-areas">
        {a.areas.map((x) => (
          <div key={x.key} className="stack-1">
            <div className="row-between"><span className="pw-label">{x.label}</span><span className="pw-label" style={{ fontWeight: 500 }}>{x.score}/10</span></div>
            <div className={`bar rz-bar is-${tone(x.score * 10)}`}><span style={{ width: `${x.score * 10}%` }} /></div>
            {x.note && <span className="hint rz-hint">{x.note}</span>}
          </div>
        ))}
      </div>
      {(a.missingKeywords.length > 0 || a.matchedKeywords.length > 0) && (
        <div className="rz-kw">
          <div className="stack-2"><span className="pw-label"><Icon name="alert" size={14} /> Missing keywords</span>
            <div className="rz-tags">{a.missingKeywords.length ? a.missingKeywords.map((k) => <span key={k} className="rz-tag is-miss">{k}</span>) : <span className="hint rz-hint">None. Nice work.</span>}</div>
            {a.missingKeywords.length > 0 && <span className="hint rz-hint">Add the ones you really know to your skills and bullets. Learn the rest before you apply.</span>}
          </div>
          <div className="stack-2"><span className="pw-label"><Icon name="check" size={14} /> Keywords you have</span>
            <div className="rz-tags">{a.matchedKeywords.map((k) => <span key={k} className="rz-tag is-hit">{k}</span>)}</div>
          </div>
        </div>
      )}
      <div className="rz-two">
        {a.issues.length > 0 && <div className="stack-2"><span className="pw-label">Problems found</span><ul className="rz-list">{a.issues.map((t, i) => <li key={i}>{t}</li>)}</ul></div>}
        {a.suggestions.length > 0 && <div className="stack-2"><span className="pw-label">How to fix them</span><ul className="rz-list">{a.suggestions.map((t, i) => <li key={i}>{t}</li>)}</ul></div>}
      </div>
    </section>
  );
}

function TailorBox({ report }) {
  const [open, setOpen] = useState(!report.jobText);
  const [job, setJob] = useState({ jobId: null, jobTitle: report.jobTitle || '', jobDescription: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const nav = useNavigate();
  async function run(body) {
    setBusy(true); setError(null);
    try { const r = await api(`/resume-ai/${report._id}/tailor`, { method: 'POST', body }); nav(reportUrl(r.report._id)); }
    catch (e) { setError(e); setBusy(false); }
  }
  if (busy) return <Working text="AI is tailoring your resume to the job" />;
  return (
    <section className="pw-card stack-4 rz-tailor" aria-labelledby="rz-tl">
      <div className="stack-2">
        <h2 id="rz-tl" className="pw-h4"><Icon name="zap" size={18} /> Tailor this resume to a job</h2>
        <p className="pw-support">AI rewrites your summary and bullets around the job and uses its keywords where they are true for you. It never adds skills or experience you do not have.</p>
      </div>
      {report.jobText && !open ? (
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button type="button" className="pw-btn pw-btn--primary" onClick={() => run({})}><Icon name="zap" size={18} />Tailor for {report.jobTitle || 'this job'}</button>
          <button type="button" className="pw-btn pw-btn--secondary" onClick={() => setOpen(true)}>Use another job</button>
        </div>
      ) : (
        <>
          <JobPicker value={job} onChange={setJob} />
          <button type="button" className="pw-btn pw-btn--primary" style={{ alignSelf: 'flex-start' }} disabled={!job.jobId && job.jobDescription.trim().length < 40} onClick={() => run(jobBody(job))}><Icon name="zap" size={18} />Tailor my resume</button>
        </>
      )}
      <ErrorBox error={error} />
    </section>
  );
}

// The resume as it prints: one plain column that ATS software reads well.
export function Paper({ r }) {
  const contact = [r.email, r.phone, r.location, ...(r.links || [])].filter(Boolean);
  const Sec = ({ title, children }) => <section className="rz-sec"><h3>{title}</h3>{children}</section>;
  return (
    <article className="rz-paper" id="rz-paper">
      <header><h2>{r.name}</h2>{r.headline && <p className="rz-paper__headline">{r.headline}</p>}{contact.length > 0 && <p className="rz-paper__contact">{contact.join('  |  ')}</p>}</header>
      {r.summary && <Sec title="Summary"><p>{r.summary}</p></Sec>}
      {r.skills?.length > 0 && <Sec title="Skills"><p>{r.skills.join(', ')}</p></Sec>}
      {r.experience?.length > 0 && <Sec title="Experience">{r.experience.map((x, i) => (
        <div key={i} className="rz-item"><div className="rz-item__head"><strong>{x.title}{x.company ? `, ${x.company}` : ''}</strong><span>{[x.start, x.end].filter(Boolean).join(' – ')}</span></div>
          {x.location && <span className="rz-item__sub">{x.location}</span>}<ul>{x.bullets.map((b, k) => <li key={k}>{b}</li>)}</ul></div>
      ))}</Sec>}
      {r.projects?.length > 0 && <Sec title="Projects">{r.projects.map((x, i) => (
        <div key={i} className="rz-item"><div className="rz-item__head"><strong>{x.name}</strong>{x.link && <span>{x.link}</span>}</div><ul>{x.bullets.map((b, k) => <li key={k}>{b}</li>)}</ul></div>
      ))}</Sec>}
      {r.education?.length > 0 && <Sec title="Education">{r.education.map((x, i) => (
        <div key={i} className="rz-item"><div className="rz-item__head"><strong>{x.degree}</strong><span>{x.year}</span></div><span className="rz-item__sub">{[x.institution, x.score].filter(Boolean).join(' · ')}</span></div>
      ))}</Sec>}
      {r.certifications?.length > 0 && <Sec title="Certifications"><ul>{r.certifications.map((x, i) => <li key={i}>{x}</li>)}</ul></Sec>}
      {r.achievements?.length > 0 && <Sec title="Achievements"><ul>{r.achievements.map((x, i) => <li key={i}>{x}</li>)}</ul></Sec>}
    </article>
  );
}

const lines = (v) => String(v || '').split('\n').map((s) => s.trim()).filter(Boolean);
const csv = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);

// Edits the resume. Bullets and lists are one item per line; skills are separated by commas.
export function Editor({ r, onSave, onCancel, saving, saveLabel = 'Save changes' }) {
  const [d, setD] = useState(() => ({
    ...r, links: (r.links || []).join('\n'), skills: (r.skills || []).join(', '), certifications: (r.certifications || []).join('\n'), achievements: (r.achievements || []).join('\n'),
    experience: (r.experience || []).map((x) => ({ ...x, bullets: x.bullets.join('\n') })),
    projects: (r.projects || []).map((x) => ({ ...x, bullets: x.bullets.join('\n') })),
    education: r.education || []
  }));
  const set = (k) => (e) => setD({ ...d, [k]: e.target.value });
  const setRow = (list, i, k) => (e) => setD({ ...d, [list]: d[list].map((x, n) => (n === i ? { ...x, [k]: e.target.value } : x)) });
  const addRow = (list, row) => setD({ ...d, [list]: [...d[list], row] });
  const delRow = (list, i) => setD({ ...d, [list]: d[list].filter((_, n) => n !== i) });
  const save = () => onSave({
    ...d, links: lines(d.links), skills: csv(d.skills), certifications: lines(d.certifications), achievements: lines(d.achievements),
    experience: d.experience.map((x) => ({ ...x, bullets: lines(x.bullets) })), projects: d.projects.map((x) => ({ ...x, bullets: lines(x.bullets) }))
  });
  const F = ({ id, label, children }) => <div className="field"><label className="pw-label" htmlFor={id}>{label}</label>{children}</div>;
  const del = (list, i) => <button type="button" className="icon-btn" aria-label="Remove" title="Remove" style={{ color: 'var(--danger)' }} onClick={() => delRow(list, i)}><Icon name="trash" size={18} /></button>;

  return (
    <div className="pw-card stack-6 rz-editor">
      <div className="rz-grid">
        {F({ id: 'e-name', label: 'Name', children: <input id="e-name" className="input" value={d.name} onChange={set('name')} /> })}
        {F({ id: 'e-head', label: 'Headline', children: <input id="e-head" className="input" value={d.headline} onChange={set('headline')} /> })}
        {F({ id: 'e-mail', label: 'Email', children: <input id="e-mail" className="input" value={d.email} onChange={set('email')} /> })}
        {F({ id: 'e-ph', label: 'Phone', children: <input id="e-ph" className="input" value={d.phone} onChange={set('phone')} /> })}
        {F({ id: 'e-loc', label: 'Location', children: <input id="e-loc" className="input" value={d.location} onChange={set('location')} /> })}
        {F({ id: 'e-links', label: 'Links (one per line)', children: <textarea id="e-links" className="textarea" style={{ minHeight: 70 }} value={d.links} onChange={set('links')} /> })}
      </div>
      {F({ id: 'e-sum', label: 'Summary', children: <textarea id="e-sum" className="textarea" value={d.summary} onChange={set('summary')} /> })}
      {F({ id: 'e-sk', label: 'Skills (separated by commas)', children: <input id="e-sk" className="input" value={d.skills} onChange={set('skills')} /> })}

      <div className="stack-3"><span className="pw-label">Experience</span>
        {d.experience.map((x, i) => (
          <div key={i} className="rz-row stack-3">
            <div className="rz-grid rz-grid--4">
              <input className="input" aria-label="Job title" placeholder="Job title" value={x.title} onChange={setRow('experience', i, 'title')} />
              <input className="input" aria-label="Company" placeholder="Company" value={x.company} onChange={setRow('experience', i, 'company')} />
              <input className="input" aria-label="From" placeholder="From (e.g. Jun 2024)" value={x.start} onChange={setRow('experience', i, 'start')} />
              <input className="input" aria-label="To" placeholder="To (e.g. Present)" value={x.end} onChange={setRow('experience', i, 'end')} />
            </div>
            <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}><textarea className="textarea" aria-label="Bullets" placeholder="One bullet per line" value={x.bullets} onChange={setRow('experience', i, 'bullets')} />{del('experience', i)}</div>
          </div>
        ))}
        <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => addRow('experience', { title: '', company: '', location: '', start: '', end: '', bullets: '' })}><Icon name="plus" size={16} />Add experience</button>
      </div>

      <div className="stack-3"><span className="pw-label">Projects</span>
        {d.projects.map((x, i) => (
          <div key={i} className="rz-row stack-3">
            <div className="rz-grid">
              <input className="input" aria-label="Project name" placeholder="Project name" value={x.name} onChange={setRow('projects', i, 'name')} />
              <input className="input" aria-label="Link" placeholder="Link (optional)" value={x.link} onChange={setRow('projects', i, 'link')} />
            </div>
            <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}><textarea className="textarea" aria-label="Bullets" placeholder="One bullet per line" value={x.bullets} onChange={setRow('projects', i, 'bullets')} />{del('projects', i)}</div>
          </div>
        ))}
        <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => addRow('projects', { name: '', link: '', bullets: '' })}><Icon name="plus" size={16} />Add project</button>
      </div>

      <div className="stack-3"><span className="pw-label">Education</span>
        {d.education.map((x, i) => (
          <div key={i} className="row" style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
            <div className="rz-grid rz-grid--4" style={{ flex: 1 }}>
              <input className="input" aria-label="Degree" placeholder="Degree" value={x.degree} onChange={setRow('education', i, 'degree')} />
              <input className="input" aria-label="Institution" placeholder="College / school" value={x.institution} onChange={setRow('education', i, 'institution')} />
              <input className="input" aria-label="Year" placeholder="Year" value={x.year} onChange={setRow('education', i, 'year')} />
              <input className="input" aria-label="Marks" placeholder="CGPA / %" value={x.score} onChange={setRow('education', i, 'score')} />
            </div>{del('education', i)}
          </div>
        ))}
        <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" style={{ alignSelf: 'flex-start' }} onClick={() => addRow('education', { degree: '', institution: '', year: '', score: '' })}><Icon name="plus" size={16} />Add education</button>
      </div>

      <div className="rz-grid">
        {F({ id: 'e-cert', label: 'Certifications (one per line)', children: <textarea id="e-cert" className="textarea" value={d.certifications} onChange={set('certifications')} /> })}
        {F({ id: 'e-ach', label: 'Achievements (one per line)', children: <textarea id="e-ach" className="textarea" value={d.achievements} onChange={set('achievements')} /> })}
      </div>
      <div className="row">
        <button type="button" className="pw-btn pw-btn--primary" disabled={saving} onClick={save}><Icon name="save" size={18} />{saving ? 'Saving…' : saveLabel}</button>
        <button type="button" className="pw-btn pw-btn--secondary" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

export function ResumeReport() {
  const { id } = useParams();
  const { data, loading, error, reload, setData } = useApi(`/resume-ai/${id}`);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [actionError, setActionError] = useState(null);
  const toast = useToast();
  const nav = useNavigate();
  const rep = data?.report;
  useEffect(() => { setEditing(false); window.scrollTo({ top: 0 }); }, [id]);

  async function save(resume) {
    setSaving(true); setActionError(null);
    try { const r = await api(`/resume-ai/${id}/resume`, { method: 'PUT', body: { resume } }); setData(r); setEditing(false); toast('Resume saved'); }
    catch (e) { setActionError(e); } finally { setSaving(false); }
  }
  async function recheck() {
    setRechecking(true); setActionError(null);
    try { const r = await api(`/resume-ai/${id}/recheck`, { method: 'POST' }); nav(reportUrl(r.report._id)); }
    catch (e) { setActionError(e); } finally { setRechecking(false); }
  }
  async function remove() {
    if (!window.confirm('Delete this resume and its report?')) return;
    try { await api(`/resume-ai/${id}`, { method: 'DELETE' }); toast('Deleted'); nav('/candidate/resume?tab=reports'); }
    catch (e) { setActionError(e); }
  }
  const [pdfBusy, setPdfBusy] = useState('');
  const { setUser } = useAuth();
  async function pdf() {
    setPdfBusy('download'); setActionError(null);
    try { await downloadPdf(rep.resume, id); } catch (e) { setActionError(e); } finally { setPdfBusy(''); }
  }
  async function useForProfile() {
    if (!window.confirm('Use this resume as your profile resume? It replaces the resume you send when you apply for jobs.')) return;
    setPdfBusy('profile'); setActionError(null);
    try { const { user } = await setAsProfileResume(rep.resume); setUser(user); toast('Saved as your profile resume'); } catch (e) { setActionError(e); } finally { setPdfBusy(''); }
  }

  if (loading && !data) return <Spinner />;
  if (error) {
    return (
      <div className="pw-container" style={{ padding: 48 }}>
        {error.details?.needsUpgrade ? <Locked access={{ reason: 'no_plan' }} /> : <ErrorBox error={error} onRetry={reload} />}
      </div>
    );
  }
  if (rechecking) return <div className="pw-container" style={{ paddingBlock: 48, maxWidth: 720 }}><Working text="AI is checking your edited resume again" /></div>;
  return (
    <div className="pw-container rz-report" style={{ paddingBlock: 'var(--space-12) var(--space-20)' }}>
      <div className="stack-6" style={{ maxWidth: 900, marginInline: 'auto' }}>
        <div className="page-head rz-noprint">
          <div><p className="pw-label">{KIND[rep.kind]} · {date(rep.createdAt)}</p><h1 className="pw-h2">{rep.fileName || rep.resume?.name || 'Resume'}{rep.jobTitle ? <span className="muted" style={{ fontWeight: 500 }}> → {rep.jobTitle}</span> : null}</h1></div>
          <Link className="pw-btn pw-btn--secondary" to="/candidate/resume?tab=reports"><Icon name="arrowLeft" size={18} />My resumes</Link>
        </div>
        <ErrorBox error={actionError} />
        <div className="rz-noprint stack-6">
          <AtsReport report={rep} />
          {rep.kind === 'tailor' && (rep.changes.length > 0 || rep.notAdded.length > 0) && (
            <section className="pw-card stack-4">
              {rep.changes.length > 0 && <div className="stack-2"><span className="pw-label">What AI changed</span><ul className="rz-list">{rep.changes.map((t, i) => <li key={i}>{t}</li>)}</ul></div>}
              {rep.notAdded.length > 0 && <div className="stack-2"><span className="pw-label">Not added (no proof in your resume)</span>
                <div className="rz-tags">{rep.notAdded.map((k) => <span key={k} className="rz-tag is-miss">{k}</span>)}</div>
                <span className="hint rz-hint">If you do know these, add them yourself with Edit. Otherwise they are good skills to learn for this job.</span></div>}
            </section>
          )}
          {rep.kind !== 'tailor' && <TailorBox report={rep} />}
        </div>

        <section className="stack-4" aria-labelledby="rz-res">
          <div className="row-between rz-noprint" style={{ flexWrap: 'wrap' }}>
            <h2 id="rz-res" className="pw-h3">{rep.kind === 'check' && !rep.parent ? 'Your resume as AI read it' : 'Your resume'}</h2>
            {!editing && <div className="row" style={{ flexWrap: 'wrap' }}>
              <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => setEditing(true)}><Icon name="edit" size={16} />Edit</button>
              <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onClick={recheck}><Icon name="zap" size={16} />Check score again</button>
              <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" disabled={!!pdfBusy} onClick={useForProfile}><Icon name="user" size={16} />{pdfBusy === 'profile' ? 'Saving…' : 'Set as profile resume'}</button>
              <button type="button" className="pw-btn pw-btn--primary pw-btn--sm" disabled={!!pdfBusy} onClick={pdf}><Icon name="download" size={16} />{pdfBusy === 'download' ? 'Preparing…' : 'Download PDF'}</button>
            </div>}
          </div>
          {editing ? <Editor r={rep.resume} saving={saving} onSave={save} onCancel={() => setEditing(false)} /> : <Paper r={rep.resume} />}
          {!editing && <p className="hint rz-hint rz-noprint">Check every detail before you send it. “Set as profile resume” makes this the resume employers get when you apply.</p>}
        </section>
        <div className="row rz-noprint" style={{ justifyContent: 'center' }}><button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" onClick={remove}><Icon name="trash" size={16} />Delete this resume</button></div>
      </div>
    </div>
  );
}
