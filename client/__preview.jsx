// TEMPORARY preview of the admin dashboard with sample data. Delete after checking.
import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import './src/styles/tokens.css';
import './src/styles/bundle.css';
import './src/styles/app.css';
import Dashboard from './src/pages/admin/Dashboard';
const day = (i, n) => ({ date: `2026-12-${String(i).padStart(2, '0')}`, n });
const apps = [0,0,0,0,0,0,1,0,0,1,1,0,0,0].map((n, i) => day(i + 1, n));
const sign = [0,0,0,0,0,1,2,0,0,0,2,0,0,0].map((n, i) => day(i + 1, n));
const stats = { kpis: { candidates: 3, employers: 2, activeJobs: 3, pendingJobs: 0, applications: 3, tests: 4, pendingCompanies: 0 }, plans: { trial: 4, half: 1, year: 2 }, revenue: 2497, paidSubscriptions: 4, trend: { applications: apps, signups: sign } };
window.fetch = async (url) => {
  const u = String(url);
  const body = u.includes('/stats/trend') ? { series: Array.from({ length: Number(new URL(u, location.href).searchParams.get('days')) }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, n: i % 4 === 0 ? 3 : i % 3 })) } : stats;
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
};
const theme = new URLSearchParams(location.search).get('theme') || 'light';
createRoot(document.getElementById('root')).render(
  <MemoryRouter><div className="pw-root" data-theme={theme} style={{ minHeight: '100vh', background: 'var(--surface)', padding: 32 }}><Dashboard /></div></MemoryRouter>
);
