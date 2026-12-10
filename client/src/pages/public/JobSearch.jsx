import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { qs } from '../../api/client';
import { useAuth } from '../../api/auth';
import Seo from '../../components/Seo';
import SearchBar from '../../components/SearchBar';
import JobCard from '../../components/JobCard';
import { Empty, ErrorBox, Icon, Pager, Spinner, Switch } from '../../components/ui';

const MODES = [['onsite', 'On-site'], ['hybrid', 'Hybrid'], ['remote', 'Remote']];
const SALARY = [['', 'Any salary'], ['300000', '₹3 LPA+'], ['400000', '₹4 LPA+'], ['600000', '₹6 LPA+']];
const POSTED = [['', 'Any time'], ['1', 'Last 24 hours'], ['7', 'Last 7 days'], ['30', 'Last 30 days']];
const PAGE_SIZE = 6;
const CTYPES = [['', 'Any company'], ['startup', 'Startup'], ['product', 'Product'], ['service', 'IT services'], ['mnc', 'MNC']];

export default function JobSearch() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const p = Object.fromEntries(params.entries());
  const limit = PAGE_SIZE;
  delete p.limit; // older links may still carry a page size
  const query = useMemo(() => qs({ ...p, limit }), [params]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data, loading, error, reload } = useApi(`/jobs${query}`);
  const meta = useApi('/meta/skills');

  const update = (patch) => {
    const next = { ...p, ...patch, page: patch.page || undefined };
    Object.keys(next).forEach((k) => (next[k] === '' || next[k] === undefined || next[k] === false) && delete next[k]);
    setParams(next);
  };
  const modes = (p.workMode || '').split(',').filter(Boolean);
  // Older links may hold several modes ("onsite,hybrid"); the dropdown shows one, and choosing replaces them.
  const modeValue = modes.length === 1 ? modes[0] : '';

  // Phone filter sheet
  const [filtersOpen, setFiltersOpen] = useState(false);
  const closeFilters = useCallback(() => setFiltersOpen(false), []);
  const FILTER_KEYS = ['workMode', 'ctcMin', 'skills', 'companyType', 'postedWithin', 'qualifyOnly', 'sort'];
  const activeFilters = FILTER_KEYS.filter((k) => p[k]).length;
  // Clears the filters in the sheet but keeps what was typed in the search box.
  const clearFilters = () => { const keep = {}; ['q', 'location', 'experience'].forEach((k) => { if (p[k]) keep[k] = p[k]; }); setParams(keep); };
  useEffect(() => {
    if (!filtersOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') closeFilters(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [filtersOpen, closeFilters]);

  return (
    <section className="pw-section" style={{ paddingTop: 'var(--space-10)' }}>
      {/* Every search/filter combination points Google at /jobs, so they are not indexed as duplicates. */}
      <Seo path="/jobs"
        title={p.q ? `${p.q} jobs` : 'Jobs for freshers and experienced professionals'}
        desc={`${p.q ? `${p.q} jobs` : 'Latest jobs'} for freshers and experienced professionals${p.location ? ` in ${p.location}` : ' across India'}. Apply with a verified skill score on TekTitans.`} />
      <div className="pw-container stack-6">
        <div className="stack-2"><h1 className="pw-h2">Find your next job</h1><p className="pw-support">{data ? `${data.total} ${data.total === 1 ? 'job' : 'jobs'} found` : 'Searching…'}</p></div>
        <div className="js-searchrow">
          <SearchBar key={`${p.q}|${p.location}|${p.experience}`} initial={p} locations={meta.data?.locations || []} onSearch={(s) => update(s)} />
          {/* Phones only: filters live in a bottom sheet opened by this button. */}
          <button type="button" className="js-filter-btn" onClick={() => setFiltersOpen(true)} aria-expanded={filtersOpen} aria-controls="job-filters"
            aria-label={activeFilters ? `Filters, ${activeFilters} applied` : 'Filters'}>
            <Icon name="filter" size={22} />{activeFilters > 0 && <span className="js-filter-badge" aria-hidden="true">{activeFilters}</span>}
          </button>
        </div>

        {filtersOpen && <div className="js-scrim" onClick={closeFilters} />}
        <div id="job-filters" className={`row-between js-filters ${filtersOpen ? 'is-open' : ''}`} role={filtersOpen ? 'dialog' : undefined} aria-modal={filtersOpen || undefined} aria-label={filtersOpen ? 'Filters' : undefined}>
          <div className="js-sheet-head">
            <h2>Filters</h2>
            <button type="button" className="icon-btn" onClick={closeFilters} aria-label="Close filters"><Icon name="close" /></button>
          </div>
          <div className="chips" role="group" aria-label="Filters">
            <label className="sr-only js-flabel" htmlFor="f-mode">Work mode</label>
            <select id="f-mode" className="chip" value={modeValue} onChange={(e) => update({ workMode: e.target.value })}>
              <option value="">Any work mode</option>{MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <label className="sr-only js-flabel" htmlFor="f-sal">Salary</label>
            <select id="f-sal" className="chip" value={p.ctcMin || ''} onChange={(e) => update({ ctcMin: e.target.value })}>{SALARY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <label className="sr-only js-flabel" htmlFor="f-skill">Skill</label>
            <select id="f-skill" className="chip" value={p.skills || ''} onChange={(e) => update({ skills: e.target.value })}>
              <option value="">Any skill</option>{(meta.data?.jobSkills || []).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <label className="sr-only js-flabel" htmlFor="f-ct">Company type</label>
            <select id="f-ct" className="chip" value={p.companyType || ''} onChange={(e) => update({ companyType: e.target.value })}>{CTYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <label className="sr-only js-flabel" htmlFor="f-date">Date posted</label>
            <select id="f-date" className="chip" value={p.postedWithin || ''} onChange={(e) => update({ postedWithin: e.target.value })}>{POSTED.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            {Object.keys(p).some((k) => k !== 'sort' && k !== 'page') && <button className="chip js-clear-inline" onClick={() => setParams({})}>Clear all</button>}
          </div>
          <div className="row">
            {user?.role === 'candidate'
              ? <Switch checked={p.qualifyOnly === 'true'} onChange={(v) => update({ qualifyOnly: v ? 'true' : '' })} label="Only jobs my scores qualify for" />
              : !user && <Link className="pw-support js-login-hint" to="/login" state={{ from: '/jobs?qualifyOnly=true' }}>Log in to see jobs you qualify for</Link>}
            <label className="sr-only js-flabel" htmlFor="f-sort">Sort</label>
            <select id="f-sort" className="select" style={{ width: 'auto', height: 40 }} value={p.sort || 'recent'} onChange={(e) => update({ sort: e.target.value === 'recent' ? '' : e.target.value })}>
              <option value="recent">Most recent</option><option value="ctc">Highest CTC</option>{user?.role === 'candidate' && <option value="match">Best skill match</option>}
            </select>
          </div>
          <div className="js-sheet-foot">
            <button type="button" className="pw-btn pw-btn--secondary" onClick={clearFilters} disabled={!activeFilters}>Clear all</button>
            <button type="button" className="pw-btn pw-btn--primary" onClick={closeFilters}>{data ? `Show ${data.total} ${data.total === 1 ? 'job' : 'jobs'}` : 'Show jobs'}</button>
          </div>
        </div>

        <ErrorBox error={error} onRetry={reload} />
        {loading && !data && <Spinner />}
        {data && !data.items.length && (
          <Empty title="No jobs match these filters" text={p.qualifyOnly ? 'Take a skill test to qualify for more jobs, or turn off the qualify filter.' : 'Try removing a filter or searching a broader skill.'}
            action={p.qualifyOnly && <Link className="pw-btn pw-btn--primary" to="/candidate/tests">Take a skill test</Link>} />
        )}
        <div className="pw-grid pw-grid--3" style={{ opacity: loading ? 0.6 : 1 }}>{data?.items.map((j) => <JobCard key={j._id} job={j} />)}</div>
        {data && data.total > PAGE_SIZE && <Pager page={data.page} total={data.total} limit={limit} onPage={(n) => { update({ page: String(n) }); window.scrollTo(0, 0); }} />}
      </div>
    </section>
  );
}
