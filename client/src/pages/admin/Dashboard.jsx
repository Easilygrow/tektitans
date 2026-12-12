import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { ErrorBox, Icon, Spinner } from '../../components/ui';
import { rupees } from '../../utils';

const RANGES = [7, 14, 30];

// Soft wave at the bottom of a card, in the card's colour (--c).
const Wave = ({ className = 'ad-wave' }) => (
  <svg className={className} viewBox="0 0 200 60" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 60C40 58 70 50 105 38S165 12 200 4V60Z" />
  </svg>
);

// A round number at or above max for the y-axis, with up to 4 steps.
function axisTicks(max) {
  if (max <= 4) return Array.from({ length: Math.max(max, 2) + 1 }, (_, i) => i); // 0-2 at least, so a single 1 is not full height
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

function KpiCard({ label, value, icon, color, to, trend, note, wide }) {
  const body = (
    <>
      <span className="ad-kpi__icon"><Icon name={icon} size={22} /></span>
      <span className="ad-kpi__text">
        <span className="ad-kpi__label">{label}</span>
        <span className="ad-kpi__value">{value}</span>
        {note && <span className="ad-kpi__note">{note}</span>}
      </span>
      {trend && <Icon name="trendUp" size={20} style={{ position: 'absolute', right: 20, bottom: 18, color: 'var(--c)', zIndex: 1 }} />}
      <Wave />
    </>
  );
  const cls = `ad-kpi${wide ? ' ad-kpi--highlight' : ''}`;
  return to
    ? <Link className={cls} style={{ '--c': color }} to={to}>{body}</Link>
    : <div className={cls} style={{ '--c': color }}>{body}</div>;
}

// Bar chart for one daily series. The range picker loads 7 or 30 days from the server; 14 comes with the page.
function TrendCard({ title, icon, kind, initial }) {
  const [days, setDays] = useState(14);
  const other = useApi(days === 14 ? null : `/admin/stats/trend?kind=${kind}&days=${days}`, [days]);
  const series = days === 14 ? initial : other.data?.series || null;
  const max = Math.max(0, ...(series || []).map((d) => d.n));
  const ticks = axisTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const stride = days > 14 ? 3 : 1;
  const total = (series || []).reduce((a, d) => a + d.n, 0);

  return (
    <section className="pw-card ad-chart-card">
      <div className="ad-chart-card__head">
        <h2 className="ad-card-title"><Icon name={icon} size={24} style={{ color: 'var(--accent)' }} />{title}</h2>
        <label className="ad-range">
          <Icon name="calendar" size={16} />
          <span className="sr-only">Range for {title}</span>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {RANGES.map((d) => <option key={d} value={d}>Last {d} days</option>)}
          </select>
          <Icon name="chevronDown" size={16} />
        </label>
      </div>
      {other.error && <ErrorBox error={other.error} onRetry={other.reload} />}
      {!series ? <Spinner /> : (
        <div className="ad-chart" role="img" aria-label={`${title}, last ${days} days: ${total} in total. ${series.map((d) => `${d.date} ${d.n}`).join(', ')}`}>
          <div className="ad-chart__axis" aria-hidden="true">
            {[...ticks].reverse().map((t) => <span key={t}>{t}</span>)}
          </div>
          <div className="ad-chart__plot">
            {ticks.map((t) => <span key={t} className="ad-chart__grid" style={{ bottom: `calc(26px + (100% - 26px) * ${t / top})` }} />)}
            <div className="ad-chart__bars" style={{ opacity: other.loading ? 0.5 : 1 }}>
              {series.map((d, i) => (
                <div key={d.date} className="ad-chart__col" title={`${d.date}: ${d.n}`}>
                  <div className="ad-chart__bar-wrap">
                    {d.n > 0 && <span className="ad-chart__value" style={{ bottom: `calc(${(d.n / top) * 100}% + 4px)` }}>{d.n}</span>}
                    <div className={`ad-chart__bar${d.n ? '' : ' is-zero'}`} style={{ height: d.n ? `${(d.n / top) * 100}%` : undefined }} />
                  </div>
                  <span className="ad-chart__label">{i % stride === 0 || i === series.length - 1 ? d.date.slice(8) : ''}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default function AdminDashboard() {
  const { data, loading, error, reload } = useApi('/admin/stats');
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const k = data.kpis;
  const attention = [
    ['Jobs awaiting approval', k.pendingJobs, '/admin/jobs?status=pending', 'clock', '#f59e0b'],
    ['Employers to verify', k.pendingCompanies, '/admin/companies?verification=pending', 'shield', '#3b82f6']
  ];
  const plans = [['trial', '30 days free trial', '#14b8a6'], ['half', '6 months', '#3b82f6'], ['year', '1 year', '#8b5cf6']];

  return (
    <div className="ad">
      <div className="page-head"><div><h1 className="pw-h2">Admin Dashboard</h1><p className="pw-support">Platform overview and key insights</p></div></div>

      <div className="ad-kpis">
        <KpiCard label="Candidates" value={k.candidates} icon="users" color="#14b8a6" to="/admin/users?role=candidate" trend />
        <KpiCard label="Employers" value={k.employers} icon="briefcase" color="#3b82f6" to="/admin/users?role=employer" trend />
        <KpiCard label="Active Jobs" value={k.activeJobs} icon="checkCircle" color="#8b5cf6" to="/admin/jobs?status=approved" trend />
        <KpiCard label="Applications" value={k.applications} icon="grid" color="#f59e0b" />
        <KpiCard label="Tests Taken" value={k.tests} icon="clipboard" color="#10b981" />
        <KpiCard label="Plan Value" value={data.revenue ? rupees(data.revenue) : '₹0'} icon="coins" color="#eab308" to="/admin/plans" wide
          note={`Paid plans: ${data.paidSubscriptions || 0} · Not collected: yet`} />
      </div>

      <div className="ad-main">
        <div className="ad-charts">
          <TrendCard title="Applications" icon="chart" kind="applications" initial={data.trend.applications} />
          <TrendCard title="New sign-ups" icon="userPlus" kind="signups" initial={data.trend.signups} />
        </div>
        <aside className="ad-side">
          <section className="pw-card ad-side-card">
            <div className="row-between">
              <h2 className="ad-card-title"><Icon name="bell" size={24} style={{ color: '#f59e0b' }} />Needs your attention</h2>
              <Link className="ad-link" to="/admin/jobs?status=pending">View all<Icon name="arrowRight" size={16} /></Link>
            </div>
            <div className="ad-list">
              {attention.map(([label, n, to, icon, color]) => (
                <Link key={label} className="ad-attn" to={to} style={{ '--c': color }}>
                  <span className="ad-attn__icon"><Icon name={icon} size={20} /></span>
                  <span className="ad-attn__label">{label}</span>
                  <span className={`ad-count${n ? ' is-on' : ''}`}>{n}</span>
                </Link>
              ))}
            </div>
          </section>
          <section className="pw-card ad-side-card ad-side-card--wave">
            <h2 className="ad-card-title"><Icon name="calendar" size={24} style={{ color: 'var(--ink-muted)' }} />Subscriptions by plan</h2>
            <div className="ad-list">
              {plans.map(([key, label, color]) => (
                <div key={key} className="ad-plan"><span className="ad-plan__dot" style={{ background: color }} /><span>{label}</span><strong>{data.plans[key] || 0}</strong></div>
              ))}
            </div>
            <Wave className="ad-wave ad-wave--side" />
          </section>
        </aside>
      </div>
    </div>
  );
}
