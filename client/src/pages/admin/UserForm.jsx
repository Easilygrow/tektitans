import { useRef, useState } from 'react';
import { api } from '../../api/client';
import { useApi } from '../../api/hooks';
import { Icon, Modal, useToast, PasswordInput } from '../../components/ui';
import { resizeImage } from '../../utils';

const ROLE_OPTIONS = [['candidate', 'Candidate'], ['employer', 'Employer'], ['superadmin', 'Super admin']];
const ORG = {
  candidate: { label: 'College', placeholder: 'e.g. Pune Institute of Technology' },
  employer: { label: 'Company', placeholder: 'e.g. Demo Company Pvt Ltd' },
  superadmin: { label: 'Organization', placeholder: 'e.g. Portal operations' },
  '': { label: 'Organization', placeholder: 'Select a role first' }
};
const tenDigits = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 12 && d.startsWith('91') ? d.slice(2) : d; };
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
  if (f.password && f.confirmPassword !== f.password) e.confirmPassword = 'Passwords do not match';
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

export default function UserForm({ user, me, onClose, onSaved, title }) {
  const creating = !user;
  const toast = useToast();
  const [f, setF] = useState(() => ({
    name: user?.name || '', email: user?.email || '', password: '', confirmPassword: '', status: user?.status || 'active',
    role: user?.role || '', choice: user?.accessRole ? `role:${user.accessRole._id || user.accessRole}` : user?.role || '', phone: tenDigits(user?.phone), designation: user?.designation || '', organization: orgOf(user), avatar: user?.avatar || ''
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
  // Custom roles from Roles & access. A limited admin (or anyone editing their own account) can't hand out admin access.
  const rolesApi = useApi(isSelf ? null : '/admin/roles');
  const customRoles = rolesApi.data?.items || [];
  const fullAdmin = !me || me.access?.full !== false;
  const baseOf = (choice) => (choice.startsWith('role:') ? ((customRoles.find((r) => `role:${r._id}` === choice) || {}).base === 'admin' ? 'superadmin' : 'employer') : choice);
  const sameType = (b) => creating || b === user.role;
  // Candidates sign up themselves: a new user here is an employer or an admin. An existing candidate can still be edited.
  const builtIns = ROLE_OPTIONS.filter(([v]) => sameType(v) && (fullAdmin || v !== 'superadmin') && !(creating && v === 'candidate'));
  const empRoles = customRoles.filter((r) => r.base === 'employer' && sameType('employer'));
  const admRoles = customRoles.filter((r) => r.base === 'admin' && sameType('superadmin') && fullAdmin);
  const currentRoleName = user?.accessRole?.name || user?.access?.role;
  const pickRole = (e) => { const choice = e.target.value; setF({ ...f, choice, role: choice ? baseOf(choice) : '' }); };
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
      const body = { name: f.name, ...(creating ? { email: f.email } : {}), phone: f.phone, designation: f.designation, organization: f.organization, avatar: f.avatar };
      if (f.password) body.password = f.password;
      if (!statusLocked) body.status = f.status;
      if (!creating && !isSelf && f.choice !== (user.accessRole ? `role:${user.accessRole._id || user.accessRole}` : user.role)) body.role = f.choice;
      if (creating) await api('/admin/users', { method: 'POST', body: { ...body, role: f.choice } });
      else await api(`/admin/users/${user._id}`, { method: 'PATCH', body });
      toast(creating ? `${f.name} added` : 'Changes saved');
      onSaved();
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }

  return (
    <Modal wide title={title || (creating ? 'Add user' : 'Edit user')} onClose={onClose}
      footer={<><button className="pw-btn pw-btn--secondary" onClick={onClose}>Cancel</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : creating ? 'Save user' : 'Save changes'}</button></>}>
      <p className="pw-support" style={{ marginTop: 'calc(var(--space-4) * -1)' }}>{creating ? 'Create a portal user and choose what they can access.' : "Update this user's account, access and profile."} Fields marked <span className="req">*</span> are required.</p>

      <section className="fsec" aria-labelledby="uf-s1">
        <h3 id="uf-s1" className="fsec__head"><span className="fsec__num">1</span>Account</h3>
        <div className="fsec__grid">
          <Field id="uf-name" label="Full name" required error={errors.name}><input id="uf-name" className="input" placeholder="e.g. Asha Devi" value={f.name} onChange={set('name')} {...inv('name')} /></Field>
          <Field id="uf-email" label="Email" required error={errors.email} hint={creating ? 'Used to log in. It cannot be changed later.' : 'The login email cannot be changed.'}><input id="uf-email" className="input" type="email" placeholder="name@organisation.org" value={f.email} readOnly={!creating} disabled={!creating} onChange={set('email')} {...inv('email')} /></Field>
          <Field id="uf-password" label={creating ? 'Password' : 'New password'} required={creating} error={errors.password} hint={creating ? 'At least 8 characters. Share it with the user privately.' : 'Leave blank to keep the current password'}>
            <div className="input-wrap">
              <input id="uf-password" className="input" type={showPw ? 'text' : 'password'} autoComplete="new-password" placeholder={creating ? 'At least 8 characters' : 'Leave blank to keep the current password'} value={f.password} onChange={set('password')} {...inv('password')} />
              <button type="button" className="icon-btn" aria-label={showPw ? 'Hide password' : 'Show password'} onClick={() => setShowPw(!showPw)}><Icon name={showPw ? 'eyeOff' : 'eye'} size={18} /></button>
            </div>
          </Field>
          <Field id="uf-confirmPassword" label="Confirm password" required={creating || !!f.password} error={errors.confirmPassword} hint={f.password ? 'Type the password again' : creating ? undefined : 'Only needed when setting a new password'}>
            <PasswordInput id="uf-confirmPassword" autoComplete="new-password" placeholder={creating ? 'Type the password again' : 'Leave blank to keep the current password'} value={f.confirmPassword} onChange={set('confirmPassword')} />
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
          <Field id="uf-role" label="Role" required error={errors.role} hint={isSelf ? "You can't change your own role" : creating ? 'Custom roles only open the menus chosen in Roles & access.' : 'Can be changed to another role of the same type (employer or admin).'}>
            {isSelf ? <input id="uf-role" className="input" disabled value={currentRoleName || (ROLE_OPTIONS.find(([v]) => v === f.role) || [, f.role])[1]} /> : (
              <select id="uf-role" className="select" value={f.choice} onChange={pickRole} {...inv('role')}>
                <option value="">Select role</option>
                <optgroup label="Built-in roles (full access)">{builtIns.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</optgroup>
                {empRoles.length > 0 && <optgroup label="Employer roles">{empRoles.map((r) => <option key={r._id} value={`role:${r._id}`}>{r.name}</option>)}</optgroup>}
                {admRoles.length > 0 && <optgroup label="Admin roles">{admRoles.map((r) => <option key={r._id} value={`role:${r._id}`}>{r.name}</option>)}</optgroup>}
              </select>
            )}
          </Field>
          {f.choice.startsWith('role:') && (() => { const r = customRoles.find((x) => `role:${x._id}` === f.choice); const labels = Object.fromEntries((rolesApi.data?.menus?.[r?.base] || [])); return r ? (
            <div className="field"><span className="field-label">Menus this role opens</span><div className="chips rl-chips">{r.menus.map((k) => <span key={k} className="tag">{labels[k] || k}</span>)}</div></div>
          ) : null; })()}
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
