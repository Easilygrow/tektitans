import { Link } from 'react-router-dom';
import Seo from '../../components/Seo';

// Unknown addresses: tells search engines not to index the page (nginx still answers 200 for app routes).
export default function NotFound() {
  return (
    <section className="pw-section pw-section--lg">
      <Seo title="Page not found" noindex />
      <div className="pw-container pw-heading-group pw-heading-group--center">
        <p className="pw-eyebrow">404</p>
        <h1 className="pw-h2">We couldn’t find that page</h1>
        <p className="pw-lead">The link may be old or mistyped. Try one of these instead.</p>
        <div className="pw-actions" style={{ justifyContent: 'center' }}>
          <Link className="pw-btn pw-btn--primary" to="/">Home</Link>
          <Link className="pw-btn pw-btn--secondary" to="/jobs">Browse jobs</Link>
          <Link className="pw-btn pw-btn--secondary" to="/practice">Skill tests</Link>
          <Link className="pw-btn pw-btn--secondary" to="/contact">Contact us</Link>
        </div>
      </div>
    </section>
  );
}
