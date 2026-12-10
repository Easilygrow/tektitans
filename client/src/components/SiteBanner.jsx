import { Link } from 'react-router-dom';
import { Icon } from './ui';

// Banners for the public site pages, in the same look as the home page (styles: "site pages" in app.css).

export function Trophy() {
  return (
    <svg className="home-trophy" viewBox="0 0 100 100" aria-hidden="true">
      <path className="cup" d="M30 16h40v22c0 14-9 24-20 24S30 52 30 38z" />
      <path className="handle" d="M30 22H18c0 14 6 20 14 22M70 22h12c0 14-6 20-14 22" />
      <path className="cup" d="M44 60h12v12H44zM34 74h32v8H34z" />
      <path className="star" d="m50 24 3.5 7 7.5 1-5.5 5.2 1.3 7.6L50 41.3l-6.8 3.5 1.3-7.6L39 32l7.5-1z" />
      <path className="spark" d="M10 50l4 2M88 50l-4 2M16 70l4-2M84 70l-4-2" />
    </svg>
  );
}

// Top banner: eyebrow, gradient heading, lead text, optional buttons/extra (children)
// and a picture on the right made of floating step cards around a glowing icon.
export function PageBanner({ eyebrow, title, lead, icon = 'badge', nodes = [], center = false, compact = false, children }) {
  return (
    <section className={`site-hero${compact ? ' site-hero--compact' : ''}`}>
      <div className="pw-container">
        <div className={`site-banner${center || !nodes.length ? ' site-banner--solo' : ''}${center ? ' site-banner--center' : ''}`}>
          <div className="site-banner__text">
            {eyebrow && <p className="home-eyebrow">{eyebrow}</p>}
            <h1>{title}</h1>
            {lead && <p className="site-banner__lead">{lead}</p>}
            {children}
          </div>
          {nodes.length > 0 && !center && (
            <div className="site-banner__art" aria-hidden="true">
              <span className="site-banner__orb"><Icon name={icon} size={46} /></span>
              {nodes.slice(0, 3).map(([ic, label], i) => (
                <span key={label} className={`home-node site-banner__node site-banner__node--${i + 1}`}><Icon name={ic} />{label}</span>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// Bottom call-to-action band, same as the one on the home page.
export function CtaBanner({ title, text, primary, secondary }) {
  const btn = (b, cls) => (b.href
    ? <a className={`pw-btn pw-btn--lg ${cls}`} href={b.href}>{b.label}<Icon name="arrowRight" size={18} /></a>
    : <Link className={`pw-btn pw-btn--lg ${cls}`} to={b.to}>{b.label}<Icon name="arrowRight" size={18} /></Link>);
  return (
    <section className="home-sec home-sec--cta">
      <div className="pw-container">
        <div className="home-cta">
          <Trophy />
          <div className="home-cta__text">
            <h2>{title}</h2>
            {text && <p>{text}</p>}
          </div>
          <div className="home-cta__actions">
            {primary && btn(primary, 'home-cta__primary')}
            {secondary && btn(secondary, 'home-cta__ghost')}
          </div>
        </div>
      </div>
    </section>
  );
}
