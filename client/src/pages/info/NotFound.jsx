import { Link } from 'react-router-dom';
import Seo from '../../components/Seo';
import { PageBanner } from '../../components/SiteBanner';

// Unknown addresses: tells search engines not to index the page (nginx still answers 200 for app routes).
export default function NotFound() {
  return (
    <>
      <Seo title="Page not found" noindex />
      <PageBanner eyebrow="404" title="We couldn’t find that page" lead="The link may be old or mistyped. Try one of these instead." center>
        <div className="pw-actions" style={{ justifyContent: 'center' }}>
          <Link className="pw-btn pw-btn--primary" to="/">Home</Link>
          <Link className="pw-btn pw-btn--secondary" to="/jobs">Browse jobs</Link>
          <Link className="pw-btn pw-btn--secondary" to="/practice">Skill tests</Link>
          <Link className="pw-btn pw-btn--secondary" to="/contact">Contact us</Link>
        </div>
      </PageBanner>
    </>
  );
}
