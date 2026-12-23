import { Icon } from './ui';

// Logos of the companies associated with TekTitans (home and For Companies pages), then what candidates and companies say (home).
// The super admin picks both: companies with "Show logo on website" (Employer verification) and visible testimonials (Testimonials).
// companies: [{ id, name, industry, city, logo }] (logo is a URL, or empty for the initials badge).
// testimonials: [{ _id, quote, name, role, org, field, rating }]. Each part hides itself when it has nothing to show.

const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

function Logo({ c }) {
  return (
    <li className="trust-logo" title={c.name}>
      {c.logo
        ? <img className="trust-logo__img" src={c.logo} alt="" loading="lazy" />
        : <span className="trust-logo__mono" aria-hidden="true">{initials(c.name)}</span>}
      <span className="trust-logo__text">
        <strong>{c.name}</strong>
        {(c.industry || c.city) && <span>{c.industry || c.city}</span>}
      </span>
    </li>
  );
}

export function HomeCompanies({ companies = [] }) {
  if (!companies.length) return null;
  // Few companies: one still row. Many: a slow loop that pauses on hover (doubled for a seamless loop).
  const loop = companies.length > 5;
  const row = loop ? [...companies, ...companies] : companies;
  return (
    <section className="home-sec trust" id="partners">
      <div className="pw-container trust__companies">
            <div className="why2__head">
              <p className="home-eyebrow">Our hiring partners</p>
              <h2>Companies Associated with Us</h2>
              <p>Companies across IT, banking, finance, sales and more shortlist candidates here on proven skills.</p>
            </div>
            <div className={`trust__marquee${loop ? ' trust__marquee--loop' : ''}`}>
              <ul className="trust__track" style={loop ? { '--n': companies.length } : undefined}>
                {row.map((c, i) => <Logo key={`${c.id}-${i}`} c={c} />)}
              </ul>
            </div>
      </div>
    </section>
  );
}

export function HomeTestimonials({ testimonials = [] }) {
  if (!testimonials.length) return null;
  return (
    <section className="home-sec trust trust--voices" id="testimonials">
      <div className="pw-container trust__voices">
            <div className="why2__head">
              <p className="home-eyebrow">Testimonials</p>
              <h2>What our users say</h2>
              <p>Job seekers and hiring teams from every field share how TekTitans worked for them.</p>
            </div>
            <ul className="trust__cards">
              {testimonials.slice(0, 3).map((t, i) => (
                <li key={t._id || t.name} className={`trust-card${i === 1 ? ' trust-card--feature' : ''}`}>
                  <span className="trust-card__quote" aria-hidden="true">&ldquo;</span>
                  <span className="trust-card__stars" aria-label={`${t.rating || 5} out of 5`}>
                    {Array.from({ length: 5 }, (_, k) => <span key={k} className={k < (t.rating || 5) ? 'on' : ''}><Icon name="star" size={16} /></span>)}
                  </span>
                  <p>{t.quote}</p>
                  <div className="trust-card__who">
                    <span className="trust-card__avatar" aria-hidden="true">{initials(t.name)}</span>
                    <span>
                      <strong>{t.name}</strong>
                      <span>{t.role}{t.org ? `, ${t.org}` : ''}</span>
                    </span>
                    {t.field && <span className="trust-card__field">{t.field}</span>}
                  </div>
                </li>
              ))}
            </ul>
      </div>
    </section>
  );
}
