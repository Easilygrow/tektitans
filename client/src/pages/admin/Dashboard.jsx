import { Link } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { ErrorBox, Spinner } from '../../components/ui';

function Trend({ title, series }) {
  const max = Math.max(1, ...series.map((d) => d.n));
  const total = series.reduce((a, d) => a + d.n, 0);
  return (
    <section className="pw-card stack-4">
      <div className="card-head"><h2 className="pw-h4">{title}</h2><span className="pw-support">{total} in 14 days</span></div>
      <div className="chart" role="img" aria-label={`${title}: ${series.map((d) => `${d.date} ${d.n}`).join(', ')}`}>
        {series.map((d) => (
          <div key={d.date} className="chart__col" title={`${d.date}: ${d.n}`}>
            <span className="pw-label" style={{ fontSize: 11, fontWeight: 500 }}>{d.n || ''}</span>
            <div className="chart__bar" style={{ height: `${(d.n / max) * 130}px` }} />
            <span className="chart__label">{d.date.slice(8)}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function AdminDashboard() {
  const { data, loading, error, reload } = useApi('/admin/stats');
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const k = data.kpis;
  const tiles = [
    ['Candidates', k.candidates, '/admin/users?role=candidate'], ['Employers', k.employers, '/admin/users?role=employer'],
    ['Active jobs', k.activeJobs, '/admin/jobs?status=approved'], ['Applications', k.applications], ['Tests taken', k.tests]
  ];
  return (
    <>
      <div className="page-head"><div><h1 className="pw-h2">Admin dashboard</h1><p className="pw-support">Platform overview</p></div></div>
      <div className="tiles">
        {tiles.map(([l, v, to]) => to
          ? <Link key={l} className="tile" to={to}><span className="pw-label">{l}</span><span className="tile__value">{v}</span></Link>
          : <div key={l} className="tile"><span className="pw-label">{l}</span><span className="tile__value">{v}</span></div>)}
        <div className="tile"><span className="pw-label">Revenue</span><span className="tile__value" style={{ fontSize: 22 }}>[Revenue]</span><span className="pw-label" style={{ fontWeight: 500 }}>Paid listings: {(data.plans.standard || 0) + (data.plans.featured || 0)}</span></div>
      </div>
      <div className="two-col">
        <div className="main-col">
          <Trend title="Applications" series={data.trend.applications} />
          <Trend title="New sign-ups" series={data.trend.signups} />
        </div>
        <aside className="side-col">
          <section className="pw-card stack-4">
            <h2 className="pw-h4">Needs your attention</h2>
            <Link className="row-between" to="/admin/jobs?status=pending" style={{ textDecoration: 'none', color: 'var(--ink)', padding: 'var(--space-3) 0', borderBottom: '1px solid var(--line)' }}><span>Jobs awaiting approval</span><strong>{k.pendingJobs}</strong></Link>
            <Link className="row-between" to="/admin/companies?verification=pending" style={{ textDecoration: 'none', color: 'var(--ink)', padding: 'var(--space-3) 0' }}><span>Employers to verify</span><strong>{k.pendingCompanies}</strong></Link>
          </section>
          <section className="pw-card stack-4">
            <h2 className="pw-h4">Listings by plan</h2>
            {['basic', 'standard', 'featured'].map((p) => <div key={p} className="row-between"><span style={{ textTransform: 'capitalize' }}>{p}</span><strong>{data.plans[p] || 0}</strong></div>)}
          </section>
        </aside>
      </div>
    </>
  );
}
