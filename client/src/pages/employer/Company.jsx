import { useEffect, useState } from 'react';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { ErrorBox, Spinner, Status, useToast } from '../../components/ui';

const FIELDS = ['name', 'website', 'gstNumber', 'industry', 'size', 'city', 'type', 'about'];

export default function CompanyProfile() {
  const { data, loading, error } = useApi('/employer/company');
  const toast = useToast();
  const [f, setF] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setF(Object.fromEntries(FIELDS.map((k) => [k, data.company[k] ?? '']))); }, [data]);
  if (loading || !f) return error ? <ErrorBox error={error} /> : <Spinner />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { const body = { ...f }; Object.keys(body).forEach((k) => body[k] === '' && delete body[k]); await api('/employer/company', { method: 'PUT', body }); toast('Company profile saved'); }
    catch (e2) { setErr(e2); } finally { setBusy(false); }
  }

  return (
    <form className="stack-6" onSubmit={save} style={{ maxWidth: 880 }}>
      <div className="page-head"><div><h1 className="pw-h2">Company profile</h1><p className="pw-support">Shown on your job posts. Verification: <Status value={data.company.verification} /></p></div></div>
      <ErrorBox error={err} />
      <section className="pw-card stack-6">
        <div className="form-grid">
          <div className="field"><label htmlFor="c-name">Company name</label><input id="c-name" className="input" required value={f.name} onChange={set('name')} /></div>
          <div className="field"><label htmlFor="c-web">Website</label><input id="c-web" className="input" value={f.website} onChange={set('website')} placeholder="https://" /></div>
          <div className="field"><label htmlFor="c-gst">GSTIN</label><input id="c-gst" className="input" maxLength={15} value={f.gstNumber} onChange={set('gstNumber')} placeholder="15-character GSTIN" /><span className="hint">Used only to verify your company.</span></div>
          <div className="field"><label htmlFor="c-type">Company type</label><select id="c-type" className="select" value={f.type} onChange={set('type')}><option value="startup">Startup</option><option value="product">Product</option><option value="service">IT services</option><option value="mnc">MNC</option><option value="other">Other</option></select></div>
          <div className="field"><label htmlFor="c-ind">Industry</label><input id="c-ind" className="input" value={f.industry} onChange={set('industry')} /></div>
          <div className="field"><label htmlFor="c-size">Team size</label><select id="c-size" className="select" value={f.size} onChange={set('size')}><option value="">Select</option>{['1-10', '11-50', '51-200', '201-1000', '1000+'].map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
          <div className="field"><label htmlFor="c-city">City</label><input id="c-city" className="input" value={f.city} onChange={set('city')} /></div>
        </div>
        <div className="field"><label htmlFor="c-about">About the company</label><textarea id="c-about" className="textarea" maxLength={1200} value={f.about} onChange={set('about')} /></div>
      </section>
      <div><button className="pw-btn pw-btn--primary pw-btn--lg" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
    </form>
  );
}
