import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { useAuth } from '../../api/auth';
import { needsPlan } from '../../components/Layouts';
import { ErrorBox, Icon, Modal, Spinner, useToast, PasswordInput } from '../../components/ui';
import { initials, resizeImage } from '../../utils';
import ResumeUpload from '../../components/ResumeUpload';
import { INDIA_CITIES as CITIES, INDIA_STATES } from '../../data/indiaCities';
import SkillPicker, { hasSkill } from '../../components/SkillPicker';
import { DOMAINS } from '../../content';

const EXPERIENCE = [[0, 'Fresher'], [1, '1 Year'], [2, '2 Years'], [3, '3 Years'], [4, '4 Years'], [5, '5+ Years']];
const QUALIFICATIONS = ['B.Tech', 'B.E.', 'BCA', 'B.Sc', 'Diploma', 'M.Tech', 'MCA', 'M.Sc', 'MBA', 'Other'];
const STATES = INDIA_STATES;
const ABOUT_MAX = 800;
const blankEdu = () => ({ qualification: '', institution: '', specialization: '', passingYear: '' });
const blankProject = () => ({ title: '', link: '', technologies: '', description: '' });
const PROJECT_DESC_MAX = 1000;
const hasContent = (p) => !!(p.title.trim() || p.link.trim() || p.technologies.trim() || p.description.trim());
// Older profiles have only a project link: it becomes the first project.
const projectsOf = (u) => (u.projects?.length ? u.projects.map((p) => ({ ...blankProject(), ...p })) : u.projectLink ? [{ ...blankProject(), link: u.projectLink }] : [blankProject()]);

// Projects with something filled in need a title, and links must be web addresses.
function projectErrors(f) {
  const e = {};
  f.projects.forEach((p, i) => {
    if (!hasContent(p)) return;
    if (!p.title.trim()) e[`proj${i}.title`] = 'Enter the project title';
    if (p.link.trim() && !/^https?:\/\//i.test(p.link.trim())) e[`proj${i}.link`] = 'Link must start with http:// or https://';
  });
  return e;
}

function fromUser(u) {
  const [first = '', ...rest] = (u.name || '').trim().split(/\s+/);
  const education = u.education?.length
    ? u.education.map((e) => ({ ...blankEdu(), ...e, passingYear: e.passingYear ?? '' }))
    : [{ qualification: u.degree || '', institution: u.college || '', specialization: '', passingYear: u.graduationYear ?? '' }];
  return {
    firstName: first, lastName: rest.join(' '), email: u.email || '', phone: u.phone || '',
    githubUrl: u.githubUrl || '', linkedinUrl: u.linkedinUrl || '', avatar: u.avatar || '',
    experienceYears: String(u.experienceYears ?? 0), skills: u.skills || [], domain: u.domain || '',
    workExperience: u.workExperience || [],
    country: u.country || 'India', state: u.state || '', city: u.city || '', pinCode: u.pinCode || '', address: u.address || '',
    education, projects: projectsOf(u), resumeUrl: u.resumeUrl || '', about: u.about || ''
  };
}

function requiredErrors(f) {
  const e = {};
  const need = (k, msg, ok = String(f[k] ?? '').trim()) => { if (!ok) e[k] = msg; };
  need('firstName', 'Enter your first name');
  need('lastName', 'Enter your last name');
  need('phone', 'Enter your mobile number');
  need('domain', 'Select your domain');
  need('skills', 'Add at least one skill', f.skills.length > 0);
  need('country', 'Select a country');
  need('state', 'Select a state');
  need('city', 'Enter your city');
  need('pinCode', 'Enter your PIN code');
  need('address', 'Enter your full address');
  const top = f.education[0] || {};
  if (!top.qualification) e['edu0.qualification'] = 'Select your highest qualification';
  if (!String(top.institution || '').trim()) e['edu0.institution'] = 'Enter your institution';
  if (!top.passingYear) e['edu0.passingYear'] = 'Enter the passing year';
  return e;
}

/* ---------- small building blocks ---------- */
function CardHead({ icon, children }) {
  return <h2 className="cp-head"><span className="cp-head__icon"><Icon name={icon} size={18} /></span>{children}</h2>;
}
function Field({ id, label, required, error, hint, children, className }) {
  return (
    <div className={`field ${className || ''}`}>
      <label htmlFor={id}>{label}{required && <span className="req" aria-hidden="true">*</span>}</label>
      {children}
      {error && <span className="field-error" id={`${id}-err`}><Icon name="alert" size={14} />{error}</span>}
      {!error && hint && <span className="hint">{hint}</span>}
    </div>
  );
}
const errProps = (id, error) => (error ? { 'aria-invalid': true, 'aria-describedby': `${id}-err` } : {});

function WorkModal({ onSave, onClose }) {
  const [w, setW] = useState({ company: '', designation: '', from: '', to: '' });
  const [err, setErr] = useState('');
  const isYear = (k) => k === 'from' || k === 'to';
  const set = (k) => (e) => setW({ ...w, [k]: isYear(k) ? e.target.value.replace(/\D/g, '').slice(0, 4) : e.target.value.slice(0, 200) });
  function save() {
    if (!w.company.trim()) return setErr('Enter the company name');
    if (w.from && w.to && Number(w.to) < Number(w.from)) return setErr('The end year is before the start year');
    onSave({ ...w, company: w.company.trim(), designation: w.designation.trim(), from: w.from ? Number(w.from) : undefined, to: w.to ? Number(w.to) : undefined });
  }
  return (
    <Modal title="Add work experience" onClose={onClose} footer={<><button type="button" className="pw-btn pw-btn--secondary" onClick={onClose}>Cancel</button><button type="button" className="pw-btn pw-btn--primary" onClick={save}>Add</button></>}>
      {err && <div className="callout callout--danger" role="alert"><Icon name="alert" />{err}</div>}
      <div className="fsec__grid">
        <div className="field"><label htmlFor="we-co">Company name<span className="req" aria-hidden="true">*</span></label><input id="we-co" className="input" value={w.company} onChange={set('company')} placeholder="e.g. ABC Technologies" /></div>
        <div className="field"><label htmlFor="we-de">Designation</label><input id="we-de" className="input" value={w.designation} onChange={set('designation')} placeholder="e.g. QA Engineer" /></div>
        <div className="field"><label htmlFor="we-fr">From (year)</label><input id="we-fr" className="input" inputMode="numeric" value={w.from} onChange={set('from')} placeholder="2022" /></div>
        <div className="field"><label htmlFor="we-to">To (year)</label><input id="we-to" className="input" inputMode="numeric" value={w.to} onChange={set('to')} placeholder="Leave empty if current" /></div>
      </div>
    </Modal>
  );
}

/* ---------- page ---------- */
export default function Profile() {
  const { data, loading, error } = useApi('/candidate/profile');
  const { data: meta } = useApi('/meta/skills');
  const { user: authUser, setUser } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const fileRef = useRef(null);
  const [f, setF] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState(null);
  const [completion, setCompletion] = useState(0);
  const [workOpen, setWorkOpen] = useState(false);
  const [othersOpen, setOthersOpen] = useState(false);
  const [cityOther, setCityOther] = useState(false);
  const [otherText, setOtherText] = useState('');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  // Opened from "Upload resume" (apply prompt or dashboard nudge): scroll to the resume box.
  useEffect(() => {
    if (f && window.location.hash === '#resume') setTimeout(() => document.getElementById('resume')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  }, [!!f]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (data) { setF(fromUser(data.user)); setCompletion(data.user.profileCompleteness || 0); }
  }, [data]);

  const skillSuggestions = useMemo(
    () => {
      // Only skills the super admin has verified. One entry per skill, ignoring case.
      const seen = new Map();
      (meta?.verifiedSkills || [])
        .forEach((s) => { const k = String(s).trim().toLowerCase(); if (k && !seen.has(k)) seen.set(k, String(s).trim()); });
      return [...seen.values()].sort((a, b) => a.localeCompare(b));
    },
    [meta]
  );

  if (loading || !f) return error ? <div className="pw-container" style={{ padding: 48 }}><ErrorBox error={error} /></div> : <Spinner />;

  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); if (errors[k]) setErrors({ ...errors, [k]: undefined }); };
  const setEdu = (i, k) => (e) => {
    const v = k === 'passingYear' ? e.target.value.replace(/\D/g, '').slice(0, 4) : e.target.value;
    setF({ ...f, education: f.education.map((x, j) => (j === i ? { ...x, [k]: v } : x)) });
    if (i === 0 && errors[`edu0.${k}`]) setErrors({ ...errors, [`edu0.${k}`]: undefined });
  };
  const setProject = (i, k) => (e) => {
    setF({ ...f, projects: f.projects.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) });
    if (errors[`proj${i}.${k}`]) setErrors({ ...errors, [`proj${i}.${k}`]: undefined });
  };
  const removeProject = (i) => { const rest = f.projects.filter((_, j) => j !== i); setF({ ...f, projects: rest.length ? rest : [blankProject()] }); setErrors({}); };
  const setSkills = (skills) => { setF((cur) => ({ ...cur, skills })); if (errors.skills) setErrors({ ...errors, skills: undefined }); };
  function closeOthers() {
    setOthersOpen(false);
    setOtherText('');
    setTimeout(() => document.getElementById('p-skills')?.focus(), 0);
  }
  function addOtherSkills() {
    const typed = otherText.split(',').map((s) => s.trim().slice(0, 40)).filter(Boolean);
    if (!typed.length) return;
    const next = [...f.skills];
    let full = false;
    typed.forEach((s) => {
      if (hasSkill(next, s)) return;
      if (next.length < 30) next.push(s); else full = true;
    });
    if (full) toast('You can add up to 30 skills', 'error');
    setSkills(next);
    closeOthers();
  }
  const cities = CITIES[f.state] || [];
  // "Other city": a city not in the list is typed in. Saved cities not in the list open in this mode.
  const showOtherCity = cityOther || (!!f.city && !cities.includes(f.city));
  const qualOptions = (cur) => (cur && !QUALIFICATIONS.includes(cur) ? [cur, ...QUALIFICATIONS] : QUALIFICATIONS);

  async function pickPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast('Choose a JPG, PNG or WEBP image', 'error');
    if (file.size > 2 * 1024 * 1024) return toast('The photo must be 2 MB or smaller', 'error');
    try { const avatar = await resizeImage(file); setF((cur) => ({ ...cur, avatar })); }
    catch (e2) { toast(e2.message, 'error'); }
  }

  async function save(mode) {
    setErr(null);
    const projErr = projectErrors(f);
    if (mode !== 'submit' && Object.keys(projErr).length) {
      setErrors(projErr);
      const [k] = Object.keys(projErr); const [, i, field] = k.match(/^proj(\d+)\.(\w+)$/);
      document.getElementById(`p-proj${i}-${field === 'title' ? 't' : 'l'}`)?.focus();
      toast('Check your project details', 'error');
      return;
    }
    if (mode === 'submit') {
      const found = { ...requiredErrors(f), ...projErr };
      setErrors(found);
      const first = Object.keys(found)[0];
      if (first) {
        const pm = first.match(/^proj(\d+)\.(\w+)$/);
        const id = pm ? `p-proj${pm[1]}-${pm[2] === 'title' ? 't' : 'l'}` : { 'edu0.qualification': 'p-edu0-q', 'edu0.institution': 'p-edu0-i', 'edu0.passingYear': 'p-edu0-y', skills: 'p-skills' }[first] || `p-${first}`;
        document.getElementById(id)?.focus();
        toast('Fill in the required fields', 'error');
        return;
      }
    }
    setBusy(mode);
    try {
      const body = {
        name: `${f.firstName.trim()} ${f.lastName.trim()}`.trim(),
        phone: f.phone.trim(), githubUrl: f.githubUrl.trim(), linkedinUrl: f.linkedinUrl.trim(), avatar: f.avatar,
        experienceYears: Number(f.experienceYears) || 0, skills: f.skills, domain: f.domain,
        workExperience: f.workExperience,
        country: f.country, state: f.state, city: f.city.trim(), pinCode: f.pinCode.trim(), address: f.address,
        education: f.education.map((x) => ({ ...x, passingYear: x.passingYear ? Number(x.passingYear) : undefined })),
        projects: f.projects.filter(hasContent).map((p) => ({ title: p.title.trim(), link: p.link.trim(), technologies: p.technologies.trim(), description: p.description.trim() })),
        about: f.about
      };
      if (mode === 'submit') body.complete = true;
      const firstTime = !!authUser?.profilePending;
      const { user } = await api('/candidate/profile', { method: 'PUT', body });
      setUser(user);
      setCompletion(user.profileCompleteness || 0);
      toast(mode === 'submit' ? 'Profile submitted' : 'Draft saved');
      // First-time setup: next stop is choosing a plan if there is none yet, then the dashboard.
      if (mode === 'submit') nav(firstTime && needsPlan(user) ? '/plans' : '/candidate', { replace: firstTime });
    } catch (e2) { setErr(e2); window.scrollTo({ top: 0, behavior: 'smooth' }); } finally { setBusy(''); }
  }

  async function changePw(e) {
    e.preventDefault();
    if (pw.newPassword.length < 8) return toast('New password must be at least 8 characters', 'error');
    if (pw.newPassword !== pw.confirmPassword) return toast('New password and confirm password do not match', 'error');
    try { await api('/auth/change-password', { method: 'POST', body: { currentPassword: pw.currentPassword, newPassword: pw.newPassword } }); setPw({ currentPassword: '', newPassword: '', confirmPassword: '' }); toast('Password changed'); }
    catch (e2) { toast(e2.message, 'error'); }
  }

  return (
    <div className="cp-page">
      <div className="pw-container cp-wrap">
        <div className="cp-top">
          <div className="cp-title">
            <button type="button" className="cp-back" onClick={() => nav(-1)} aria-label="Go back"><Icon name="arrowLeft" size={22} /></button>
            <div><h1 className="cp-title__h">Candidate Profile</h1><p className="pw-support">{authUser?.profilePending ? 'Welcome! Complete your profile first: fill in the required fields and press Submit.' : 'Add or update your details to complete your profile.'}</p></div>
          </div>
          <div className="cp-progress">
            <span className="cp-progress__label">Profile Completion</span>
            <div className="cp-progress__row">
              <div className="cp-progress__track" role="progressbar" aria-label="Profile completion" aria-valuenow={completion} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${completion}%` }} /></div>
              <strong className="cp-progress__value">{completion}%</strong>
            </div>
          </div>
        </div>

        <ErrorBox error={err} />

        <form className="cp-grid" noValidate onSubmit={(e) => { e.preventDefault(); save('submit'); }}>
          {/* ---------- personal ---------- */}
          <section className="pw-card cp-card cp-span-12 cp-personal" aria-labelledby="h-personal">
            <div className="cp-photo">
              <div className="cp-photo__frame">
                {f.avatar ? <img src={f.avatar} alt="Profile photo" /> : <span className="cp-photo__initials" aria-hidden="true">{initials(`${f.firstName} ${f.lastName}`)}</span>}
                <button type="button" className="cp-photo__cam" onClick={() => fileRef.current?.click()} aria-label="Change photo"><Icon name="camera" size={16} /></button>
              </div>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pickPhoto} />
              <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm cp-soft-btn" onClick={() => fileRef.current?.click()}><Icon name="upload" size={16} />Upload Photo</button>
              <span className="hint">JPG, PNG (Max 2MB)</span>
              {f.avatar && <button type="button" className="cp-link-btn" onClick={() => setF({ ...f, avatar: '' })}>Remove photo</button>}
            </div>
            <div className="cp-personal__body">
              <h2 className="cp-head" id="h-personal"><span className="cp-head__icon"><Icon name="user" size={18} /></span>Personal Information</h2>
              <div className="cp-fields cp-fields--3">
                <Field id="p-firstName" label="First Name" required error={errors.firstName}><input id="p-firstName" className="input" value={f.firstName} onChange={set('firstName')} autoComplete="given-name" {...errProps('p-firstName', errors.firstName)} /></Field>
                <Field id="p-lastName" label="Last Name" required error={errors.lastName}><input id="p-lastName" className="input" value={f.lastName} onChange={set('lastName')} autoComplete="family-name" {...errProps('p-lastName', errors.lastName)} /></Field>
                <Field id="p-email" label="Email Address" required hint="Your login email can’t be changed."><input id="p-email" className="input" value={f.email} readOnly disabled aria-readonly="true" /></Field>
                <Field id="p-phone" label="Mobile Number" required error={errors.phone}><input id="p-phone" className="input" type="tel" value={f.phone} onChange={set('phone')} placeholder="+91 98765 43210" autoComplete="tel" {...errProps('p-phone', errors.phone)} /></Field>
                <Field id="p-gh" label="GitHub URL (Optional)"><div className="cp-icon-input"><Icon name="github" size={18} /><input id="p-gh" className="input" value={f.githubUrl} onChange={set('githubUrl')} placeholder="https://github.com/username" /></div></Field>
                <Field id="p-li" label="LinkedIn URL (Optional)"><div className="cp-icon-input"><Icon name="linkedin" size={18} /><input id="p-li" className="input" value={f.linkedinUrl} onChange={set('linkedinUrl')} placeholder="https://www.linkedin.com/in/username" /></div></Field>
              </div>
            </div>
          </section>

          {/* ---------- professional ---------- */}
          <section className="pw-card cp-card cp-span-8" aria-labelledby="h-pro">
            <CardHead icon="briefcase"><span id="h-pro">Professional Information</span></CardHead>
            <div className="cp-fields cp-fields--pro">
              <Field id="p-domain" label="Domain" required error={errors.domain} hint="Your line of work. You also get skill tests for this domain.">
                <select id="p-domain" className="select" value={f.domain} onChange={set('domain')} {...errProps('p-domain', errors.domain)}>
                  <option value="">Select your domain</option>
                  {DOMAINS.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
                </select>
              </Field>
              <Field id="p-experienceYears" label="Total Work Experience" required>
                <select id="p-experienceYears" className="select" value={f.experienceYears} onChange={set('experienceYears')}>{EXPERIENCE.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              </Field>
              <Field id="p-skills" label="Skills" required error={errors.skills} className="cp-col-full" hint="Your skill tests are made from these skills.">
                <SkillPicker id="p-skills" value={f.skills} suggestions={skillSuggestions} error={errors.skills} onChange={setSkills}
                  onOthers={() => { setOthersOpen(true); setTimeout(() => document.getElementById('p-other')?.focus(), 0); }} />
              </Field>
              {othersOpen && (
                <div className="field cp-others">
                  <div className="row-between">
                    <label htmlFor="p-other">Add Other Skills</label>
                    <button type="button" className="cp-close" aria-label="Close other skills" title="Close" onClick={closeOthers}><Icon name="close" size={18} /></button>
                  </div>
                  <div className="cp-others__row">
                    <input id="p-other" className="input" value={otherText} onChange={(e) => setOtherText(e.target.value.slice(0, 60))} placeholder="Enter a skill (e.g. SQL, API Testing) and press Enter" aria-describedby="p-other-hint"
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOtherSkills(); } else if (e.key === 'Escape') closeOthers(); }} />
                    <button type="button" className="pw-btn pw-btn--secondary cp-soft-btn" onClick={addOtherSkills} disabled={!otherText.trim()}><Icon name="plus" size={16} />Add</button>
                  </div>
                  <span className="hint" id="p-other-hint">Press Enter to add. Separate several skills with commas.</span>
                </div>
              )}
            </div>
            <div className="stack-4">
                <span className="cp-subhead"><Icon name="briefcase" size={16} />Work Experience Details</span>
                <div className="cp-table">
                  <table className="table">
                    <thead><tr><th>Company Name</th><th>Designation</th><th>Experience Period</th><th className="cp-table__act">Action</th></tr></thead>
                    <tbody>
                      {f.workExperience.length === 0 && <tr><td colSpan={4} className="cp-table__empty">No work experience added. Freshers can leave this empty.</td></tr>}
                      {f.workExperience.map((w, i) => (
                        <tr key={i}>
                          <td>{w.company}</td><td>{w.designation || '—'}</td>
                          <td>{w.from || w.to ? `${w.from || '—'} – ${w.to || 'Present'}` : '—'}</td>
                          <td className="cp-table__act"><button type="button" className="cp-del" aria-label={`Remove ${w.company}`} onClick={() => setF({ ...f, workExperience: f.workExperience.filter((_, j) => j !== i) })}><Icon name="trash" size={17} /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div><button type="button" className="pw-btn pw-btn--secondary pw-btn--sm cp-soft-btn" onClick={() => setWorkOpen(true)}><Icon name="plus" size={16} />Add Work Experience</button></div>
          </div>
          </section>

          {/* ---------- address ---------- */}
          <section className="pw-card cp-card cp-span-4" aria-labelledby="h-addr">
            <CardHead icon="mapPin"><span id="h-addr">Address Information</span></CardHead>
            <div className="cp-fields cp-fields--2">
              <Field id="p-country" label="Country" required error={errors.country}>
                <select id="p-country" className="select" value={f.country} onChange={set('country')} {...errProps('p-country', errors.country)}><option value="India">India</option></select>
              </Field>
              <Field id="p-state" label="State" required error={errors.state}>
                <select id="p-state" className="select" value={f.state} onChange={(e) => { setF({ ...f, state: e.target.value, city: '' }); setCityOther(false); setErrors({ ...errors, state: undefined }); }} {...errProps('p-state', errors.state)}>
                  <option value="">Select state</option>
                  {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </Field>
              <Field id="p-city" label="City" required error={errors.city}>
                <select id="p-city" className="select" disabled={!f.state} value={showOtherCity ? '__other' : f.city}
                  onChange={(e) => { const v = e.target.value; if (v === '__other') { setCityOther(true); setF({ ...f, city: '' }); } else { setCityOther(false); setF({ ...f, city: v }); } setErrors({ ...errors, city: undefined }); }}
                  {...errProps('p-city', errors.city)}>
                  <option value="">{f.state ? 'Select city' : 'Select a state first'}</option>
                  {cities.map((c) => <option key={c} value={c}>{c}</option>)}
                  {f.state && <option value="__other">Other city</option>}
                </select>
                {showOtherCity && <input id="p-city-other" className="input" style={{ marginTop: 'var(--space-2)' }} aria-label="Type your city" value={f.city} onChange={set('city')} placeholder="Type your city" maxLength={60} autoComplete="address-level2" autoFocus={cityOther} />}
              </Field>
              <Field id="p-pinCode" label="PIN Code" required error={errors.pinCode}>
                <input id="p-pinCode" className="input" inputMode="numeric" maxLength={6} value={f.pinCode} onChange={(e) => { setF({ ...f, pinCode: e.target.value.replace(/\D/g, '') }); setErrors({ ...errors, pinCode: undefined }); }} placeholder="226001" autoComplete="postal-code" {...errProps('p-pinCode', errors.pinCode)} />
              </Field>
              <Field id="p-address" label="Full Address" required error={errors.address} className="cp-col-full">
                <textarea id="p-address" className="textarea cp-textarea-sm" maxLength={300} value={f.address} onChange={set('address')} placeholder="House no., street, area" autoComplete="street-address" {...errProps('p-address', errors.address)} />
              </Field>
            </div>
          </section>

          {/* ---------- education ---------- */}
          <section className="pw-card cp-card cp-span-7" aria-labelledby="h-edu">
            <CardHead icon="graduation"><span id="h-edu">Education Details</span></CardHead>
            {f.education.map((ed, i) => {
              const e = (k) => (i === 0 ? errors[`edu0.${k}`] : undefined);
              const id = (k) => `p-edu${i}-${k}`;
              return (
                <div key={i} className={i > 0 ? 'cp-edu-extra' : ''}>
                  {i > 0 && (
                    <div className="row-between cp-edu-extra__head">
                      <span className="cp-subhead">Education {i + 1}</span>
                      <button type="button" className="cp-link-btn cp-link-btn--danger" onClick={() => setF({ ...f, education: f.education.filter((_, j) => j !== i) })}><Icon name="trash" size={15} />Remove</button>
                    </div>
                  )}
                  <div className="cp-fields cp-fields--2">
                    <Field id={id('q')} label={i === 0 ? 'Highest Qualification' : 'Qualification'} required={i === 0} error={e('qualification')}>
                      <select id={id('q')} className="select" value={ed.qualification} onChange={setEdu(i, 'qualification')} {...errProps(id('q'), e('qualification'))}>
                        <option value="">Select qualification</option>
                        {qualOptions(ed.qualification).map((q) => <option key={q} value={q}>{q}</option>)}
                      </select>
                    </Field>
                    <Field id={id('i')} label="Institution / University" required={i === 0} error={e('institution')}>
                      <input id={id('i')} className="input" value={ed.institution} onChange={setEdu(i, 'institution')} placeholder="e.g. Dr. A.P.J. Abdul Kalam Tech. Univ." {...errProps(id('i'), e('institution'))} />
                    </Field>
                    <Field id={id('s')} label="Specialization">
                      <input id={id('s')} className="input" value={ed.specialization} onChange={setEdu(i, 'specialization')} placeholder="e.g. Computer Science" />
                    </Field>
                    <Field id={id('y')} label="Passing Year" required={i === 0} error={e('passingYear')}>
                      <input id={id('y')} className="input" inputMode="numeric" value={ed.passingYear} onChange={setEdu(i, 'passingYear')} placeholder="2026" {...errProps(id('y'), e('passingYear'))} />
                    </Field>
                  </div>
                </div>
              );
            })}
            {f.education.length < 10 && (
              <div><button type="button" className="pw-btn pw-btn--secondary pw-btn--sm cp-soft-btn" onClick={() => setF({ ...f, education: [...f.education, blankEdu()] })}><Icon name="plus" size={16} />Add More Education</button></div>
            )}
          </section>

          {/* ---------- additional ---------- */}
          <section className="pw-card cp-card cp-span-5" aria-labelledby="h-add">
            <CardHead icon="info"><span id="h-add">Additional Information</span></CardHead>
            <ResumeUpload />
            <Link className="cp-resume-ai cp-resume-ai--free" to="/candidate/resume-builder">
              <span className="cp-resume-ai__icon"><Icon name="file" size={20} /></span>
              <span className="cp-resume-ai__text"><strong>Generate resume from profile</strong><span>A ready resume from your details. Edit it, download PDF or use it to apply.</span></span>
              <Icon name="chevronRight" size={18} />
            </Link>
            <Link className="cp-resume-ai" to="/candidate/resume">
              <span className="cp-resume-ai__icon"><Icon name="zap" size={20} /></span>
              <span className="cp-resume-ai__text"><strong>AI Resume Builder + ATS Checker <span className="rz-pro">PRO</span></strong><span>Check your ATS score, find missing keywords, tailor or build your resume.</span></span>
              <Icon name="chevronRight" size={18} />
            </Link>
            <Field id="p-about" label="Add Other Details">
              <textarea id="p-about" className="textarea" value={f.about} onChange={set('about')} maxLength={ABOUT_MAX} placeholder="Any additional information about yourself…" />
              <span className="cp-count" aria-live="polite">{f.about.length}/{ABOUT_MAX}</span>
            </Field>
          </section>

          {/* ---------- projects ---------- */}
          <section className="pw-card cp-card cp-span-12" id="projects" aria-labelledby="h-proj">
            <CardHead icon="code"><span id="h-proj">Projects</span></CardHead>
            <p className="pw-support cp-proj-intro">Add projects you have built: college, personal, internship or freelance. Employers and Resume AI use them.</p>
            {f.projects.map((p, i) => {
              const e = (k) => errors[`proj${i}.${k}`];
              const id = (k) => `p-proj${i}-${k}`;
              return (
                <div key={i} className={i > 0 ? 'cp-edu-extra' : ''}>
                  <div className="row-between cp-edu-extra__head">
                    <span className="cp-subhead">Project {i + 1}</span>
                    {(f.projects.length > 1 || hasContent(p)) && <button type="button" className="cp-link-btn cp-link-btn--danger" onClick={() => removeProject(i)}><Icon name="trash" size={15} />Remove</button>}
                  </div>
                  <div className="cp-fields cp-fields--3">
                    <Field id={id('t')} label="Project Title" required={hasContent(p)} error={e('title')}>
                      <input id={id('t')} className="input" maxLength={120} value={p.title} onChange={setProject(i, 'title')} placeholder="e.g. Food Delivery App" {...errProps(id('t'), e('title'))} />
                    </Field>
                    <Field id={id('l')} label="Project Link" error={e('link')}>
                      <input id={id('l')} className="input" maxLength={300} value={p.link} onChange={setProject(i, 'link')} placeholder="https://github.com/…" {...errProps(id('l'), e('link'))} />
                    </Field>
                    <Field id={id('k')} label="Technologies Used">
                      <input id={id('k')} className="input" maxLength={200} value={p.technologies} onChange={setProject(i, 'technologies')} placeholder="e.g. React, Node.js, MongoDB" />
                    </Field>
                    <Field id={id('d')} label="Description" className="cp-span-all">
                      <textarea id={id('d')} className="textarea" maxLength={PROJECT_DESC_MAX} value={p.description} onChange={setProject(i, 'description')} placeholder="What does it do, what was your role, and what was the result? e.g. Built the order tracking screens; 200+ students used it in college." />
                      <span className="cp-count" aria-live="polite">{p.description.length}/{PROJECT_DESC_MAX}</span>
                    </Field>
                  </div>
                </div>
              );
            })}
            {f.projects.length < 10 && (
              <div><button type="button" className="pw-btn pw-btn--secondary pw-btn--sm cp-soft-btn" onClick={() => setF({ ...f, projects: [...f.projects, blankProject()] })}><Icon name="plus" size={16} />Add More Projects</button></div>
            )}
          </section>

          {/* ---------- actions ---------- */}
          <div className="cp-span-12 cp-actions">
            <button type="button" className="pw-btn pw-btn--secondary cp-outline-btn" disabled={!!busy} onClick={() => save('draft')}><Icon name="save" size={18} />{busy === 'draft' ? 'Saving…' : 'Save as Draft'}</button>
            <div className="row">
              <button type="button" className="pw-btn pw-btn--secondary" onClick={() => nav('/candidate')}>Cancel</button>
              <button type="submit" className="pw-btn pw-btn--primary" disabled={!!busy}><Icon name="send" size={18} />{busy === 'submit' ? 'Submitting…' : 'Submit Profile'}</button>
            </div>
          </div>
        </form>

        <form className="pw-card cp-card stack-4" onSubmit={changePw}>
          <CardHead icon="shield">Change Password</CardHead>
          <div className="cp-fields cp-fields--pw">
            <div className="field"><label htmlFor="pw-cur">Current password</label><PasswordInput id="pw-cur" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></div>
            <div className="field"><label htmlFor="pw-new">New password</label><PasswordInput id="pw-new" autoComplete="new-password" minLength={8} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></div>
            <div className="field"><label htmlFor="pw-confirm">Confirm password</label><PasswordInput id="pw-confirm" autoComplete="new-password" minLength={8} value={pw.confirmPassword} onChange={(e) => setPw({ ...pw, confirmPassword: e.target.value })} />{pw.confirmPassword && pw.confirmPassword !== pw.newPassword && <span className="field-error" role="alert">Passwords do not match</span>}</div>
            <div className="cp-pw-btn"><button className="pw-btn pw-btn--secondary">Update password</button></div>
          </div>
        </form>
      </div>

      {workOpen && <WorkModal onClose={() => setWorkOpen(false)} onSave={(w) => { setF({ ...f, workExperience: [...f.workExperience, w] }); setWorkOpen(false); }} />}
    </div>
  );
}
