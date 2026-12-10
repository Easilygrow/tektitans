import { Link } from 'react-router-dom';
import LegalPage, { Mail } from './LegalPage';
import { BUSINESS } from '../../data/business';

const B = BUSINESS.brand;

export default function Refund() {
  return (
    <LegalPage
      title="Refund & Cancellation Policy"
      seoTitle="Refund and cancellation policy"
      desc={`When ${B} plans can be cancelled, when you get a refund and how long it takes.`}
      intro={`${B} sells time-based plans (for example 6 months or 1 year) that unlock features for candidates and employers. Every new account can start with a free trial, so you can try the platform before paying.`}
      sections={[
        { h: 'Free trial', p: ['The free trial costs nothing and needs no payment details. It ends on its own; nothing is charged when it ends.'] },
        { h: 'Cancelling a plan', p: [<>Plans do not renew automatically, so there is nothing to cancel at the end of a plan. To stop a plan early, write to <Mail /> from your registered email. Your plan stays active until the end of the paid period unless you ask for a refund below.</>] },
        { h: 'When you can get a refund', list: [
          'Within 7 days of payment, if you have not used the paid plan (employers: no job posted or candidate contacted under the plan; candidates: no job test taken under the plan). You get a full refund.',
          'If you were charged twice or charged the wrong amount. You get the extra amount back in full, whenever you tell us.',
          'If a paid feature did not work because of a fault on our side and we could not fix it within 7 days. You get a refund for the unused part of the plan.'
        ] },
        { h: 'When refunds are not given', list: [
          'After 7 days from payment, or once the plan has been used, except in the cases above.',
          'If the account was closed for breaking our Terms & Conditions (for example cheating in tests or fake job posts).',
          'For not getting a job or not finding a candidate: we do not guarantee hiring results.'
        ] },
        { h: 'How to ask for a refund', p: [<>Email <Mail /> with your registered email, the payment ID (from your payment receipt) and the reason. You can also use the <Link to="/contact">contact form</Link>. We reply within 2 working days.</>] },
        { h: 'How long a refund takes', p: ['Approved refunds are sent back to the original payment method (card, UPI, net banking or wallet) through our payment partner within 5 to 7 working days. Your bank may take a few more days to show it.'] }
      ]}
    />
  );
}
