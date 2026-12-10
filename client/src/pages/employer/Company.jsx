import { useEffect, useRef, useState } from 'react';
import { useApi } from '../../api/hooks';
import { api } from '../../api/client';
import { ErrorBox, Icon, Spinner, Status, useToast } from '../../components/ui';
import { resizeImage } from '../../utils';
import { useAuth } from '../../api/auth';
import { useNavigate } from 'react-router-dom';
import { needsPlan } from '../../components/Layouts';

const FIELDS = ['name', 'website', 'gstNumber', 'industry', 'size', 'city', 'type', 'about'];

export default function CompanyProfile() {
  const { user, refresh } = useAuth();
  const nav = useNavigate();
  const firstTime = !!user?.profilePending;
  const { data, loading, error } = useApi('/employer/company');
  const toast = useToast();
  const [f, setF] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [logo, setLogo] = useState('');
  const fileRef = useRef(null);
  useEffect(() => { if (data) { setF(Object.fromEntries(FIELDS.map((k) => [k, data.company[k] ?? '']))); setLogo(data.company.logo || ''); } }, [data]);
  if (loading || !f) return error ? <ErrorBox error={error} /> : <Spinner />;

  async function pickLogo(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast('Choose a JPEG, PNG or WEBP image', 'error'); return; }
    if (file.size > 10 * 1024 * 1024) { toast('That image is over 10 MB', 'error'); return; }
    try { setLogo(await resizeImage(file)); } catch (e) { toast(e.message, 'error'); } finally { if (fileRef.current) fileRef.current.value = ''; }
  }
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const body = { ...f }; Object.keys(body).forEach((k) => body[k] === '' && delete body[k]);
      body.logo = logo; // '' removes it
      await api('/employer/company', { method: 'PUT', body }); toast('Company profile saved');
      const u = await refresh();
      // First-time setup: choose a plan if there is none yet, then the dashboard.
      if (firstTime) nav(needsPlan(u) ? '/plans' : '/employer', { replace: true });
    }
    catch (e2) { setErr(e2); } finally { setBusy(false); }
  }

  return (
    <form className="stack-6" onSubmit={save} style={{ maxWidth: 880 }}>
      <div className="page-head"><div><h1 className="pw-h2">Company profile</h1><p className="pw-support">{firstTime ? 'Welcome! Complete your company profile first, then save to continue. ' : 'Shown on your job posts. '}Verification: <Status value={data.company.verification} /></p></div></div>
      <ErrorBox error={err} />
      <section className="pw-card stack-6">
        <div className="co-logo">
          <span className="co-logo__preview" aria-hidden="true">{logo ? <img src={logo} alt="" /> : (f.name || '?').trim()[0]?.toUpperCase()}</span>
          <div className="stack-2">
            <strong>Company logo</strong>
            <span className="hint">Shown on your job cards. JPEG, PNG or WEBP; a square image works best.</span>
            <div className="row" style={{ gap: 'var(--space-2)' }}>
              <label className="pw-btn pw-btn--secondary pw-btn--sm" style={{ cursor: 'pointer' }}>
                <Icon name="upload" size={16} />{logo ? 'Change logo' : 'Upload logo'}
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => pickLogo(e.target.files[0])} />
              </label>
              {logo && <button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" onClick={() => setLogo('')}><Icon name="trash" size={16} />Remove</button>}
            </div>
          </div>
        </div>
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
