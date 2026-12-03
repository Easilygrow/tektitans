import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { qs } from '../../api/client';
import { useAuth } from '../../api/auth';
import SearchBar from '../../components/SearchBar';
import JobCard from '../../components/JobCard';
import { Empty, ErrorBox, Pager, Spinner, Switch } from '../../components/ui';

const MODES = [['onsite', 'On-site'], ['hybrid', 'Hybrid'], ['remote', 'Remote']];
const SALARY = [['', 'Any salary'], ['300000', '₹3 LPA+'], ['400000', '₹4 LPA+'], ['600000', '₹6 LPA+']];
const POSTED = [['', 'Any time'], ['1', 'Last 24 hours'], ['7', 'Last 7 days'], ['30', 'Last 30 days']];
const CTYPES = [['', 'Any company'], ['startup', 'Startup'], ['product', 'Product'], ['service', 'IT services'], ['mnc', 'MNC']];

export default function JobSearch() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const p = Object.fromEntries(params.entries());
  const limit = Number(p.limit) || 12;
  const query = useMemo(() => qs({ ...p, limit }), [params]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, loading, error, reload } = useApi(`/jobs${query}`);
  const meta = useApi('/meta/skills');

  const update = (patch) => {
    const next = { ...p, ...patch, page: patch.page || undefined };
    Object.keys(next).forEach((k) => (next[k] === '' || next[k] === undefined || next[k] === false) && delete next[k]);
    setParams(next);
  };
  const modes = (p.workMode || '').split(',').filter(Boolean);
  const toggleMode = (m) => update({ workMode: (modes.includes(m) ? modes.filter((x) => x !== m) : [...modes, m]).join(',') });

  return (
    <section className="pw-section" style={{ paddingTop: 'var(--space-10)' }}>
      <div className="pw-container stack-6">
        <div className="stack-2"><h1 className="pw-h2">Jobs for tech freshers</h1><p className="pw-support">{data ? `${data.total} ${data.total === 1 ? 'job' : 'jobs'} found` : 'Searching…'}</p></div>
        <SearchBar key={`${p.q}|${p.location}|${p.experience}`} initial={p} locations={meta.data?.locations || []} onSearch={(s) => update(s)} />

        <div className="row-between">
          <div className="chips" role="group" aria-label="Filters">
            {MODES.map(([v, l]) => <button key={v} className="chip" aria-pressed={modes.includes(v)} onClick={() => toggleMode(v)}>{l}</button>)}
            <label className="sr-only" htmlFor="f-sal">Salary</label>
            <select id="f-sal" className="chip" value={p.ctcMin || ''} onChange={(e) => update({ ctcMin: e.target.value })}>{SALARY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <label className="sr-only" htmlFor="f-skill">Skill</label>
            <select id="f-skill" className="chip" value={p.skills || ''} onChange={(e) => update({ skills: e.target.value })}>
              <option value="">Any skill</option>{(meta.data?.jobSkills || []).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <label className="sr-only" htmlFor="f-ct">Company type</label>
            <select id="f-ct" className="chip" value={p.companyType || ''} onChange={(e) => update({ companyType: e.target.value })}>{CTYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <label className="sr-only" htmlFor="f-date">Date posted</label>
            <select id="f-date" className="chip" value={p.postedWithin || ''} onChange={(e) => update({ postedWithin: e.target.value })}>{POSTED.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            {Object.keys(p).some((k) => k !== 'sort' && k !== 'limit') && <button className="chip" onClick={() => setParams(p.limit ? { limit: p.limit } : {})}>Clear all</button>}
          </div>
          <div className="row">
            {user?.role === 'candidate'
              ? <Switch checked={p.qualifyOnly === 'true'} onChange={(v) => update({ qualifyOnly: v ? 'true' : '' })} label="Only jobs my scores qualify for" />
              : !user && <Link className="pw-support" to="/login" state={{ from: '/jobs?qualifyOnly=true' }}>Log in to see jobs you qualify for</Link>}
            <label className="sr-only" htmlFor="f-sort">Sort</label>
            <select id="f-sort" className="select" style={{ width: 'auto', height: 40 }} value={p.sort || 'recent'} onChange={(e) => update({ sort: e.target.value === 'recent' ? '' : e.target.value })}>
              <option value="recent">Most recent</option><option value="ctc">Highest CTC</option>{user?.role === 'candidate' && <option value="match">Best skill match</option>}
            </select>
          </div>
        </div>

        <ErrorBox error={error} onRetry={reload} />
        {loading && !data && <Spinner />}
        {data && !data.items.length && (
          <Empty title="No jobs match these filters" text={p.qualifyOnly ? 'Take a skill test to unlock more jobs, or turn off the qualify filter.' : 'Try removing a filter or searching a broader skill.'}
            action={p.qualifyOnly && <Link className="pw-btn pw-btn--primary" to="/candidate/tests">Take a skill test</Link>} />
        )}
        <div className="pw-grid pw-grid--3" style={{ opacity: loading ? 0.6 : 1 }}>{data?.items.map((j) => <JobCard key={j._id} job={j} />)}</div>
        {data && <Pager page={data.page} total={data.total} limit={limit} sizes={[12, 24, 48]} onPage={(n) => { update({ page: String(n) }); window.scrollTo(0, 0); }} onLimit={(n) => update({ limit: n === 12 ? '' : String(n) })} />}
      </div>
    </section>
  );
}
