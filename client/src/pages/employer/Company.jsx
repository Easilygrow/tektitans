import { useEffect, useRef, useState } from 'react';
import { useApi } from '../../api/hooks';
import { api, download } from '../../api/client';
import { ErrorBox, Icon, Spinner, Status, useToast } from '../../components/ui';
import { resizeImage } from '../../utils';
import { useAuth } from '../../api/auth';
import { useNavigate } from 'react-router-dom';
import { needsPlan } from '../../components/Layouts';
import { INDIA_CITIES as CITIES, INDIA_STATES as STATES } from '../../data/indiaCities';

const FIELDS = ['name', 'website', 'gstNumber', 'industry', 'size', 'type', 'typeOther', 'country', 'state', 'city', 'pinCode', 'address', 'about'];
// Keep in step with DOC_KINDS in server/src/utils/resume.js.
const DOC_KINDS = ['GST certificate', 'Certificate of incorporation', 'Udyam / MSME certificate', 'Shop & establishment licence', 'Other registration proof'];
const DOC_MAX = 5 * 1024 * 1024;
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const kb = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// Every field is required; the messages show under each field.
function check(f, hasDoc) {
  const e = {};
  const need = (k, msg) => { if (!String(f[k] ?? '').trim()) e[k] = msg; };
  need('name', 'Enter the company name');
  need('website', 'Enter the website');
  need('gstNumber', 'Enter the GSTIN');
  need('type', 'Select the company type');
  if (f.type === 'other') need('typeOther', 'Type your company type');
  need('industry', 'Enter the industry');
  need('size', 'Select the team size');
  need('country', 'Select a country');
  need('state', 'Select a state');
  need('city', 'Select a city');
  need('pinCode', 'Enter the PIN code');
  need('address', 'Enter the full address');
  need('about', 'Write a few lines about the company');
  if (!e.website && !/^https?:\/\/[^\s.]+\.[^\s]+$/i.test(f.website.trim())) e.website = 'Start with http:// or https://';
  if (!e.gstNumber && !GSTIN.test(f.gstNumber.trim().toUpperCase())) e.gstNumber = 'Enter a valid 15-character GSTIN';
  if (!e.pinCode && !/^[1-9][0-9]{5}$/.test(f.pinCode)) e.pinCode = 'PIN code must be 6 digits';
  if (!hasDoc) e.document = 'Upload a business document';
  return e;
}

function Field({ id, label, error, hint, children, wide }) {
  return (
    <div className="field" style={wide ? { gridColumn: '1 / -1' } : undefined}>
      <label htmlFor={id}>{label}<span className="req" aria-hidden="true">*</span></label>
      {children}
      {error ? <span className="field-error" id={`${id}-err`} role="alert">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}
const errProps = (id, error) => (error ? { 'aria-invalid': true, 'aria-describedby': `${id}-err` } : {});

export default function CompanyProfile() {
  const { user, refresh } = useAuth();
  const nav = useNavigate();
  const firstTime = !!user?.profilePending;
  const { data, loading, error } = useApi('/employer/company');
  const toast = useToast();
  const [f, setF] = useState(null);
  const [errors, setErrors] = useState({});
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [logo, setLogo] = useState('');
  const [doc, setDoc] = useState(null); // { name, size, kind, uploadedAt }
  const [docKind, setDocKind] = useState('');
  const [docBusy, setDocBusy] = useState(false);
  const [cityOther, setCityOther] = useState(false);
  const fileRef = useRef(null);
  const docRef = useRef(null);
  useEffect(() => {
    if (!data) return;
    const c = data.company;
    setF({ ...Object.fromEntries(FIELDS.map((k) => [k, c[k] ?? ''])), country: c.country || 'India', type: c.type || '' });
    setLogo(c.logo || '');
    setDoc(c.document?.name ? c.document : null);
    setDocKind(c.document?.kind || '');
  }, [data]);
  if (loading || !f) return error ? <ErrorBox error={error} /> : <Spinner />;

  async function pickLogo(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { toast('Choose a JPEG, PNG or WEBP image', 'error'); return; }
    if (file.size > 10 * 1024 * 1024) { toast('That image is over 10 MB', 'error'); return; }
    try { setLogo(await resizeImage(file)); } catch (e) { toast(e.message, 'error'); } finally { if (fileRef.current) fileRef.current.value = ''; }
  }
  async function pickDoc(file) {
    if (!file) return;
    try {
      if (!docKind) throw new Error('First choose the document type');
      if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) throw new Error('Upload the document as a PDF, JPG or PNG file');
      if (file.size > DOC_MAX) throw new Error('The file is too large. Upload a file under 5 MB.');
      const form = new FormData(); form.append('kind', docKind); form.append('file', file);
      setDocBusy(true);
      const { company } = await api('/employer/company/document', { method: 'POST', form });
      setDoc(company.document); setErrors((x) => ({ ...x, document: undefined, docKind: undefined }));
      toast('Document uploaded');
    } catch (e) { toast(e.message, 'error'); } finally { setDocBusy(false); if (docRef.current) docRef.current.value = ''; }
  }
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setErrors({ ...errors, [k]: undefined }); };
  const cities = CITIES[f.state] || [];
  const showOtherCity = cityOther || (!!f.city && !cities.includes(f.city));

  async function save(e) {
    e.preventDefault(); setErr(null);
    const found = check(f, !!doc);
    setErrors(found);
    if (Object.keys(found).length) {
      toast('Please fill in all the required fields', 'error');
      const first = document.querySelector('[aria-invalid="true"], #c-doc-section');
      if (first && found.document && Object.keys(found).length === 1) document.getElementById('c-doc-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      else first?.focus?.();
      return;
    }
    setBusy(true);
    try {
      const body = Object.fromEntries(FIELDS.map((k) => [k, String(f[k] ?? '').trim()]));
      if (body.type !== 'other') delete body.typeOther;
      body.gstNumber = body.gstNumber.toUpperCase();
      body.logo = logo; // '' removes it
      await api('/employer/company', { method: 'PUT', body }); toast('Company profile saved');
      const u = await refresh();
      // First-time setup: choose a plan if there is none yet, then the dashboard.
      if (firstTime) nav(needsPlan(u) ? '/plans' : '/employer', { replace: true });
    }
    catch (e2) { setErr(e2); } finally { setBusy(false); }
  }

  return (
    <form className="stack-6" onSubmit={save} noValidate style={{ maxWidth: 880 }}>
      <div className="page-head"><div><h1 className="pw-h2">Company profile</h1><p className="pw-support">{firstTime ? 'Welcome! Complete your company profile first, then save to continue. ' : 'Shown on your job posts. '}All fields marked * are required. Verification: <Status value={data.company.verification} /></p></div></div>
      <ErrorBox error={err} />

      <section className="pw-card stack-6">
        <h2 className="pw-h4">Company details</h2>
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
          <Field id="c-name" label="Company name" error={errors.name}><input id="c-name" className="input" value={f.name} onChange={set('name')} {...errProps('c-name', errors.name)} /></Field>
          <Field id="c-web" label="Website" error={errors.website}><input id="c-web" className="input" type="url" value={f.website} onChange={set('website')} placeholder="https://" {...errProps('c-web', errors.website)} /></Field>
          <Field id="c-gst" label="GSTIN" error={errors.gstNumber} hint="Used only to verify your company."><input id="c-gst" className="input" maxLength={15} value={f.gstNumber} onChange={(e) => { setF({ ...f, gstNumber: e.target.value.toUpperCase().replace(/\s/g, '') }); setErrors({ ...errors, gstNumber: undefined }); }} placeholder="15-character GSTIN" {...errProps('c-gst', errors.gstNumber)} /></Field>
          <Field id="c-type" label="Company type" error={errors.type}><select id="c-type" className="select" value={f.type} onChange={set('type')} {...errProps('c-type', errors.type)}><option value="">Select</option><option value="startup">Startup</option><option value="product">Product</option><option value="service">IT services</option><option value="mnc">MNC</option><option value="other">Other</option></select>
            {f.type === 'other' && <><input id="c-type-other" className="input" style={{ marginTop: 'var(--space-2)' }} aria-label="Type your company type" maxLength={60} value={f.typeOther} onChange={set('typeOther')} placeholder="e.g. NGO, Consultancy, Agency" autoFocus {...errProps('c-type-other', errors.typeOther)} />{errors.typeOther && <span className="field-error" id="c-type-other-err" role="alert">{errors.typeOther}</span>}</>}</Field>
          <Field id="c-ind" label="Industry" error={errors.industry}><input id="c-ind" className="input" value={f.industry} onChange={set('industry')} placeholder="e.g. IT services, Fintech, Retail" {...errProps('c-ind', errors.industry)} /></Field>
          <Field id="c-size" label="Team size" error={errors.size}><select id="c-size" className="select" value={f.size} onChange={set('size')} {...errProps('c-size', errors.size)}><option value="">Select</option>{['1-10', '11-50', '51-200', '201-1000', '1000+'].map((s) => <option key={s} value={s}>{s}</option>)}</select></Field>
        </div>
        <Field id="c-about" label="About the company" error={errors.about} wide><textarea id="c-about" className="textarea" maxLength={1200} value={f.about} onChange={set('about')} {...errProps('c-about', errors.about)} /></Field>
      </section>

      <section className="pw-card stack-6">
        <h2 className="pw-h4">Company address</h2>
        <div className="form-grid">
          <Field id="c-country" label="Country" error={errors.country}><select id="c-country" className="select" value={f.country} onChange={set('country')} {...errProps('c-country', errors.country)}><option value="India">India</option></select></Field>
          <Field id="c-state" label="State" error={errors.state}>
            <select id="c-state" className="select" value={f.state} onChange={(e) => { setF({ ...f, state: e.target.value, city: '' }); setCityOther(false); setErrors({ ...errors, state: undefined }); }} {...errProps('c-state', errors.state)}>
              <option value="">Select state</option>{STATES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field id="c-city" label="City" error={errors.city}>
            <select id="c-city" className="select" disabled={!f.state} value={showOtherCity ? '__other' : f.city}
              onChange={(e) => { const v = e.target.value; if (v === '__other') { setCityOther(true); setF({ ...f, city: '' }); } else { setCityOther(false); setF({ ...f, city: v }); } setErrors({ ...errors, city: undefined }); }} {...errProps('c-city', errors.city)}>
              <option value="">{f.state ? 'Select city' : 'Select a state first'}</option>
              {cities.map((c) => <option key={c} value={c}>{c}</option>)}
              {f.state && <option value="__other">Other city</option>}
            </select>
            {showOtherCity && <input className="input" style={{ marginTop: 'var(--space-2)' }} aria-label="Type your city" value={f.city} onChange={set('city')} placeholder="Type your city" maxLength={60} autoFocus={cityOther} />}
          </Field>
          <Field id="c-pin" label="PIN code" error={errors.pinCode}><input id="c-pin" className="input" inputMode="numeric" maxLength={6} value={f.pinCode} onChange={(e) => { setF({ ...f, pinCode: e.target.value.replace(/\D/g, '').slice(0, 6) }); setErrors({ ...errors, pinCode: undefined }); }} placeholder="6 digits, e.g. 226001" {...errProps('c-pin', errors.pinCode)} /></Field>
        </div>
        <Field id="c-address" label="Address" error={errors.address} wide><textarea id="c-address" className="textarea" style={{ minHeight: 96 }} maxLength={300} value={f.address} onChange={set('address')} placeholder="Building, street, area" {...errProps('c-address', errors.address)} /></Field>
      </section>

      <section className="pw-card stack-6" id="c-doc-section">
        <div className="stack-1"><h2 className="pw-h4">Business document<span className="req" aria-hidden="true">*</span></h2><span className="pw-support">Proof that your company is registered. Only our team sees it, to verify your company. PDF, JPG or PNG, up to 5 MB.</span></div>
        <div className="form-grid">
          <Field id="c-dockind" label="Document type">
            <select id="c-dockind" className="select" value={docKind} onChange={(e) => setDocKind(e.target.value)}><option value="">Select</option>{DOC_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</select>
          </Field>
        </div>
        <input ref={docRef} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" hidden onChange={(e) => pickDoc(e.target.files?.[0])} />
        {doc ? (
          <div className="co-doc">
            <span className="co-doc__icon"><Icon name="file" size={22} /></span>
            <div className="co-doc__text"><strong>{doc.name}</strong><span className="hint">{doc.kind} · {kb(doc.size)}</span></div>
            <div className="row" style={{ gap: 'var(--space-2)' }}>
              <button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" onClick={() => download('/employer/company/document', doc.name).catch((e) => toast(e.message, 'error'))}><Icon name="download" size={16} />View</button>
              <button type="button" className="pw-btn pw-btn--secondary pw-btn--sm" disabled={docBusy} onClick={() => docRef.current?.click()}><Icon name="upload" size={16} />{docBusy ? 'Uploading…' : 'Replace'}</button>
            </div>
          </div>
        ) : (
          <button type="button" className={`co-doc co-doc--empty ${errors.document ? 'is-error' : ''}`} disabled={docBusy} onClick={() => (docKind ? docRef.current?.click() : toast('First choose the document type', 'error'))}>
            <span className="co-doc__icon"><Icon name="upload" size={22} /></span>
            <div className="co-doc__text"><strong>{docBusy ? 'Uploading…' : 'Upload business document'}</strong><span className="hint">{docKind ? 'Click to choose a PDF, JPG or PNG file' : 'Choose the document type first'}</span></div>
          </button>
        )}
        {errors.document && <span className="field-error" role="alert">{errors.document}</span>}
      </section>
      <div><button className="pw-btn pw-btn--primary pw-btn--lg" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>
    </form>
  );
}
