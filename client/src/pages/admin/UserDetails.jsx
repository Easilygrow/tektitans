import { useState } from 'react';
import { Link } from 'react-router-dom';
import DocViewer from './DocViewer';
import { useApi } from '../../api/hooks';
import { download } from '../../api/client';
import { ErrorBox, Icon, Modal, Spinner, useToast } from '../../components/ui';
import { date } from '../../utils';

const TYPES = { startup: 'Startup', product: 'Product', service: 'IT services', mnc: 'MNC' };
const dash = (v) => (v === 0 || v ? v : <span className="muted">—</span>);
const link = (url) => (url ? <a href={/^https?:\/\//.test(url) ? url : `https://${url}`} target="_blank" rel="noopener noreferrer">{url}</a> : dash());

// One label/value row of the details window.
const Row = ({ label, children }) => <div className="ud__row"><dt>{label}</dt><dd>{children}</dd></div>;
const Section = ({ title, children }) => <section className="ud__section"><h3 className="ud__h">{title}</h3><dl className="ud__grid">{children}</dl></section>;

function Plan({ sub }) {
  if (!sub?.plan) return <span className="muted">No plan</span>;
  const live = sub.endsAt && new Date(sub.endsAt) > new Date();
  return <>{sub.name || sub.plan} <span className={`status status--dot status--${live ? 'active' : 'blocked'}`} style={{ marginLeft: 6 }}>{live ? `till ${date(sub.endsAt)}` : 'Expired'}</span></>;
}

const place = (x) => [x.address, x.city, x.state, x.pinCode, x.country].filter(Boolean).join(', ');

function Candidate({ u, extra, toast }) {
  return (
    <>
      <Section title="Profile">
        <Row label="Headline">{dash(u.designation)}</Row>
        <Row label="Domain">{dash(u.domain)}</Row>
        <Row label="Experience">{u.experienceYears ? `${u.experienceYears} years` : 'Fresher'}</Row>
        <Row label="Address">{dash(place(u))}</Row>
        <Row label="Plan"><Plan sub={u.subscription} /></Row>
        <Row label="LinkedIn">{link(u.linkedinUrl)}</Row>
        <Row label="GitHub">{link(u.githubUrl)}</Row>
        <Row label="Project">{link(u.projectLink)}</Row>
        <Row label="Resume">{u.resume?.name
          ? <button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" style={{ paddingInline: 0, height: 'auto' }} onClick={() => download(`/resumes/${u._id}`, u.resume.name).catch((e) => toast(e.message, 'error'))}><Icon name="download" size={16} />{u.resume.name}</button>
          : dash()}</Row>
      </Section>
      {u.about && <section className="ud__section"><h3 className="ud__h">About</h3><p className="ud__text">{u.about}</p></section>}
      <Section title="Education">
        {u.education?.length
          ? u.education.map((e, i) => <Row key={i} label={e.passingYear || '—'}><strong>{e.qualification}</strong>{e.specialization ? `, ${e.specialization}` : ''}<span className="ud__sub">{e.institution}</span></Row>)
          : <Row label={u.graduationYear || '—'}>{u.degree || u.college ? <><strong>{u.degree || '—'}</strong><span className="ud__sub">{u.college}</span></> : dash()}</Row>}
      </Section>
      {u.projects?.length > 0 && (
        <section className="ud__section"><h3 className="ud__h">Projects</h3>
          <ul className="proj-list">{u.projects.map((p, i) => (
            <li key={i}>
              <div className="proj-list__head"><strong>{p.title}</strong>{p.link && link(p.link)}</div>
              {p.technologies && <span className="proj-list__tech">{p.technologies}</span>}
              {p.description && <p>{p.description}</p>}
            </li>
          ))}</ul>
        </section>
      )}
      <Section title="Work experience">
        {u.workExperience?.length
          ? u.workExperience.map((w, i) => <Row key={i} label={[w.from, w.to || 'Now'].filter(Boolean).join(' – ')}><strong>{w.designation}</strong><span className="ud__sub">{w.company}</span></Row>)
          : <Row label="—"><span className="muted">No work experience added</span></Row>}
      </Section>
      <section className="ud__section"><h3 className="ud__h">Skills</h3>
        {u.skills?.length ? <div className="row" style={{ gap: 'var(--space-2)' }}>{u.skills.map((s) => <span key={s} className="pill">{s}</span>)}</div> : <p className="muted">No skills added</p>}
        {u.skillScores?.length > 0 && <div className="row" style={{ gap: 'var(--space-2)', marginTop: 'var(--space-3)' }}>{u.skillScores.map((s) => <span key={s.skill} className="pill pill--accent">{s.skill}: {s.score}%</span>)}</div>}
      </section>
      <Section title="Activity">
        <Row label="Tests taken">{extra.tests ?? 0}</Row>
        <Row label="Job applications">{extra.applications ?? 0}</Row>
      </Section>
    </>
  );
}

function Employer({ u, extra, toast, onDoc }) {
  const c = u.company;
  return (
    <>
      <Section title="Contact person">
        <Row label="Designation">{dash(u.designation)}</Row>
        <Row label="Custom role">{dash(u.accessRole?.name)}</Row>
      </Section>
      {!c ? <p className="muted">No company profile yet.</p> : (
        <Section title="Company">
          <Row label="Name"><strong>{c.name}</strong>{c.verification && <span className={`status status--dot status--${c.verification === 'verified' ? 'active' : 'blocked'}`} style={{ marginLeft: 8, textTransform: 'capitalize' }}>{c.verification}</span>}</Row>
          <Row label="Type">{c.type === 'other' ? dash(c.typeOther) : dash(TYPES[c.type] || c.type)}</Row>
          <Row label="Industry">{dash(c.industry)}</Row>
          <Row label="Size">{dash(c.size)}</Row>
          <Row label="GSTIN">{dash(c.gstNumber)}</Row>
          <Row label="Website">{link(c.website)}</Row>
          <Row label="Address">{dash(place(c))}</Row>
          <Row label="Plan"><Plan sub={c.subscription} /></Row>
          <Row label="Document">{c.document?.name
            ? <span className="row" style={{ gap: 'var(--space-3)' }}><button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" style={{ paddingInline: 0, height: 'auto' }} onClick={() => onDoc(c)}><Icon name="eye" size={16} />View {c.document.kind || 'document'}</button><button type="button" className="pw-btn pw-btn--ghost pw-btn--sm" style={{ paddingInline: 0, height: 'auto' }} onClick={() => download(`/admin/companies/${c._id}/document`, c.document.name).catch((e) => toast(e.message, 'error'))}><Icon name="download" size={16} />Download</button></span>
            : dash()}</Row>
          <Row label="Jobs posted"><Link to={`/admin/jobs?company=${c._id}&cname=${encodeURIComponent(c.name)}`}>{extra.jobs ?? 0} {extra.jobs === 1 ? 'job' : 'jobs'}</Link></Row>
          <Row label="Team members">{extra.team ?? 0}</Row>
        </Section>
      )}
      {c?.about && <section className="ud__section"><h3 className="ud__h">About the company</h3><p className="ud__text">{c.about}</p></section>}
    </>
  );
}

// Read-only window with everything the portal has about one user.
export default function UserDetails({ id, onClose, onEdit }) {
  const { data, loading, error, reload } = useApi(`/admin/users/${id}/details`);
  const toast = useToast();
  const u = data?.user;
  const [doc, setDoc] = useState(null);
  if (doc) return <DocViewer company={doc} onClose={() => setDoc(null)} />;
  return (
    <Modal title="User details" wide onClose={onClose}
      footer={<><button className="pw-btn pw-btn--secondary" onClick={onClose}>Close</button>{u && <button className="pw-btn pw-btn--primary" onClick={() => onEdit(u)}><Icon name="edit" size={18} />Edit</button>}</>}>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading || !u ? <Spinner /> : (
        <div className="ud">
          <div className="ud__head">
            <span className="avatar avatar--lg" aria-hidden="true">{u.avatar ? <img src={u.avatar} alt="" /> : (u.name || '?').trim()[0]?.toUpperCase()}</span>
            <div className="ud__who">
              <strong>{u.name}</strong>
              <span>{u.email}{u.phone ? ` · ${u.phone}` : ''}</span>
              <span className="row" style={{ gap: 'var(--space-2)', marginTop: 4 }}>
                <span className="pill">{u.role === 'candidate' ? 'Candidate' : u.role === 'employer' ? 'Employer' : 'Admin'}</span>
                <span className={`status status--dot status--${u.status === 'active' ? 'active' : 'blocked'}`}>{u.status === 'active' ? 'Active' : 'Blocked'}</span>
                <span className="muted" style={{ fontSize: 13 }}>Joined {date(u.createdAt)}</span>
                {u.role === 'candidate' && u.profileCompleteness != null && <span className="muted" style={{ fontSize: 13 }}>· Profile {u.profileCompleteness}% complete</span>}
              </span>
            </div>
          </div>
          {u.role === 'candidate' ? <Candidate u={u} extra={data} toast={toast} />
            : u.role === 'employer' ? <Employer u={u} extra={data} toast={toast} onDoc={setDoc} />
            : <Section title="Admin"><Row label="Organization">{dash(u.organization)}</Row><Row label="Designation">{dash(u.designation)}</Row><Row label="Access">{u.accessRole?.name || 'Full access'}</Row></Section>}
        </div>
      )}
    </Modal>
  );
}
