import { Link } from 'react-router-dom';
import LegalPage, { Mail } from './LegalPage';
import { BUSINESS } from '../../data/business';

const B = BUSINESS.brand;
const WHO = BUSINESS.legalName === B ? `${B} ("we")` : `${BUSINESS.legalName} ("${B}", "we")`;

export default function Terms() {
  return (
    <LegalPage
      title="Terms & Conditions"
      desc={`The rules for using ${B} as a candidate or an employer: accounts, skill tests, job posts, plans and payments.`}
      intro={`These terms are an agreement between you and ${WHO} for using tektitans.in. By creating an account or using the site you accept them. If you do not agree, please do not use the site.`}
      sections={[
        { h: 'Who can use TekTitans', p: ['You must be at least 18 years old (or have a parent\'s or guardian\'s consent) and give true information when you sign up. Employers must be authorised to hire on behalf of the company they register.'] },
        { h: 'Your account', p: ['Keep your password and login codes private. You are responsible for activity on your account. Tell us at once at the email below if you think someone else has used it.'] },
        { h: 'Skill tests and verified scores', list: [
          'Tests are timed and proctored. Tab switches and similar signals are recorded and may be shown to employers.',
          'Getting help from another person, using someone else\'s account, sharing questions or using tools to cheat is not allowed. We may cancel scores or close accounts where we find cheating.',
          'A verified score shows how you did on our test. It is not a guarantee of a job or of your overall ability.'
        ] },
        { h: 'Rules for employers', list: [
          'Post only real, open jobs at your own company (or a client you are authorised to hire for).',
          'Never ask candidates for any fee, deposit or payment for a job, training or interview. Such posts are removed and the account is closed.',
          'Use candidate data only for hiring for the job they applied to, and keep it private.',
          'We review job posts and may edit, reject or remove any post that breaks these rules.'
        ] },
        { h: 'Rules for everyone', p: ['Do not misuse the site: no fake accounts, spam, scraping, attempts to break security, or content that is unlawful, abusive or misleading.'] },
        { h: 'Plans and payments', p: [
          <>Some features need a plan. Plan prices are shown on the <Link to="/employers#pricing">pricing section</Link> and before you pay. Prices are in Indian Rupees; any applicable taxes are shown before you pay. Payments are processed securely by our third-party payment partner; we never see or store your card or bank details.</>,
          <>A plan runs for the period shown and does not renew automatically. Refunds follow our <Link to="/refund-policy">Refund & Cancellation Policy</Link>.</>
        ] },
        { h: 'No guarantee of hiring', p: [`${B} connects candidates and employers. We do not guarantee that a candidate will get a job, or that an employer will hire a candidate. Hiring decisions, offers and employment terms are between the employer and the candidate.`] },
        { h: 'Content and intellectual property', p: ['The site, its design and the test questions belong to us. You keep ownership of what you upload (such as your resume or job posts) and give us permission to store and show it as needed to run the service.'] },
        { h: 'Suspension and closing accounts', p: ['You can stop using the site and ask us to delete your account at any time. We may suspend or close an account that breaks these terms, with notice where reasonable.'] },
        { h: 'Limitation of liability', p: ['The site is provided "as is". To the extent the law allows, we are not liable for indirect losses, and our total liability for any claim is limited to the amount you paid us in the 12 months before the claim.'] },
        { h: 'Governing law', p: [`These terms are governed by the laws of India. Courts in ${BUSINESS.jurisdiction} have jurisdiction over any dispute.`] },
        { h: 'Changes and contact', p: [<>We may update these terms and will change the date at the top when we do. Questions: <Mail />.</>] }
      ]}
    />
  );
}
