import Seo from '../../components/Seo';
import { Link } from 'react-router-dom';
import { BUSINESS } from '../../data/business';

// Shared layout for Privacy, Terms and Refund. sections: [{ h, p: [string | JSX], list: [string | JSX] }]
export default function LegalPage({ title, seoTitle, desc, intro, sections }) {
  return (
    <section className="pw-section">
      <Seo title={seoTitle || title} desc={desc} />
      <div className="pw-container">
        <article className="legal">
          <p className="pw-eyebrow">Legal</p>
          <h1 className="pw-h2">{title}</h1>
          <p className="pw-support">Last updated: {BUSINESS.policiesUpdated}</p>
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
  );
}

export const Mail = () => <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a>;
