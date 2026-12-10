import LegalPage, { Mail } from './LegalPage';
import { BUSINESS } from '../../data/business';

const B = BUSINESS.brand;
const WHO = BUSINESS.legalName === B ? `${B} ("we")` : `${BUSINESS.legalName} ("${B}", "we")`;

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy Policy"
      desc={`How ${B} collects, uses, shares and protects the personal data of candidates and employers.`}
      intro={`This policy explains what personal data ${WHO} collects when you use tektitans.in, why we collect it, who we share it with and the choices you have. It is written to follow India's Digital Personal Data Protection Act, 2023 and the Information Technology Act, 2000.`}
      sections={[
        { h: 'Data we collect', list: [
          'Account details: name, email address, phone number, password (stored only as a secure hash) and your role (candidate or employer).',
          'Candidate profile: education, college, skills, experience, preferred cities, resume file and anything else you add to your profile.',
          'Test data: your answers, scores, time taken and proctoring signals such as tab switches during a test.',
          'Employer data: company name, website, company details, job posts, team members and actions taken on applicants.',
          'Usage data: pages visited, device and browser type, IP address and approximate location, collected through server logs and analytics cookies.',
          'Messages you send us through the contact form or by email.'
        ] },
        { h: 'How we use your data', list: [
          'To create and run your account, and to let you log in (including one-time codes sent by email).',
          'To run skill tests, calculate verified scores and show them on your profile.',
          'To match candidates with jobs and show employers the applicants and candidates relevant to their jobs.',
          'To send service emails such as login codes, application updates and plan information.',
          'To keep the platform safe: detecting cheating in tests, fake job posts and misuse.',
          'To understand how the site is used and improve it.',
          'To meet legal, tax and accounting duties.'
        ] },
        { h: 'Who can see your data', p: [
          'Candidates: when you apply to a job, the employer who posted it can see your profile, resume and relevant test scores. Employers using candidate search can see your profile summary and verified scores. Your password and test answers are never shown to employers.',
          'Employers: candidates can see your company name, public company details and your job posts.',
          'We do not sell your personal data.'
        ] },
        { h: 'Service providers', p: ['We use trusted providers to run the platform. They process data only on our instructions:'], list: [
          'Amazon Web Services (servers, Mumbai region) and MongoDB Atlas (database).',
          'Zoho Mail (sending emails).',
          'Anthropic (writing and checking test questions; only question and answer text is sent, never your name or contact details).',
          'Google Analytics (site usage statistics).',
          'Our third-party payment partner (payments, once online payment is live). We never see or store your full card or bank details.'
        ] },
        { h: 'Cookies and analytics', p: ['We use your browser\'s local storage to keep you logged in and remember your theme. Google Analytics uses cookies to count visits and see which pages are useful. You can block cookies in your browser settings; the site will still work, but you may need to log in again more often.'] },
        { h: 'How long we keep data', p: ['We keep your account data while your account is active. If you ask us to delete your account, we delete or anonymise your personal data within 30 days, except records we must keep by law (for example invoices, kept for 8 years) or to resolve disputes.'] },
        { h: 'Security', p: ['Data is sent over HTTPS, passwords are hashed, access to production systems is restricted and the database is backed up daily. No system is perfectly secure, so please use a strong password and keep it private.'] },
        { h: 'Your rights', p: [<>You can view and update most of your data from your profile. You can also ask us to access, correct or delete your personal data, or withdraw consent, by writing to <Mail />. We reply within 30 days.</>] },
        { h: 'Children', p: ['The platform is meant for people aged 18 and above. If you are under 18, use it only with the consent of a parent or guardian.'] },
        { h: 'Grievance officer', p: [<>{BUSINESS.grievanceOfficer ? `${BUSINESS.grievanceOfficer}, ` : ''}Grievance Officer, {BUSINESS.legalName}{BUSINESS.address ? `, ${BUSINESS.address}` : ''}. Email: <Mail />{BUSINESS.phone ? `, phone: ${BUSINESS.phone}` : ''}. We acknowledge complaints within 48 hours and resolve them within 30 days.</>] },
        { h: 'Changes to this policy', p: ['If we make important changes, we will update the date at the top and, where needed, tell you by email or on the site.'] }
      ]}
    />
  );
}
