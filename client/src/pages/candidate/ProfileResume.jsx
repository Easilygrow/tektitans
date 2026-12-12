// Resume from profile: free for every candidate. The profile becomes a ready resume (no AI) that can be edited,
// downloaded as PDF and set as the profile resume. Paid and promo plans can also have AI improve it (Resume AI builder).
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { useApi } from '../../api/hooks';
import { useAuth } from '../../api/auth';
import { isPlanActive } from '../../components/Layouts';
import { ErrorBox, Icon, Spinner, useToast } from '../../components/ui';
import { Editor, Paper, downloadPdf, setAsProfileResume } from './ResumeAi';

// Same rule as the server: a running paid plan or promo code plan; not the free trial.
const isPro = (sub) => isPlanActive(sub) && (sub.plan === 'promo' || Number(sub.price) > 0);

export default function ProfileResume() {
  const { data, loading, error, reload } = useApi('/candidate/resume/from-profile');
  const { user, setUser } = useAuth();
  const [resume, setResume] = useState(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState(null);
  const toast = useToast();
  const nav = useNavigate();
  const pro = isPro(user?.subscription);
  useEffect(() => { if (data) setResume(data.resume); }, [data]);

  const run = async (key, fn) => {
    setBusy(key); setActionError(null);
    try { await fn(); } catch (e) { setActionError(e); } finally { setBusy(''); }
  };
  const pdf = () => run('pdf', () => downloadPdf(resume));
  const useForProfile = () => {
    if (user?.resume?.name && !window.confirm('Replace your current profile resume with this one? Employers get it when you apply for jobs.')) return;
    run('profile', async () => { const { user: u } = await setAsProfileResume(resume); setUser(u); toast('Saved as your profile resume'); });
  };
  const improve = () => run('ai', async () => {
    const r = await api('/resume-ai/build', { method: 'POST', body: { extra: '' } });
    nav(`/candidate/resume/${r.report._id}`);
  });

  if (loading && !data) return <Spinner />;
  if (error) return <div className="pw-container" style={{ padding: 48 }}><ErrorBox error={error} onRetry={reload} /></div>;
  if (!resume) return <Spinner />;
  if (busy === 'ai') {
    return (
      <div className="pw-container" style={{ paddingBlock: 48, maxWidth: 720 }}>
        <div className="pw-card stack-4" style={{ textAlign: 'center' }} role="status">
          <div className="spinner" style={{ marginInline: 'auto' }} />
          <h1 className="pw-h4">AI is improving your resume</h1>
          <p className="pw-support">This takes about 20 to 40 seconds. Please keep this page open.</p>
        </div>
      </div>
    );
  }
  return (
    <div className="pw-container" style={{ paddingBlock: 'var(--space-12) var(--space-20)' }}>
      <div className="stack-6" style={{ maxWidth: 900, marginInline: 'auto' }}>
        <div className="page-head">
          <div>
            <h1 className="pw-h2">Resume from your profile</h1>
            <p className="pw-support">Made from your profile details. Edit it, download it as PDF, or use it as the resume you send to employers.</p>
          </div>
          <Link className="pw-btn pw-btn--secondary" to="/candidate/profile"><Icon name="arrowLeft" size={18} />My profile</Link>
        </div>

        {data.missing.length > 0 && (
          <div className="callout callout--muted"><Icon name="info" /><span>For a stronger resume, add to your profile: <strong>{data.missing.join(', ')}</strong>. <Link to="/candidate/profile">Update profile</Link></span></div>
        )}

        <section className="pw-card rz-pro-card" aria-labelledby="pr-ai">
          <span className="cp-resume-ai__icon"><Icon name="zap" size={20} /></span>
          <div className="stack-1" style={{ flex: 1, minWidth: 0 }}>
            <h2 id="pr-ai" className="pw-h4">Improve it with AI <span className="rz-pro">PRO</span></h2>
            <p className="pw-support" style={{ fontSize: 14 }}>AI writes a summary and results-focused bullets from your profile and gives you an ATS score. It never adds details you do not have.</p>
          </div>
          {pro
            ? <button type="button" className="pw-btn pw-btn--primary" disabled={!!busy} onClick={improve}><Icon name="zap" size={18} />Improve with AI</button>
            : <Link className="pw-btn pw-btn--secondary" to="/plans"><Icon name="key" size={18} />Upgrade or use promo code</Link>}
        </section>

        <ErrorBox error={actionError} />
        <section className="stack-4" aria-labelledby="pr-res">
          <div className="row-between" style={{ flexWrap: 'wrap' }}>
            <h2 id="pr-res" className="pw-h3">Your resume</h2>
            {!editing && <div className="row" style={{ flexWrap: 'wrap' }}>
              <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" onClick={() => setEditing(true)}><Icon name="edit" size={16} />Edit</button>
              <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" disabled={!!busy} onClick={useForProfile}><Icon name="user" size={16} />{busy === 'profile' ? 'Saving…' : 'Set as profile resume'}</button>
              <button type="button" className="pw-btn pw-btn--primary pw-btn--sm" disabled={!!busy} onClick={pdf}><Icon name="download" size={16} />{busy === 'pdf' ? 'Preparing…' : 'Download PDF'}</button>
            </div>}
          </div>
          {editing
            ? <Editor r={resume} saveLabel="Done" onSave={(r) => { setResume(r); setEditing(false); }} onCancel={() => setEditing(false)} />
            : <Paper r={resume} />}
          {!editing && <p className="hint rz-hint">Edits here change only this resume, not your profile. To keep them, download the PDF or set it as your profile resume.</p>}
        </section>
      </div>
    </div>
  );
}
