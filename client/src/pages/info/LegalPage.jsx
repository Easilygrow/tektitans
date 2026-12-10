import Seo from '../../components/Seo';
import { Link } from 'react-router-dom';
import { BUSINESS } from '../../data/business';
import { PageBanner } from '../../components/SiteBanner';

// Shared layout for Privacy, Terms and Refund. sections: [{ h, p: [string | JSX], list: [string | JSX] }]
export default function LegalPage({ title, seoTitle, desc, intro, sections }) {
  return (
    <>
    <Seo title={seoTitle || title} desc={desc} />
    <PageBanner eyebrow="Legal" title={title} lead={`Last updated: ${BUSINESS.policiesUpdated}`} center compact />
    <section className="pw-section site-after-banner">
      <div className="pw-container">
        <article className="legal pw-card">
          {intro && <p>{intro}</p>}
          <nav className="legal__toc" aria-label="On this page">
            <ol>{sections.map((s, i) => <li key={s.h}><a href={`#s${i + 1}`}>{s.h}</a></li>)}</ol>
          </nav>
          {sections.map((s, i) => (
            <section key={s.h} id={`s${i + 1}`}>
              <h2 className="pw-h4">{i + 1}. {s.h}</h2>
              {(s.p || []).map((t, j) => <p key={j}>{t}</p>)}
              {s.list && <ul>{s.list.map((t, j) => <li key={j}>{t}</li>)}</ul>}
            </section>
          ))}
          <p className="pw-support legal__foot">Questions about this page? Write to <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a> or use our <Link to="/contact">contact form</Link>.</p>
        </article>
      </div>
    </section>
    </>
  );
}

export const Mail = () => <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>;
