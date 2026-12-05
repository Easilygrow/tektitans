import { useRef, useState } from 'react';
import { api, download } from '../api/client';
import { useAuth } from '../api/auth';
import { Icon, useToast } from './ui';

const ACCEPT = '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MAX = 2 * 1024 * 1024;
const kb = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// Candidate resume: upload, replace, download or remove. A resume is needed to apply for jobs.
export default function ResumeUpload() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const r = user?.resume;

  async function send(file) {
    if (!file) return;
    if (!/\.(pdf|docx?)$/i.test(file.name)) return toast('Upload your resume as a PDF or Word (.doc, .docx) file', 'error');
    if (file.size > MAX) return toast('The file is too large. Upload a file under 2 MB.', 'error');
    const form = new FormData(); form.append('file', file);
    setBusy(true);
    try { const { user: u } = await api('/candidate/resume', { method: 'POST', form }); setUser(u); toast('Resume uploaded'); }
    catch (e) { toast(e.message, 'error'); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  }
  async function remove() {
    setBusy(true);
    try { const { user: u } = await api('/candidate/resume', { method: 'DELETE' }); setUser(u); toast('Resume removed. Upload one again to apply for jobs.'); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }
  const get = () => download(`/resumes/${user._id}`, r.name).catch((e) => toast(e.message, 'error'));

  return (
    <div className="field" id="resume">
      <span className="field-label">Resume<span className="req" aria-hidden="true">*</span></span>
      <input ref={input} type="file" accept={ACCEPT} hidden onChange={(e) => send(e.target.files?.[0])} />
      {r?.name ? (
        <div className="ru-file">
          <span className="ru-file__icon"><Icon name="file" size={22} /></span>
          <div className="ru-file__info"><strong title={r.name}>{r.name}</strong><span>{kb(r.size || 0)}{r.uploadedAt ? ` · uploaded ${new Date(r.uploadedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</span></div>
          <div className="ru-file__actions">
            <button type="button" className="icon-btn" title="Download" aria-label="Download resume" onClick={get}><Icon name="download" size={18} /></button>
            <button type="button" className="icon-btn" title="Replace" aria-label="Replace resume" disabled={busy} onClick={() => input.current?.click()}><Icon name="upload" size={18} /></button>
            <button type="button" className="icon-btn" title="Remove" aria-label="Remove resume" style={{ color: 'var(--danger)' }} disabled={busy} onClick={remove}><Icon name="trash" size={18} /></button>
          </div>
        </div>
      ) : (
        <button type="button" className={`ru-drop ${drag ? 'is-drag' : ''}`} disabled={busy} onClick={() => input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); send(e.dataTransfer.files?.[0]); }}>
          <Icon name="upload" size={22} />
          <strong>{busy ? 'Uploading…' : 'Upload resume'}</strong>
          <span>PDF or Word, up to 2 MB</span>
        </button>
      )}
      <span className="hint">{r?.name ? 'Employers you apply to can download this file.' : 'You need a resume to apply for jobs.'}</span>
    </div>
  );
}

// Download button for a candidate's resume (applicants table and pop-up). Falls back to an older resume link.
export function ResumeDownload({ candidate: c, compact = false }) {
  const toast = useToast();
  const link = /^https?:\/\//i.test(c?.resumeUrl || '') ? c.resumeUrl : null;
  const label = `Download resume of ${c?.name || 'candidate'}`;
  const inner = compact ? <Icon name="download" size={18} /> : <><Icon name="download" size={16} />Download resume</>;
  const cls = compact ? 'icon-btn' : 'pw-btn pw-btn--secondary pw-btn--sm';
  if (c?.resume?.name) return <button type="button" className={cls} title="Download resume" aria-label={label} onClick={() => download(`/resumes/${c._id}`, c.resume.name).catch((e) => toast(e.message, 'error'))}>{inner}</button>;
  if (link) return <a className={cls} href={link} target="_blank" rel="noopener noreferrer" title="Open resume link" aria-label={label}>{inner}</a>;
  return compact ? <span className="icon-btn is-disabled" title="No resume uploaded" aria-label="No resume uploaded"><Icon name="download" size={18} /></span> : <span className="muted">No resume uploaded</span>;
}
