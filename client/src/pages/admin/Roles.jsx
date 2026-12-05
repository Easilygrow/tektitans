import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, usePaged, useToast } from '../../components/ui';

const BASE_LABEL = { employer: 'Employer', admin: 'Admin' };
const BASE_HINT = {
  employer: 'For company team members, e.g. a recruiter who only reviews applicants.',
  admin: 'For TekTitans staff with limited admin access, e.g. a content editor for the question bank.'
};

// Main super admin only: custom roles that choose which menus an employer or admin can open.
// Roles appear in the role dropdown when adding or editing a user.
export default function AdminRoles() {
  const { data, loading, error, reload } = useApi('/admin/roles');
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [base, setBase] = useState('');
  const [form, setForm] = useState(null); // { _id?, name, base, description, menus: [] }
  const [remove, setRemove] = useState(null);
  const [busy, setBusy] = useState(false);

  const menus = data?.menus || { admin: [], employer: [] };
  const label = (b, k) => (menus[b].find(([v]) => v === k) || [k, k])[1];
  const q = search.trim().toLowerCase();
  const rows = (data?.items || []).filter((r) => (!base || r.base === base) && (r.name.toLowerCase().includes(q) || (r.description || '').toLowerCase().includes(q)));
  const paged = usePaged(rows, { resetKey: `${q}|${base}` });

  async function save(e) {
    e.preventDefault(); setBusy(true);
    try {
      const body = { name: form.name, base: form.base, description: form.description, menus: form.menus };
      if (form._id) await api(`/admin/roles/${form._id}`, { method: 'PATCH', body });
      else await api('/admin/roles', { method: 'POST', body });
      toast(form._id ? 'Role updated. Users with it see the new menus at their next page load.' : `${form.name} role added`);
      setForm(null); reload();
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }
  async function doRemove() {
    setBusy(true);
    try { await api(`/admin/roles/${remove._id}`, { method: 'DELETE' }); toast(`${remove.name} deleted`); setRemove(null); reload(); }
    catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }
  const toggleMenu = (k) => setForm((f) => ({ ...f, menus: f.menus.includes(k) ? f.menus.filter((x) => x !== k) : [...f.menus, k] }));
  const all = form ? menus[form.base].map(([k]) => k) : [];
  const allOn = form && all.every((k) => form.menus.includes(k));

  if (loading && !data) return <Spinner />;
  if (error && !data) return <ErrorBox error={error} onRetry={reload} />;

  return (
    <>
      <div className="page-head">
        <div><h1 className="pw-h2">Roles &amp; access</h1><p className="pw-support">Create roles for employer team members or limited admins and choose which menus they can open. Roles appear in the role dropdown on the <Link to="/admin/users">Users</Link> page. Candidate, Employer and Super admin stay as built-in roles with full access.</p></div>
      </div>

      <section className="pw-card dt">
        <div className="dt__toolbar">
          <div className="dt__search" role="search">
            <div className="dt__input">
              <Icon name="search" size={18} />
              <label className="sr-only" htmlFor="rl-search">Search roles</label>
              <input id="rl-search" className="input" placeholder="Search roles" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <label className="sr-only" htmlFor="rl-base">Type</label>
            <select id="rl-base" className="select" style={{ width: 'auto' }} value={base} onChange={(e) => setBase(e.target.value)}>
              <option value="">All types</option><option value="employer">Employer roles</option><option value="admin">Admin roles</option>
            </select>
          </div>
          <button className="pw-btn pw-btn--primary" onClick={() => setForm({ name: '', base: 'employer', description: '', menus: [] })}><Icon name="plus" size={18} />Add new</button>
        </div>

        {!rows.length ? <Empty title="No roles yet" text={q || base ? 'Try a different search or type.' : 'Add a role, then pick it when adding a user.'} /> : (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 860 }}>
            <thead><tr><th>Role</th><th>Type</th><th>Menu access</th><th>Users</th><th className="dt__actions">Actions</th></tr></thead>
            <tbody>{paged.items.map((r) => (
              <tr key={r._id}>
                <td style={{ maxWidth: 280 }}><div className="cell-title"><strong style={{ fontWeight: 500 }}>{r.name}</strong>{r.description && <span>{r.description}</span>}</div></td>
                <td><span className="pill">{BASE_LABEL[r.base]}</span></td>
                <td><div className="chips rl-chips">{r.menus.map((k) => <span key={k} className="tag">{label(r.base, k)}</span>)}</div></td>
                <td style={{ fontVariantNumeric: 'tabular-nums' }}>{r.users ? <Link to={`/admin/users?role=role:${r._id}`}>{r.users}</Link> : 0}</td>
                <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                  <button className="icon-btn" title="Edit" aria-label={`Edit ${r.name}`} onClick={() => setForm({ _id: r._id, name: r.name, base: r.base, description: r.description || '', menus: [...r.menus] })}><Icon name="edit" size={18} /></button>
                  <button className="icon-btn" title="Delete" aria-label={`Delete ${r.name}`} style={{ color: 'var(--danger)' }} onClick={() => setRemove(r)}><Icon name="trash" size={18} /></button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
        <Pager {...paged.pager} />
      </section>

      {form && (
        <Modal wide title={form._id ? 'Edit role' : 'Add new role'} onClose={() => setForm(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setForm(null)}>Cancel</button><button className="pw-btn pw-btn--primary" form="rl-form" disabled={busy || !form.name.trim() || !form.menus.length}>{busy ? 'Saving…' : form._id ? 'Save' : 'Add role'}</button></>}>
          <form id="rl-form" className="form-stack" onSubmit={save}>
            <div className="form-grid">
              <div className="field"><label htmlFor="rl-name">Role name<span className="req" aria-hidden="true">*</span></label><input id="rl-name" className="input" required maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={form.base === 'admin' ? 'e.g. Content editor' : 'e.g. Recruiter'} /></div>
              <div className="field"><span className="field-label" id="rl-base-l">Role for<span className="req" aria-hidden="true">*</span></span>
                <div className="toggle-pair" role="group" aria-labelledby="rl-base-l">
                  {['employer', 'admin'].map((b) => <button key={b} type="button" aria-pressed={form.base === b} disabled={!!form._id && form.base !== b} onClick={() => setForm({ ...form, base: b, menus: form.base === b ? form.menus : [] })}>{BASE_LABEL[b]}</button>)}
                </div>
                <span className="hint">{form._id ? 'The type of a role cannot be changed.' : BASE_HINT[form.base]}</span>
              </div>
            </div>
            <div className="field"><label htmlFor="rl-desc">Description</label><input id="rl-desc" className="input" maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="What people with this role do" /></div>
            <fieldset className="rl-menus">
              <legend>Menu access<span className="req" aria-hidden="true">*</span></legend>
              <label className="rl-menu rl-menu--all"><input type="checkbox" checked={allOn} onChange={() => setForm({ ...form, menus: allOn ? [] : all })} /><span>Select all</span></label>
              <div className="rl-grid">
                {menus[form.base].map(([k, l]) => (
                  <label key={k} className={`rl-menu ${form.menus.includes(k) ? 'is-on' : ''}`}><input type="checkbox" checked={form.menus.includes(k)} onChange={() => toggleMenu(k)} /><span>{l}</span></label>
                ))}
              </div>
              <span className="hint">{form.base === 'admin' ? 'Only the main super admin can open Roles & access, and only full super admins can add other admins.' : 'Company profile also controls editing the company details.'}</span>
            </fieldset>
          </form>
        </Modal>
      )}
      {remove && (
        <Modal title="Delete role?" onClose={() => setRemove(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setRemove(null)}>No</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={doRemove}>Yes</button></>}>
          <p>Delete <strong>{remove.name}</strong>?{remove.users ? ` ${remove.users} ${remove.users === 1 ? 'user has' : 'users have'} this role; move them to another role first.` : ''}</p>
        </Modal>
      )}
    </>
  );
}
