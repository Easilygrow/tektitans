import { Icon } from './ui';

// "Why choose TekTitans" points, for companies and for candidates.
export const WHY_COMPANY = [
  ['badge', 'Scores, not keyword resumes', 'Every score comes from a timed, proctored test on our platform, so you know what a candidate can actually do before you call them.'],
  ['clock', 'Shortlist in hours, not weeks', 'Set minimum scores per skill and the applicants who meet them rise to the top. No more reading 500 resumes to find 10 good ones.'],
  ['users', 'For every experience level', 'Hire freshers or experienced professionals. Filter by experience and skill score to find the right level for each role.'],
  ['code', 'Your own test questions', 'Add your company’s questions and topics to a job test, on top of our ready-made question bank.'],
  ['rupee', 'Free to start, fair pricing', 'Post your first job free. Plans are priced for Indian startups, with no per-candidate or per-unlock charges.'],
  ['shield', 'Verified, spam-free jobs', 'Every job post is screened automatically, and posts that ask candidates for fees are held back for review, so serious candidates trust the platform.']
];

export const WHY_CANDIDATE = [
  ['star', 'Free practice tests', 'Practise Java, JavaScript, Python, SQL, testing and more with timed tests.'],
  ['badge', 'A score companies trust', 'Your best score becomes a verified score on your profile, so your skills speak before your resume does.'],
  ['zap', 'Apply in one tap', 'See which jobs you already qualify for and apply without filling the same form again.'],
  ['shield', 'Real jobs only', 'Job posts are screened for scams, and companies on TekTitans can never ask you for a fee.']
];

export const COMPARE = [
  ['How candidates are judged', 'Resume keywords and college name', 'Verified test scores'],
  ['Applications per job', 'Hundreds, mostly unfit', 'Only those who meet your minimum scores'],
  ['Screening tests', 'Separate tool, extra cost', 'Built in, with your own questions'],
  ['Pricing', 'Per job post or per resume unlock', 'One simple plan, free to start'],
  ['Experience levels', 'Mixed results you sort by hand', 'Freshers to experienced, filtered by score']
];

export function WhyGrid({ items, cols = 3 }) {
  return (
    <div className={`pw-grid pw-grid--${cols === 2 ? 2 : 3}`}>
      {items.map(([icon, t, d]) => (
        <article key={t} className="pw-card why-card">
          <span className="pw-card__icon"><Icon name={icon} size={22} /></span>
          <h3 className="pw-h4">{t}</h3>
          <p className="pw-support">{d}</p>
        </article>
      ))}
    </div>
  );
}

export function CompareTable() {
  return (
    <div className="compare" role="region" aria-label="Typical job portal compared with TekTitans" tabIndex={0}>
      <table>
        <thead><tr><th scope="col"><span className="sr-only">What</span></th><th scope="col">Typical job portal</th><th scope="col" className="compare__us">TekTitans</th></tr></thead>
        <tbody>{COMPARE.map(([k, them, us]) => (
          <tr key={k}><th scope="row">{k}</th><td data-label="Typical job portal">{them}</td><td className="compare__us" data-label="TekTitans"><Icon name="check" size={16} /> {us}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}
