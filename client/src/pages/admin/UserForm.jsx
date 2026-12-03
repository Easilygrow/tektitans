import { useRef, useState } from 'react';
import { api } from '../../api/client';
import { Icon, Modal, useToast } from '../../components/ui';

const ROLE_OPTIONS = [['candidate', 'Candidate'], ['employer', 'Employer'], ['superadmin', 'Super admin']];
const ORG = {
  candidate: { label: 'College', placeholder: 'e.g. Pune Institute of Technology' },
  employer: { label: 'Company', placeholder: 'e.g. Demo Company Pvt Ltd' },
  superadmin: { label: 'Organization', placeholder: 'e.g. Portal operations' },
  '': { label: 'Organization', placeholder: 'Select a role first' }
};
const tenDigits = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 12 && d.startsWith('91') ? d.slice(2) : d; };
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Shrinks a picked image to fit 256×256 and returns a JPEG data URL (keeps the user record small).
function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 256 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not an image we can read')); };
    img.src = url;
  });
}

function orgOf(u) {
  if (!u) return '';
  if (u.role === 'employer') return u.company?.name || '';
  if (u.role === 'candidate') return u.college || '';
  return u.organization || '';
}

function validate(f, creating) {
  const e = {};
  if (!f.name.trim()) e.name = 'Full name is required';
  if (!f.email.trim()) e.email = 'Email is required'; else if (!EMAIL_RX.test(f.email.trim())) e.email = 'Enter a valid email';
  if (creating && !f.password) e.password = 'Password is required';
  else if (f.password && f.password.length < 8) e.password = 'Use at least 8 characters';
  if (!f.role) e.role = 'Choose a role';
  if (f.phone.trim() && !/^\d{10}$/.test(f.phone.trim())) e.phone = 'Enter a 10-digit mobile number';
  if (creating && f.role === 'employer' && !f.organization.trim()) e.organization = 'Company name is required for an employer';
  return e;
}

function Field({ id, label, required, error, hint, children }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}{required && <span className="req" aria-hidden="true">*</span>}</label>
      {children}
      {error ? <span className="field-error" id={`${id}-err`}><Icon name="alert" size={14} />{error}</span> : hint && <span className="hint">{hint}</span>}
    </div>
  );
}

export default function UserForm({ user, me, onClose, onSaved }) {
  const creating = !user;
  const toast = useToast();
  const [f, setF] = useState(() => ({
    name: user?.name || '', email: user?.email || '', password: '', status: user?.status || 'active',
    role: user?.role || '', phone: tenDigits(user?.phone), designation: user?.designation || '', organization: orgOf(user), avatar: user?.avatar || ''
  }));
  const [fileName, setFileName] = useState(user?.avatar ? 'Current photo' : '');
  const [showPw, setShowPw] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const fileRef = useRef(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target ? e.target.value : e });
  const errors = tried ? validate(f, creating) : {};
  const isSelf = user && me && user._id === me._id;
  const statusLocked = f.role === 'superadmin' || isSelf;
  const org = ORG[f.role] || ORG[''];
  const inv = (k) => (errors[k] ? { 'aria-invalid': true, 'aria-describedby': `uf-${k}-err` } : {});

  async function pickPhoto(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast('Choose a JPEG, PNG or WEBP image', 'error'); return; }
    if (file.size > 10 * 1024 * 1024) { toast('That image is over 10 MB', 'error'); return; }
    try { setF((cur) => ({ ...cur, avatar: '' })); const avatar = await resizeImage(file); setF((cur) => ({ ...cur, avatar })); setFileName(file.name); }
    catch (e) { toast(e.message, 'error'); }
    finally { if (fileRef.current) fileRef.current.value = ''; }
  }

  async function save() {
    setTried(true);
    const e = validate(f, creating);
    if (Object.keys(e).length) { document.getElementById(`uf-${Object.keys(e)[0]}`)?.focus(); return; }
    setBusy(true);
    try {
      const body = { name: f.name, email: f.email, phone: f.phone, designation: f.designation, organization: f.organization, avatar: f.avatar };
      if (f.password) body.password = f.password;
      if (!statusLocked) body.status = f.status;
      if (creating) await api('/admin/users', { method: 'POST', body: { ...body, role: f.role } });
      else await api(`/admin/users/${user._id}`, { method: 'PATCH', body });
      toast(creating ? `${f.name} added` : 'Changes saved');
      onSaved();
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }

  return (
    <Modal wide title={creating ? 'Add user' : 'Edit user'} onClose={onClose}
      footer={<><button className="pw-btn pw-btn--secondary" onClick={onClose}>Cancel</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : creating ? 'Save user' : 'Save changes'}</button></>}>
      <p className="pw-support" style={{ marginTop: 'calc(var(--space-4) * -1)' }}>{creating ? 'Create a portal user and choose what they can access.' : "Update this user's account, access and profile."} Fields marked <span className="req">*</span> are required.</p>

      <section className="fsec" aria-labelledby="uf-s1">
        <h3 id="uf-s1" className="fsec__head"><span className="fsec__num">1</span>Account</h3>
        <div className="fsec__grid">
          <Field id="uf-name" label="Full name" required error={errors.name}><input id="uf-name" className="input" placeholder="e.g. Asha Devi" value={f.name} onChange={set('name')} {...inv('name')} /></Field>
          <Field id="uf-email" label="Email" required error={errors.email} hint="Used to log in"><input id="uf-email" className="input" type="email" placeholder="name@organisation.org" value={f.email} onChange={set('email')} {...inv('email')} /></Field>
          <Field id="uf-password" label={creating ? 'Password' : 'New password'} required={creating} error={errors.password} hint={creating ? 'At least 8 characters. Share it with the user privately.' : 'Leave blank to keep the current password'}>
            <div className="input-wrap">
              <input id="uf-password" className="input" type={showPw ? 'text' : 'password'} autoComplete="new-password" placeholder={creating ? 'At least 8 characters' : 'Leave blank to keep the current password'} value={f.password} onChange={set('password')} {...inv('password')} />
              <button type="button" className="icon-btn" aria-label={showPw ? 'Hide password' : 'Show password'} onClick={() => setShowPw(!showPw)}><Icon name={showPw ? 'eyeOff' : 'eye'} size={18} /></button>
            </div>
          </Field>
          <div className="field">
            <span className="field-label" id="uf-status-l">Status<span className="req" aria-hidden="true">*</span></span>
            <div className="toggle-pair" role="group" aria-labelledby="uf-status-l">
              {[['active', 'Active'], ['blocked', 'Blocked']].map(([v, l]) => <button key={v} type="button" aria-pressed={f.status === v} disabled={statusLocked && v !== f.status} onClick={() => setF({ ...f, status: v })}>{l}</button>)}
            </div>
            <span className="hint">{isSelf ? 'You cannot block your own account' : f.role === 'superadmin' ? 'Super admins are always active' : "Blocked users can't log in"}</span>
          </div>
        </div>
      </section>

      <section className="fsec" aria-labelledby="uf-s2">
        <h3 id="uf-s2" className="fsec__head"><span className="fsec__num">2</span>Role &amp; access</h3>
        <p className="pw-support" style={{ margin: 0, fontSize: 14 }}>What this user can do comes from their role.</p>
        <div className="fsec__grid">
          <Field id="uf-role" label="Role" required error={errors.role} hint={creating ? undefined : "The role can't be changed after the account is created"}>
            <select id="uf-role" className="select" value={f.role} disabled={!creating} onChange={set('role')} {...inv('role')}>
              <option value="">Select role</option>{ROLE_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
        </div>
      </section>

      <section className="fsec" aria-labelledby="uf-s3">
        <h3 id="uf-s3" className="fsec__head"><span className="fsec__num">3</span>Profile</h3>
        <div className="fsec__grid">
          <Field id="uf-phone" label="Phone" error={errors.phone}><input id="uf-phone" className="input" type="tel" inputMode="numeric" maxLength={10} placeholder="10-digit mobile number" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value.replace(/\D/g, '') })} {...inv('phone')} /></Field>
          <Field id="uf-designation" label="Designation"><input id="uf-designation" className="input" placeholder={f.role === 'candidate' ? 'e.g. Final-year student' : 'e.g. HR Manager'} value={f.designation} onChange={set('designation')} /></Field>
          <Field id="uf-organization" label={org.label} required={creating && f.role === 'employer'} error={errors.organization} hint={!creating && f.role === 'employer' ? "Renames the employer's company" : undefined}>
            <input id="uf-organization" className="input" placeholder={org.placeholder} disabled={!f.role} value={f.organization} onChange={set('organization')} {...inv('organization')} />
          </Field>
        </div>
        <div className="field">
          <span className="field-label">Profile photo</span>
          <div className="photo-pick">
            <label className={`dropzone ${over ? 'is-over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); pickPhoto(e.dataTransfer.files[0]); }}>
              <Icon name="upload" size={28} />
              <strong>Browse a photo to upload</strong>
              <span className="pw-support" style={{ fontSize: 14 }}>Click or drag a file here</span>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => pickPhoto(e.target.files[0])} />
            </label>
            <div className="photo-pick__file">
              {f.avatar ? <img src={f.avatar} alt="" /> : <Icon name="file" size={18} />}
              <span>{f.avatar ? fileName || 'Selected photo' : 'No file selected'}</span>
              {f.avatar && <button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" onClick={() => { setF({ ...f, avatar: '' }); setFileName(''); }}>Remove</button>}
            </div>
            <span className="hint">JPEG, PNG or WEBP. It is resized to 256 × 256.</span>
          </div>
        </div>
      </section>
    </Modal>
  );
}
