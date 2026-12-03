import { useEffect, useState } from 'react';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { useAuth } from '../../api/auth';
import { ErrorBox, Icon, Spinner, useToast } from '../../components/ui';

const FIELDS = ['name', 'phone', 'city', 'degree', 'college', 'graduationYear', 'experienceYears', 'projectLink', 'resumeUrl', 'about'];

export default function Profile() {
  const { data, loading, error } = useApi('/candidate/profile');
  const { setUser } = useAuth();
  const toast = useToast();
  const [f, setF] = useState(null);
  const [skillInput, setSkillInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });

  useEffect(() => {
    if (data) setF({ ...Object.fromEntries(FIELDS.map((k) => [k, data.user[k] ?? ''])), skills: data.user.skills || [] });
  }, [data]);
  if (loading || !f) return error ? <div className="pw-container" style={{ padding: 48 }}><ErrorBox error={error} /></div> : <Spinner />;

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const addSkill = () => {
    const s = skillInput.trim();
    if (s && !f.skills.some((x) => x.toLowerCase() === s.toLowerCase())) setF({ ...f, skills: [...f.skills, s] });
    setSkillInput('');
  };

  async function save(e) {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const body = { ...f, graduationYear: f.graduationYear ? Number(f.graduationYear) : undefined, experienceYears: Number(f.experienceYears) || 0 };
      Object.keys(body).forEach((k) => body[k] === '' && delete body[k]);
      const { user } = await api('/candidate/profile', { method: 'PUT', body });
      setUser(user); toast('Profile saved');
    } catch (e2) { setErr(e2); } finally { setBusy(false); }
  }
  async function changePw(e) {
    e.preventDefault();
    try { await api('/auth/change-password', { method: 'POST', body: pw }); setPw({ currentPassword: '', newPassword: '' }); toast('Password changed'); }
    catch (e2) { toast(e2.message, 'error'); }
  }

  return (
    <div className="pw-container" style={{ paddingBlock: 'var(--space-12) var(--space-20)', maxWidth: 960 }}>
      <form className="stack-6" onSubmit={save}>
        <div className="page-head"><div><h1 className="pw-h2">My profile</h1><p className="pw-support">Employers see this with your verified skill scores. Profile {data.user.profileCompleteness}% complete.</p></div></div>
        <ErrorBox error={err} />
        <section className="pw-card stack-6">
          <h2 className="pw-h4">Basic details</h2>
          <div className="form-grid">
            <div className="field"><label htmlFor="p-name">Full name</label><input id="p-name" className="input" value={f.name} onChange={set('name')} required /></div>
            <div className="field"><label htmlFor="p-phone">Mobile number</label><input id="p-phone" className="input" value={f.phone} onChange={set('phone')} placeholder="+91" /></div>
            <div className="field"><label htmlFor="p-city">City</label><input id="p-city" className="input" value={f.city} onChange={set('city')} placeholder="e.g. Pune" /></div>
            <div className="field"><label htmlFor="p-exp">Experience (years)</label><select id="p-exp" className="select" value={f.experienceYears} onChange={set('experienceYears')}><option value="0">Fresher</option><option value="1">1 year</option><option value="2">2 years</option></select></div>
          </div>
        </section>
        <section className="pw-card stack-6">
          <h2 className="pw-h4">Education</h2>
          <div className="form-grid">
            <div className="field"><label htmlFor="p-deg">Degree</label><input id="p-deg" className="input" list="degrees" value={f.degree} onChange={set('degree')} /><datalist id="degrees">{['B.Tech CSE', 'B.Tech IT', 'B.E.', 'BCA', 'MCA', 'B.Sc CS', 'M.Tech'].map((d) => <option key={d} value={d} />)}</datalist></div>
            <div className="field"><label htmlFor="p-col">College</label><input id="p-col" className="input" value={f.college} onChange={set('college')} /></div>
            <div className="field"><label htmlFor="p-yr">Graduation year</label><input id="p-yr" className="input" inputMode="numeric" value={f.graduationYear} onChange={set('graduationYear')} placeholder="2026" /></div>
          </div>
        </section>
        <section className="pw-card stack-6">
          <h2 className="pw-h4">Skills &amp; links</h2>
          <div className="field">
            <label htmlFor="p-skill">Skills</label>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input id="p-skill" className="input" value={skillInput} onChange={(e) => setSkillInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSkill(); } }} placeholder="e.g. Java" />
              <button type="button" className="pw-btn pw-btn--secondary" onClick={addSkill}>Add</button>
            </div>
            <div className="chips">{f.skills.map((s) => (
              <button type="button" key={s} className="chip" onClick={() => setF({ ...f, skills: f.skills.filter((x) => x !== s) })} aria-label={`Remove ${s}`}>{s}<Icon name="close" size={14} /></button>
            ))}</div>
          </div>
          <div className="form-grid">
            <div className="field"><label htmlFor="p-proj">Project link</label><input id="p-proj" className="input" value={f.projectLink} onChange={set('projectLink')} placeholder="https://github.com/…" /></div>
            <div className="field"><label htmlFor="p-cv">Resume link</label><input id="p-cv" className="input" value={f.resumeUrl} onChange={set('resumeUrl')} placeholder="https://drive.google.com/…" /><span className="hint">Share a view-only link to your resume PDF.</span></div>
          </div>
          <div className="field"><label htmlFor="p-about">About you</label><textarea id="p-about" className="textarea" value={f.about} onChange={set('about')} maxLength={800} /></div>
        </section>
        <div className="pw-actions"><button className="pw-btn pw-btn--primary pw-btn--lg" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button></div>
      </form>
      <form className="pw-card stack-4" style={{ marginTop: 'var(--space-8)' }} onSubmit={changePw}>
        <h2 className="pw-h4">Change password</h2>
        <div className="form-grid">
          <div className="field"><label htmlFor="pw-cur">Current password</label><input id="pw-cur" type="password" className="input" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></div>
          <div className="field"><label htmlFor="pw-new">New password</label><input id="pw-new" type="password" className="input" autoComplete="new-password" minLength={8} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></div>
        </div>
        <div><button className="pw-btn pw-btn--secondary">Update password</button></div>
      </form>
    </div>
  );
}
