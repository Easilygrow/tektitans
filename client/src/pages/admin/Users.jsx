import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { api, download, qs } from '../../api/client';
import { useAuth } from '../../api/auth';
import { Empty, ErrorBox, Icon, Modal, Pager, Spinner, useToast } from '../../components/ui';
import { date } from '../../utils';
import UserForm from './UserForm';
import UserDetails from './UserDetails';

// One tab per kind of account. The main super admin (owner) is never listed.
const TABS = [['candidate', 'Candidates'], ['employer', 'Employers'], ['superadmin', 'Admin team']];
const BASE = { employer: 'employer', superadmin: 'admin' }; // custom role base shown under each tab
const muted = <span className="muted">—</span>;

function planCell(sub) {
  if (!sub?.plan) return <span className="muted" style={{ whiteSpace: 'nowrap' }}>No plan</span>;
  const live = sub.endsAt && new Date(sub.endsAt) > new Date();
  return <div className="cell-title"><strong style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{sub.name || sub.plan}</strong><span style={{ whiteSpace: 'nowrap', color: live ? undefined : 'var(--danger)' }}>{live ? `till ${date(sub.endsAt)}` : 'Expired'}</span></div>;
}

// Columns per tab: [header, cell]
const COLUMNS = {
  candidate: [
    ['Education', (u) => (u.degree || u.college ? <div className="cell-title"><strong style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{u.degree || '—'}</strong><span>{[u.college, u.graduationYear].filter(Boolean).join(' · ')}</span></div> : muted)],
    ['Experience', (u) => <div className="cell-title"><strong style={{ fontWeight: 500 }}>{u.experienceYears ? `${u.experienceYears} yrs` : 'Fresher'}</strong>{u.city && <span>{u.city}</span>}</div>],
    ['Plan', (u) => planCell(u.subscription)]
  ],
  employer: [
    ['Company', (u) => (u.company?.name ? <div className="cell-title"><strong style={{ fontWeight: 500 }}>{u.company.name}</strong>{u.designation && <span>{u.designation}</span>}</div> : <span className="muted">No company yet</span>)],
    ['Role', (u) => <span className="pill">{u.accessRole?.name || 'Employer'}</span>],
    ['City', (u) => u.city || muted]
  ],
  superadmin: [
    ['Organization', (u) => <div className="cell-title"><strong style={{ fontWeight: 500 }}>{u.organization || 'Portal admin'}</strong>{u.designation && <span>{u.designation}</span>}</div>],
    ['Access', (u) => <span className="pill">{u.accessRole?.name || 'Full access'}</span>]
  ]
};

export default function AdminUsers() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'candidate';
  const sub = params.get('role') || ''; // optional custom role inside the tab
  const role = sub || tab;
  const company = params.get('company') || '';
  const q = params.get('q') || '';
  const page = Number(params.get('page')) || 1;
  const limit = Number(params.get('limit')) || 10;
  const [search, setSearch] = useState(q);
  const { data, loading, error, reload } = useApi(`/admin/users${qs({ role, q, page, limit, company: isEmployerRole(role) ? company : '' })}`);
  const rolesApi = useApi('/admin/roles');
  const customRoles = rolesApi.data?.items || [];
  // Organization filter: only for employers (built-in or an employer custom role).
  const tabRoles = customRoles.filter((x) => x.base === BASE[tab]);
  function isEmployerRole(r) { return r === 'employer' || (r.startsWith('role:') && customRoles.some((x) => `role:${x._id}` === r && x.base === 'employer')); }
  const orgOn = isEmployerRole(role);
  const companiesApi = useApi('/admin/users/companies');
  const companies = companiesApi.data?.items || [];
  const { user: me } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(null); // { user } — user is null when adding
  const [remove, setRemove] = useState(null);
  const [view, setView] = useState(null); // user id shown in the details window
  const [busy, setBusy] = useState(false);

  // Keeps role, search and page size in the URL; any change goes back to page 1 unless a page is given.
  const go = (patch) => {
    const next = { tab: tab === 'candidate' ? '' : tab, role: sub, q, company, limit: limit === 10 ? '' : String(limit), ...patch };
    if (!isEmployerRole(next.role || next.tab || 'candidate')) next.company = '';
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
        <div><h1 className="pw-h2">Manage users</h1><p className="pw-support">Candidates, employers and the admin team, each in its own tab. Click the eye icon to see everything about a user.</p></div>
        <button className="pw-btn pw-btn--primary" onClick={() => setForm({ user: null })}><Icon name="plus" size={18} />Add new</button>
      </div>

      <section className="pw-card dt">
        <div className="tabs u-tabs" role="tablist" aria-label="Kind of user">
          {TABS.map(([k, l]) => <button key={k} role="tab" className="tab" aria-selected={tab === k} onClick={() => { setSearch(''); go({ tab: k === 'candidate' ? '' : k, role: '', q: '', company: '' }); }}>{l}{data?.counts && <span className="u-tabs__n">{data.counts[k]}</span>}</button>)}
        </div>
        <div className="dt__toolbar">
          <form className="dt__search" role="search" onSubmit={(e) => { e.preventDefault(); go({ q: search.trim() }); }}>
            <div className="dt__input">
              <Icon name="search" size={18} />
              <label className="sr-only" htmlFor="u-q">Search users</label>
              <input id="u-q" className="input" placeholder="Search by name, email, phone or organization" value={search} onChange={(e) => { setSearch(e.target.value); if (!e.target.value && q) go({ q: '' }); }} />
            </div>
            <button className="pw-btn pw-btn--primary"><Icon name="search" size={18} />Search</button>
            {tabRoles.length > 0 && <><label className="sr-only" htmlFor="u-role">Custom role</label>
              <select id="u-role" className="select" style={{ width: 'auto' }} value={sub} onChange={(e) => go({ role: e.target.value })}><option value="">All roles</option>{tabRoles.map((r) => <option key={r._id} value={`role:${r._id}`}>{r.name}</option>)}</select></>}
            {orgOn && <><label className="sr-only" htmlFor="u-org">Company</label>
              <select id="u-org" className="select" style={{ width: 'auto', maxWidth: 240 }} value={company} onChange={(e) => go({ company: e.target.value })}>
                <option value="">All companies</option>
                {companies.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
              </select></>}
          </form>
          <button className="pw-btn pw-btn--secondary" onClick={() => download(`/admin/users/export.csv${qs({ role, q, company: orgOn ? company : '' })}`, `${tab}s.csv`).catch((e) => toast(e.message, 'error'))}><Icon name="download" size={18} />Export all</button>
        </div>

        {error && <div style={{ padding: '0 var(--space-6) var(--space-6)' }}><ErrorBox error={error} onRetry={reload} /></div>}
        {loading && !data ? <Spinner /> : !data?.items.length ? <Empty title={`No ${TABS.find(([k]) => k === tab)[1].toLowerCase()} found`} text={q || sub || company ? 'Try a different search or filter.' : undefined} /> : (
          <div className="table-wrap" style={{ opacity: loading ? 0.6 : 1 }}><table className="table" style={{ minWidth: 900 }}>
            <thead><tr><th>{TABS.find(([k]) => k === tab)[1].replace(/s$/, '').replace(' team', '')}</th>{COLUMNS[tab].map(([h]) => <th key={h}>{h}</th>)}<th>Status</th><th className="dt__actions">Actions</th></tr></thead>
            <tbody>{data.items.map((u) => {
              const cols = COLUMNS[u.role] || COLUMNS[tab];
              return (
                <tr key={u._id}>
                  <td><div className="user-cell"><span className="avatar" aria-hidden="true">{u.avatar ? <img src={u.avatar} alt="" /> : (u.name || '?').trim()[0]?.toUpperCase()}</span><div className="cell-title"><strong style={{ fontWeight: 500 }}>{u.name}{u._id === me?._id ? ' (you)' : ''}</strong><span>{u.email}</span>{u.phone && <span style={{ fontVariantNumeric: 'tabular-nums' }}>{u.phone}</span>}</div></div></td>
                  {cols.map(([h, cell]) => <td key={h}>{cell(u)}</td>)}
                  <td><span className={`status status--dot status--${u.status === 'active' ? 'active' : 'blocked'}`}>{u.status === 'active' ? 'Active' : 'Blocked'}</span></td>
                  <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                    <button className="icon-btn" title="View details" aria-label={`View ${u.name}`} onClick={() => setView(u._id)}><Icon name="eye" size={18} /></button>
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

      {view && <UserDetails id={view} onClose={() => setView(null)} onEdit={(u) => { setView(null); setForm({ user: u }); }} />}
      {form && <UserForm user={form.user} me={me} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
      {remove && (
        <Modal title="Delete user?" onClose={() => setRemove(null)} footer={<><button className="pw-btn pw-btn--secondary" onClick={() => setRemove(null)}>No</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={doRemove}>Yes</button></>}>
          <p>Delete <strong>{remove.name}</strong>? This cannot be undone. Accounts with applications or posted jobs cannot be deleted; block them instead.</p>
        </Modal>
      )}
    </>
  );
}
