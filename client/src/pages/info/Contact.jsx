import { Link } from 'react-router-dom';
import Seo from '../../components/Seo';
import { Icon } from '../../components/ui';
import ContactForm from '../../components/ContactForm';
import { BUSINESS } from '../../data/business';
import { PageBanner } from '../../components/SiteBanner';

export default function Contact() {
  return (
    <>
      <PageBanner eyebrow="Contact us" title="We’d love to hear from you" icon="message"
        nodes={[['mail', 'Email us'], ['sms', 'Call us'], ['clock', '1-day reply']]}
        lead="Hiring freshers, partnering with us or need help with your account? Send us a message and we’ll reply within one working day." />
    <section className="pw-section">
      <Seo title="Contact us" desc={`Contact ${BUSINESS.brand} for hiring, partnerships, candidate help, payments or refunds. Email ${BUSINESS.email}. We reply within one working day.`} />
      <div className="pw-container pw-section-inner">
        <div className="contact-grid">
          <div className="pw-card contact-info">
            <h2 className="pw-h4">Reach us directly</h2>
            <p><Icon name="mail" size={18} /> <a href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a></p>
            {BUSINESS.phone && <p><Icon name="sms" size={18} /> <a href={`tel:${BUSINESS.phone.replace(/\s/g, '')}`}>{BUSINESS.phone}</a></p>}
            {BUSINESS.whatsapp && <p><Icon name="message" size={18} /> <a href={`https://wa.me/${BUSINESS.whatsapp}`} target="_blank" rel="noopener noreferrer">Chat on WhatsApp</a></p>}
            {BUSINESS.address && <p><Icon name="building" size={18} /> {BUSINESS.legalName}, {BUSINESS.address}</p>}
            <p className="pw-support"><Icon name="clock" size={18} /> Monday to Saturday, 10 AM to 6 PM IST</p>
            <hr />
            <p className="pw-support">Hiring? See <Link to="/employers">how {BUSINESS.brand} works for companies</Link>.<br />Payments: read our <Link to="/refund-policy">refund policy</Link>.</p>
          </div>
          <ContactForm />
        </div>
      </div>
    </section>
    </>
  );
}
