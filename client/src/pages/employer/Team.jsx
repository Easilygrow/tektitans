import { useState } from 'react';
import { useApi, useDebounced } from '../../api/hooks';
import { api, qs } from '../../api/client';
import { useAuth } from '../../api/auth';
import { Empty, ErrorBox, Icon, Modal, Pager, PasswordInput, Spinner, useToast } from '../../components/ui';

// Company "Manage users": team members this company added (recruiters, interviewers…).
// Shows only users added here; the main company account and accounts created by TekTitans are not listed.
export default function Team() {
  const { user: me } = useAuth();
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const q = useDebounced(search.trim(), 300);
  const { data, loading, error, reload } = useApi(`/employer/team${qs({ q, role, status, page, limit })}`);
  const roles = useApi('/employer/team/roles').data?.items || [];
  const limited = me?.access?.full === false; // a member with a custom role can only hand out custom roles
  const [form, setForm] = useState(null);
  const [remove, setRemove] = useState(null);
  const [busy, setBusy] = useState(false);
  const reset = (fn) => (v) => { fn(v); setPage(1); };

  function open(u) {
    setForm(u
      ? { _id: u._id, name: u.name, email: u.email, phone: u.phone || '', designation: u.designation || '', role: u.accessRole ? `role:${u.accessRole._id}` : 'employer', wasAdmin: !u.accessRole, status: u.status, password: '', confirmPassword: '' }
      : { name: '', email: '', phone: '', designation: '', role: '', status: 'active', password: '', confirmPassword: '' });
  }
  async function save(e) {
    e.preventDefault();
    if (form.password && form.password !== form.confirmPassword) { toast('Password and confirm password do not match', 'error'); return; }
    setBusy(true);
    try {
      const body = { ...form }; delete body._id; delete body.confirmPassword; delete body.wasAdmin; if (form._id) delete body.email;
      if (form._id && !body.password) delete body.password;
      if (form._id) await api(`/employer/team/${form._id}`, { method: 'PATCH', body });
      else await api('/employer/team', { method: 'POST', body });
      toast(form._id ? `${form.name} updated` : `${form.name} added. They can log in as an employer with this email.`);
      setForm(null); reload();
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }
  async function doRemove() {
    setBusy(true);
    try { await api(`/employer/team/${remove._id}`, { method: 'DELETE' }); toast(`${remove.name} removed`); setRemove(null); reload(); }
    catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <div className="page-head">
        <div><h1 className="pw-h2">Manage users</h1><p className="pw-support">Add your team members and choose what they can open. They log in as employers and work on your company’s jobs.{data ? <> <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{data.total}</strong> added.</> : ''}</p></div>
        <button className="pw-btn pw-btn--primary" onClick={() => open(null)}><Icon name="plus" size={18} />Add new</button>
      </div>

      <section className="pw-card dt">
        <div className="dt__toolbar">
          <div className="dt__search" role="search">
            <div className="dt__input">
              <Icon name="search" size={18} />
              <label className="sr-only" htmlFor="tm-q">Search users</label>
              <input id="tm-q" className="input" placeholder="Search by name, email, phone or designation" value={search} onChange={(e) => reset(setSearch)(e.target.value)} />
            </div>
            <label className="sr-only" htmlFor="tm-role">Role</label>
            <select id="tm-role" className="select" style={{ width: 'auto' }} value={role} onChange={(e) => reset(setRole)(e.target.value)}>
              <option value="">All roles</option><option value="employer">Company admin (full access)</option>
              {roles.length > 0 && <optgroup label="Roles">{roles.map((r) => <option key={r._id} value={`role:${r._id}`}>{r.name}</option>)}</optgroup>}
            </select>
            <label className="sr-only" htmlFor="tm-status">Status</label>
            <select id="tm-status" className="select" style={{ width: 'auto' }} value={status} onChange={(e) => reset(setStatus)(e.target.value)}>
              <option value="">All statuses</option><option value="active">Active</option><option value="blocked">Blocked</option>
            </select>
          </div>
        </div>

        {error && <div style={{ padding: '0 var(--space-6) var(--space-6)' }}><ErrorBox error={error} onRetry={reload} /></div>}
        {loading && !data ? <Spinner /> : !data?.items.length ? <Empty title="No users yet" text={q || role || status ? 'Try a different search or filter.' : 'Add team members who help you hire.'} /> : (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 860 }}>
            <thead><tr><th>User</th><th>Phone</th><th>Role</th><th>Designation</th><th>Status</th><th className="dt__actions">Actions</th></tr></thead>
            <tbody>{data.items.map((u) => {
              const locked = limited && !u.accessRole;
              return (
                <tr key={u._id}>
                  <td><div className="user-cell"><span className="avatar" aria-hidden="true">{(u.name || '?').trim()[0]?.toUpperCase()}</span><div className="cell-title"><strong style={{ fontWeight: 500 }}>{u.name}</strong><span>{u.email}</span></div></div></td>
                  <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{u.phone || <span className="muted">—</span>}</td>
                  <td><span className="pill">{u.accessRole?.name || 'Company admin'}</span></td>
                  <td>{u.designation || <span className="muted">—</span>}</td>
                  <td><span className={`status status--dot status--${u.status === 'active' ? 'active' : 'blocked'}`}>{u.status === 'active' ? 'Active' : 'Blocked'}</span></td>
                  <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                    {locked ? <span className="muted" title="Only a full company admin can change this user">—</span> : <>
                      <button className="icon-btn" title="Edit" aria-label={`Edit ${u.name}`} onClick={() => open(u)}><Icon name="edit" size={18} /></button>
                      <button className="icon-btn" title="Delete" aria-label={`Delete ${u.name}`} style={{ color: 'var(--danger)' }} onClick={() => setRemove(u)}><Icon name="trash" size={18} /></button>
                    </>}
                  </div></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
        {data && <Pager page={data.page} total={data.total} limit={limit} onPage={setPage} onLimit={(n) => { setLimit(n); setPage(1); }} />}
      </section>

      {form && (
        <Modal wide title={form._id ? 'Edit user' : 'Add new user'} onClose={() => setForm(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setForm(null)}>Cancel</button><button className="pw-btn pw-btn--primary" form="tm-form" disabled={busy || !form.role}>{busy ? 'Saving…' : form._id ? 'Save' : 'Add user'}</button></>}>
          <form id="tm-form" className="form-stack" onSubmit={save}>
            <div className="form-grid">
              <div className="field"><label htmlFor="tm-name">Full name<span className="req" aria-hidden="true">*</span></label><input id="tm-name" className="input" required maxLength={80} value={form.name} onChange={set('name')} /></div>
              <div className="field"><label htmlFor="tm-email">Email<span className="req" aria-hidden="true">*</span></label><input id="tm-email" className="input" type="email" required maxLength={120} value={form.email} onChange={set('email')} readOnly={!!form._id} disabled={!!form._id} />{form._id && <span className="hint">The login email cannot be changed.</span>}</div>
              <div className="field"><label htmlFor="tm-phone">Mobile number</label><input id="tm-phone" className="input" inputMode="tel" maxLength={14} value={form.phone} onChange={set('phone')} placeholder="98765 43210" /></div>
              <div className="field"><label htmlFor="tm-des">Designation</label><input id="tm-des" className="input" maxLength={80} value={form.designation} onChange={set('designation')} placeholder="e.g. HR executive" /></div>
              <div className="field"><label htmlFor="tm-role-f">Role<span className="req" aria-hidden="true">*</span></label>
                <select id="tm-role-f" className="select" required value={form.role} onChange={set('role')}>
                  <option value="" disabled>Select role</option>
                  {/* Only the roles. A user who is already a full company admin keeps that option while being edited. */}
                  {form._id && form.wasAdmin && <option value="employer">Company admin (full access)</option>}
                  {roles.map((r) => <option key={r._id} value={`role:${r._id}`}>{r.name}</option>)}
                </select>
                <span className="hint">{roles.length ? 'Roles limit which menus a user can open. TekTitans manages the list of roles.' : 'No limited roles yet. Ask TekTitans to add one, e.g. Recruiter.'}</span>
              </div>
              <div className="field"><label htmlFor="tm-status-f">Status</label>
                <select id="tm-status-f" className="select" value={form.status} onChange={set('status')}><option value="active">Active</option><option value="blocked">Blocked</option></select>
              </div>
              <div className="field"><label htmlFor="tm-pw">{form._id ? 'New password' : 'Password'}{!form._id && <span className="req" aria-hidden="true">*</span>}</label><PasswordInput id="tm-pw" autoComplete="new-password" minLength={8} required={!form._id} value={form.password} onChange={set('password')} placeholder={form._id ? 'Leave empty to keep the current one' : 'At least 8 characters'} /></div>
              <div className="field"><label htmlFor="tm-pw2">Confirm password{(!form._id || form.password) && <span className="req" aria-hidden="true">*</span>}</label><PasswordInput id="tm-pw2" autoComplete="new-password" required={!form._id || !!form.password} value={form.confirmPassword} onChange={set('confirmPassword')} placeholder="Type the password again" />{form.confirmPassword && form.confirmPassword !== form.password && <span className="field-error" role="alert">Passwords do not match</span>}</div>
            </div>
          </form>
        </Modal>
      )}
      {remove && (
        <Modal title="Delete user?" onClose={() => setRemove(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setRemove(null)}>No</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={doRemove}>Yes</button></>}>
          <p>Delete <strong>{remove.name}</strong>? Users who have posted jobs cannot be deleted; block them instead.</p>
        </Modal>
      )}
    </>
  );
}
