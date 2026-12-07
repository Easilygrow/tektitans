import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api, download, qs } from '../../api/client';
import { useAuth } from '../../api/auth';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, useToast } from '../../components/ui';
import UserForm from './UserForm';

const ROLES = [['', 'All roles'], ['candidate', 'Candidates'], ['employer', 'Employers'], ['superadmin', 'Admins']];
const ROLE_LABEL = { candidate: 'Candidate', employer: 'Employer', superadmin: 'Super admin' };

// Organization column: company (employer), college (candidate) or organization (admin), then designation.
function org(u) {
  const name = u.role === 'employer' ? u.company?.name : u.role === 'candidate' ? u.college : u.organization;
  return [name || (u.role === 'superadmin' ? 'Portal admin' : '—'), [u.designation, u.city].filter(Boolean).join(' · ')];
}

export default function AdminUsers() {
  const [params, setParams] = useSearchParams();
  const role = params.get('role') || '';
  const company = params.get('company') || '';
  const q = params.get('q') || '';
  const page = Number(params.get('page')) || 1;
  const limit = Number(params.get('limit')) || 10;
  const [search, setSearch] = useState(q);
  const { data, loading, error, reload } = useApi(`/admin/users${qs({ role, q, page, limit, company: isEmployerRole(role) ? company : '' })}`);
  const rolesApi = useApi('/admin/roles');
  const customRoles = rolesApi.data?.items || [];
  // Organization filter: only for employers (built-in or an employer custom role).
  function isEmployerRole(r) { return r === 'employer' || (r.startsWith('role:') && customRoles.some((x) => `role:${x._id}` === r && x.base === 'employer')); }
  const orgOn = isEmployerRole(role);
  const companiesApi = useApi('/admin/users/companies');
  const companies = companiesApi.data?.items || [];
  const { user: me } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(null); // { user } — user is null when adding
  const [remove, setRemove] = useState(null);
  const [busy, setBusy] = useState(false);

  // Keeps role, search and page size in the URL; any change goes back to page 1 unless a page is given.
  const go = (patch) => {
    const next = { role, q, company, limit: limit === 10 ? '' : String(limit), ...patch };
    if (!isEmployerRole(next.role || '')) next.company = '';
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)));
  };

  async function doRemove() {
    setBusy(true);
    try { await api(`/admin/users/${remove._id}`, { method: 'DELETE' }); toast(`${remove.name} deleted`); setRemove(null); reload(); }
    catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }

  return (
    <>
      <div className="page-head">
        <div><h1 className="pw-h2">Manage users</h1><p className="pw-support">Candidates, employers and admins on the portal.{data ? <> <strong style={{ color: 'var(--ink)', fontWeight: 600 }}>{data.total}</strong> in total.</> : ''}</p></div>
        <button className="pw-btn pw-btn--primary" onClick={() => setForm({ user: null })}><Icon name="plus" size={18} />Add new</button>
      </div>

      <section className="pw-card dt">
        <div className="dt__toolbar">
          <form className="dt__search" role="search" onSubmit={(e) => { e.preventDefault(); go({ q: search.trim() }); }}>
            <div className="dt__input">
              <Icon name="search" size={18} />
              <label className="sr-only" htmlFor="u-q">Search users</label>
              <input id="u-q" className="input" placeholder="Search by name, email, phone or organization" value={search} onChange={(e) => { setSearch(e.target.value); if (!e.target.value && q) go({ q: '' }); }} />
            </div>
            <button className="pw-btn pw-btn--primary"><Icon name="search" size={18} />Search</button>
            <label className="sr-only" htmlFor="u-role">Role</label>
            <select id="u-role" className="select" style={{ width: 'auto' }} value={role} onChange={(e) => go({ role: e.target.value })}>{ROLES.map(([v, l]) => <option key={l} value={v}>{l}</option>)}{customRoles.length > 0 && <optgroup label="Custom roles">{customRoles.map((r) => <option key={r._id} value={`role:${r._id}`}>{r.name}</option>)}</optgroup>}</select>
            <label className="sr-only" htmlFor="u-org">Organization</label>
            <select id="u-org" className="select" style={{ width: 'auto', maxWidth: 240 }} disabled={!orgOn} title={orgOn ? undefined : 'Choose Employers in the role filter first'} value={orgOn ? company : ''} onChange={(e) => go({ company: e.target.value })}>
              <option value="">{orgOn ? 'All organizations' : 'Organization (employers only)'}</option>
              {companies.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            </select>
          </form>
          <button className="pw-btn pw-btn--secondary" onClick={() => download(`/admin/users/export.csv${qs({ role, q, company: orgOn ? company : '' })}`, 'users.csv').catch((e) => toast(e.message, 'error'))}><Icon name="download" size={18} />Export all</button>
        </div>

        {error && <div style={{ padding: '0 var(--space-6) var(--space-6)' }}><ErrorBox error={error} onRetry={reload} /></div>}
        {loading && !data ? <Spinner /> : !data?.items.length ? <Empty title="No users found" text={q || role || company ? 'Try a different search, role or organization.' : undefined} /> : (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 980 }}>
            <thead><tr><th>User</th><th>Phone</th><th>Role</th><th>Organization</th><th>Status</th><th className="dt__actions">Actions</th></tr></thead>
            <tbody>{data.items.map((u) => {
              const [orgName, orgSub] = org(u);
              return (
                <tr key={u._id}>
                  <td><div className="user-cell"><span className="avatar" aria-hidden="true">{u.avatar ? <img src={u.avatar} alt="" /> : (u.name || '?').trim()[0]?.toUpperCase()}</span><div className="cell-title"><strong style={{ fontWeight: 500 }}>{u.name}{u._id === me?._id ? ' (you)' : ''}</strong><span>{u.email}</span></div></div></td>
                  <td style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{u.phone || <span className="muted">—</span>}</td>
                  <td><span className="pill">{u.accessRole?.name || ROLE_LABEL[u.role] || u.role}</span>{u.accessRole?.name && <span className="muted" style={{ display: 'block', fontSize: 12, marginTop: 4 }}>{ROLE_LABEL[u.role] || u.role}</span>}</td>
                  <td><div className="cell-title"><strong style={{ fontWeight: 500 }}>{orgName}</strong>{orgSub && <span>{orgSub}</span>}</div></td>
                  <td><span className={`status status--dot status--${u.status === 'active' ? 'active' : 'blocked'}`}>{u.status === 'active' ? 'Active' : 'Blocked'}</span></td>
                  <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                    <button className="icon-btn" title="Edit" aria-label={`Edit ${u.name}`} onClick={() => setForm({ user: u })}><Icon name="edit" size={18} /></button>
                    <button className="icon-btn" title="Delete" aria-label={`Delete ${u.name}`} style={{ color: u._id === me?._id ? undefined : 'var(--danger)' }} disabled={u._id === me?._id} onClick={() => setRemove(u)}><Icon name="trash" size={18} /></button>
                  </div></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
        {data && <Pager page={data.page} total={data.total} limit={limit} onPage={(n) => go({ page: String(n) })} onLimit={(n) => go({ limit: String(n) })} />}
      </section>

      {form && <UserForm user={form.user} me={me} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
      {remove && (
        <Modal title="Delete user?" onClose={() => setRemove(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setRemove(null)}>No</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={doRemove}>Yes</button></>}>
          <p>Delete <strong>{remove.name}</strong>? This cannot be undone. Accounts with applications or posted jobs cannot be deleted; block them instead.</p>
        </Modal>
      )}
    </>
  );
}
