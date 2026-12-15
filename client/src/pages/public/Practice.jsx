import Seo from '../../components/Seo';
import { useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { useAuth } from '../../api/auth';
import { Icon, Spinner } from '../../components/ui';
import { PageBanner, CtaBanner } from '../../components/SiteBanner';
import { WhyGrid } from '../../components/WhyUs';
import FaqList from '../../components/FaqList';
import { faqLd } from '../../content';
import { FIELD_PATHS, testLink, testFor } from '../../data/practicePaths';

const FIRST = 12; // skill tiles shown before "Show all"

const FEATURES = [
  ['badge', 'Skill tests', 'Timed tests for IT, banking, accounts, sales, HR and more. Your best score becomes your verified score.'],
  ['layers', 'Topic-wise practice', 'Practise one topic at a time at Beginner, Intermediate or Advanced level before the full test.'],
  ['code', 'Coding practice for tech roles', 'Solve DSA problems in JavaScript or Python and SQL queries, then check them against hidden tests.'],
  ['mic', 'AI mock interview', 'Answer interview questions by typing or speaking. AI scores each answer and shows what to improve.'],
  ['chart', 'Track your results', 'See every attempt, your best score per skill and the topics you need to work on.'],
  ['shield', 'Fair and proctored', 'Every test is timed and tab switches are recorded, so employers can trust your score.']
];

const STEPS = [
  ['user', 'Create a free account', 'Sign up in a minute and add your skills and domain to your profile.'],
  ['clock', 'Take a timed test', 'Pick a skill and answer the questions in 20 minutes. Practise topic by topic first if you like.'],
  ['rocket', 'Get shortlisted', 'Your best score shows on your profile and applications, so companies shortlist you on proven skills.']
];

const FAQS = [
  ['Which fields do you have tests for?', 'All fields, not only IT: software, banking, finance and accounts, sales and marketing, HR, customer support, data, aptitude and more. New subjects are added as candidates add their skills.'],
  ['Are the practice tests free?', 'Yes. Create a free account and start practising and taking skill tests right away. Paid plans add extras like the AI Resume Builder and ATS Checker.'],
  ['How long is a skill test?', 'Each skill test has up to 20 questions and a 20 minute timer. Topic-wise practice tests are shorter and focus on one topic and level.'],
  ['What is a verified skill score?', 'It is your best score in a full skill test on TekTitans. It appears on your profile and job applications so employers can see what you can actually do.'],
  ['Can I retake a test?', 'Yes. Practise and retake tests to improve. Only your best full test score is used as your verified score.'],
  ['My skill is not in the list. What now?', 'Add the skill to your profile after you sign up. New subjects are added to the test list based on the skills candidates add.']
];
const FAQ_LD = faqLd(FAQS);

const Section = ({ eyebrow, title, lead, id, children }) => (
  <section className="pw-section" id={id} style={id ? { scrollMarginTop: 80 } : undefined}>
    <div className="pw-container pw-section-inner">
      <div className="pw-heading-group pw-heading-group--center">
        {eyebrow && <p className="pw-eyebrow">{eyebrow}</p>}
        <h2 className="pw-h2">{title}</h2>
        {lead && <p className="pw-lead">{lead}</p>}
      </div>
      {children}
    </div>
  </section>
);

// Tests need an account: send visitors to login, then on to the chosen test.
const TestLink = ({ skill, className, children }) => (
  <Link className={className} to="/login" state={{ from: testLink(skill) }}>{children}</Link>
);

export default function Practice() {
  const { user } = useAuth();
  const { data, loading } = useApi('/meta/skills');
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const skills = useMemo(() => data?.testSkills || [], [data]);
  const found = useMemo(() => {
    const k = q.trim().toLowerCase();
    return k ? skills.filter((s) => s.toLowerCase().includes(k)) : skills;
  }, [skills, q]);
  if (user?.role === 'candidate') return <Navigate to="/candidate/tests" replace />;
  const shown = all || q ? found : found.slice(0, FIRST);

  return (
    <>
      <Seo title="Free skill tests for job seekers" desc="Take free, timed skill tests for every field: IT, banking, finance, accounts, sales, HR, customer support and more. Earn a verified score that employers trust." jsonLd={FAQ_LD} />

      <PageBanner eyebrow="Practice & mock tests" title="Practise skills. Earn a verified score. Get hired." icon="badge"
        nodes={[['book', 'Practise'], ['clock', 'Timed test'], ['badge', 'Verified score']]}
        lead="IT, banking, finance, sales, HR or support: whatever your field, take timed skill tests, practise topic by topic and build a verified score that companies trust.">
        <div className="pw-actions">
          <Link className="pw-btn pw-btn--primary pw-btn--lg" to="/register">Start practising free</Link>
          <a className="pw-btn pw-btn--secondary pw-btn--lg" href="#tests">Browse all tests</a>
        </div>
        <ul className="emp-trust">
          <li><Icon name="check" size={16} /> Free to start</li>
          <li><Icon name="check" size={16} /> All fields, not only IT</li>
          <li><Icon name="check" size={16} /> Beginner to Advanced</li>
        </ul>
      </PageBanner>

      <section className="pw-container">
        <ul className="prac-stats">
          <li><span className="prac-stats__ic"><Icon name="layers" size={20} /></span><strong>{skills.length ? `${skills.length}+` : '—'}</strong><span>Skills to practise</span></li>
          <li><span className="prac-stats__ic"><Icon name="clock" size={20} /></span><strong>20 min</strong><span>Per skill test</span></li>
          <li><span className="prac-stats__ic"><Icon name="chart" size={20} /></span><strong>3 levels</strong><span>Beginner to Advanced</span></li>
          <li><span className="prac-stats__ic"><Icon name="badge" size={20} /></span><strong>Best score</strong><span>Becomes your verified score</span></li>
        </ul>
      </section>

      <Section eyebrow="Choose a path" title="Practise for your field" lead="Tests for every kind of job, from IT and banking to accounts, sales and HR. Pick a field, or search any skill below.">
        <div className="home-paths">
          {FIELD_PATHS.map((p) => (
            <article key={p.title} className={`home-path home-path--${p.key}`}>
              <span className="home-path__icon"><Icon name={p.icon} size={24} /></span>
              <h3>{p.title}</h3>
              <p>{p.text}</p>
              <div className="home-path__chips">{p.chips.map((c) => <span key={c}>{c}</span>)}</div>
              <TestLink skill={testFor(p, skills)} className="home-path__btn">Start Practice<Icon name="arrowRight" size={16} /></TestLink>
            </article>
          ))}
        </div>
      </Section>

      <Section eyebrow="All skill tests" title="Find your skill test" id="tests">
        <div className="prac-search">
          <Icon name="search" size={20} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search skills, e.g. Accounting, Excel" aria-label="Search skill tests" />
        </div>
        {loading ? <Spinner /> : (
          <>
            {shown.length > 0 && (
              <ul className="prac-skills">
                {shown.map((s) => (
                  <li key={s}>
                    <TestLink skill={s} className="prac-skill">
                      <span className="prac-skill__mark" aria-hidden="true">{s.slice(0, 2)}</span>
                      <span className="prac-skill__text"><strong>{s}</strong><span>20 min test</span></span>
                      <span className="prac-skill__go" aria-hidden="true"><Icon name="arrowRight" size={16} /></span>
                    </TestLink>
                  </li>
                ))}
              </ul>
            )}
            {!shown.length && (
              <p className="prac-empty"><Icon name="info" size={18} /> No test for “{q}” yet. Sign up and add it to your profile skills: new tests are added based on the skills candidates add.</p>
            )}
            {!q && !all && found.length > FIRST && (
              <div className="prac-more"><button type="button" className="pw-btn pw-btn--secondary" onClick={() => setAll(true)}>Show all {found.length} tests<Icon name="arrowRight" size={16} /></button></div>
            )}
          </>
        )}
      </Section>

      <Section eyebrow="What you get" title="Everything you need to get job-ready">
        <WhyGrid items={FEATURES} />
      </Section>

      <Section eyebrow="How it works" title="From practice to shortlist in three steps">
        <ol className="emp-steps">
          {STEPS.map(([icon, t, d], i) => (
            <li key={t} className="pw-card">
              <span className="emp-steps__num">{i + 1}</span>
              <span className="pw-card__icon"><Icon name={icon} size={22} /></span>
              <h3 className="pw-h4">{t}</h3>
              <p className="pw-support">{d}</p>
            </li>
          ))}
        </ol>
      </Section>

      <Section eyebrow="FAQ" title="Questions about practice tests">
        <FaqList items={FAQS} />
      </Section>

      <CtaBanner title="Ready to prove your skills?" text="Create a free account and take your first skill test in minutes."
        primary={{ to: '/register', label: 'Start practising free' }} secondary={{ to: '/jobs', label: 'Browse jobs' }} />
    </>
  );
}
