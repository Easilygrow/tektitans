import Seo, { SITE_NAME, SITE_URL } from '../../components/Seo';
import { Link } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { useAuth } from '../../api/auth';
import JobCard from '../../components/JobCard';
import { ErrorBox, Icon, Spinner } from '../../components/ui';
import { BUSINESS, SOCIAL } from '../../data/business';
import { WHY_CANDIDATE, WHY_COMPANY } from '../../components/WhyUs';

const STEPS = [
  ['book', 'Learn', 'Pick a skill for the role you want'],
  ['code', 'Practice', 'Solve tests and assessments'],
  ['chart', 'Get Scored', 'See your score and track your progress'],
  ['rocket', 'Apply', 'Find jobs that match your skills and apply in one tap']
];

// `tests` lists platform tests in order of preference; the first one that exists is used.
const PATHS = [
  { key: 'blue', icon: 'code', title: 'Frontend', text: 'Build modern web interfaces', chips: ['React', 'JavaScript', 'HTML'], tests: ['JavaScript', 'React', 'HTML'] },
  { key: 'green', icon: 'layers', title: 'Java Backend', text: 'Develop robust backend applications', chips: ['Java', 'Spring Boot', 'APIs'], tests: ['Java', 'SQL'] },
  { key: 'purple', icon: 'chart', title: 'Data Analyst', text: 'Analyse data and find insights', chips: ['Python', 'SQL', 'Data Viz'], tests: ['SQL', 'Python', 'Aptitude'] },
  { key: 'orange', icon: 'shield', title: 'QA', text: 'Test software for high quality', chips: ['Selenium', 'Test Cases', 'Bug Tracking'], tests: ['Selenium', 'Aptitude', 'SQL'] }
];

const testLink = (s) => `/candidate/tests?skill=${encodeURIComponent(s)}`;

/* ---------- hero picture: a made-up sample card, decorative only ---------- */
function Gauge({ value }) {
  const a = Math.PI * (1 - value / 100);
  return (
    <svg className="home-gauge" viewBox="0 0 100 62">
      <path d="M12 54a38 38 0 0 1 11-27" stroke="#ff5a4f" /><path d="M23 27a38 38 0 0 1 27-11" stroke="#ffc53d" /><path d="M50 16a38 38 0 0 1 38 38" stroke="#4be38a" />
      <path d={`M50 54L${50 + 26 * Math.cos(a)} ${54 - 26 * Math.sin(a)}`} stroke="#fff" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

function HeroArt() {
  return (
    <div className="home-art" aria-hidden="true">
      <svg className="home-art__lines" viewBox="0 0 540 400">
        <path d="M44 104c10 70 50 104 96 120" />
        <path d="M44 240c4-60 34-96 84-118" /><path d="M114 118l15 3-6 14" />
        <path d="M468 58c20 18 30 42 32 74" />
        <path d="M400 350c50-14 84-50 100-104" /><path d="M488 256l13-11 5 16" />
      </svg>
      <div className="home-card">
        <div className="home-card__top">Skill Card<Icon name="bookmark" /></div>
        <div className="home-card__who"><span className="home-card__avatar">HS</span><span className="home-card__bars"><i /><i /></span></div>
        <strong>Harshita Sinha</strong>
        <span className="home-card__chip">Java Developer</span>
        <span className="home-card__chip">Python • SQL</span>
        <span className="home-card__chip">React • SQL</span>
        <div className="home-card__score"><span>Test score</span><span><Gauge value={72} />72%</span></div>
      </div>
      <span className="home-dial"><Gauge value={72} /></span>
      <span className="home-node home-node--login"><Icon name="user" />Login</span>
      <span className="home-node home-node--practice"><Icon name="code" />Practice</span>
      <span className="home-node home-node--apply"><Icon name="rocket" />Apply</span>
      <span className="home-node home-node--selected"><Icon name="badge" />Get Selected</span>
    </div>
  );
}

function Trophy() {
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

const HOME_DESC = 'Practise free skill tests, earn a verified score and get hired for fresher IT jobs in India. Employers post jobs and shortlist pre-assessed tech freshers.';

// Answers shown on the page and sent to Google as FAQPage data. Keep in step with the product,
// and with HOME_DESC/FAQS in server/src/routes/prerender.js.
const FAQS = [
  ['What is TekTitans?', 'TekTitans is a career platform for tech freshers in India. You learn, practise topic-wise questions, take timed skill tests and apply to fresher jobs with a verified score that employers can see.'],
  ['Are the skill tests free?', 'Yes. Sign up free and start practising and taking skill tests in Java, JavaScript, Python, SQL and more with the free trial. Longer plans unlock job tests for 6 months or a year.'],
  ['What is a verified skill score?', 'It is the score you earn in a timed TekTitans skill test. It appears on your profile and applications, so recruiters can shortlist you on what you can actually do, not just your resume.'],
  ['What kind of jobs are listed?', 'Fresher and early-career tech roles such as frontend and backend developer, data analyst, QA and testing, from companies hiring across India and remotely.'],
  ['Can I apply with no work experience?', 'Yes. TekTitans is built for freshers. Many jobs need no experience, and a strong verified score helps you stand out.'],
  ['How do employers hire on TekTitans?', 'Employers post a job, choose the skills it needs and shortlist candidates who have already passed the relevant tests. Posting a job is free.']
];

// Tells Google the site's name and logo (shown beside search results), the job search box and the FAQ.
const HOME_LD = [
  { '@context': 'https://schema.org', '@type': 'Organization', name: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/logo.png`, description: HOME_DESC, email: BUSINESS.email, sameAs: Object.values(SOCIAL),
    contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: BUSINESS.email, areaServed: 'IN', availableLanguage: ['en', 'hi'], ...(BUSINESS.phone && { telephone: BUSINESS.phone }) } },
  {
    '@context': 'https://schema.org', '@type': 'WebSite', name: SITE_NAME, url: SITE_URL,
    potentialAction: { '@type': 'SearchAction', target: `${SITE_URL}/jobs?q={search_term_string}`, 'query-input': 'required name=search_term_string' }
  },
  {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: FAQS.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))
  }
];

export default function Landing() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi('/meta/home');
  const isCandidate = user?.role === 'candidate';
  const isEmployer = user?.role === 'employer';
  const tests = data?.testSkills || [];
  const testFor = (p) => p.tests.find((t) => tests.some((x) => x.toLowerCase() === t.toLowerCase())) || p.tests[0];

  return (
    <div className="home">
      <Seo desc={HOME_DESC} jsonLd={HOME_LD} />
      {/* ---------- hero ---------- */}
      <section className="home-hero">
        <div className="pw-container home-hero__grid">
          <div className="home-hero__text">
            <h1><span>Skill Tests &amp; </span><span>IT Jobs for </span><span>Tech Freshers.</span></h1>
            <p>From practice to offer in 4 simple steps. Prove your skills, get noticed and land the job.</p>
            <div className="home-hero__actions">
              <Link className="pw-btn pw-btn--primary pw-btn--lg home-btn" to={isCandidate ? '/candidate/tests' : '/register'}>Start Learning<Icon name="arrowRight" size={18} /></Link>
              <a className="pw-btn pw-btn--lg home-btn home-btn--glass" href="#how"><span className="home-play"><Icon name="play" size={12} /></span>See How It Works</a>
            </div>
          </div>
          <HeroArt />
        </div>
      </section>

      {/* ---------- how it works ---------- */}
      <section className="home-sec" id="how">
        <div className="pw-container home-split">
          <div className="home-intro">
            <p className="home-eyebrow">How it works</p>
            <h2>Your Career Journey in Four Steps</h2>
          </div>
          <ol className="home-steps">
            {STEPS.map(([icon, t, d], i) => (
              <li key={t} className="home-step">
                <span className="home-step__num">{i + 1}</span>
                <Icon name={icon} size={32} strokeWidth={1.8} />
                <strong>{t}</strong>
                <span className="home-step__text">{d}</span>
                {i < STEPS.length - 1 && <span className="home-step__arrow" aria-hidden="true"><Icon name="arrowRight" size={20} /></span>}
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ---------- paths ---------- */}
      <section className="home-sec" id="paths">
        <div className="pw-container home-split">
          <div className="home-intro">
            <p className="home-eyebrow">Choose a path</p>
            <h2>Choose a path, prove the skills</h2>
            <p>Sharpen your skills with industry-relevant tracks.</p>
            <Link className="pw-btn pw-btn--primary home-btn" to="/practice">Explore All Paths<Icon name="arrowRight" size={18} /></Link>
          </div>
          <div className="home-paths">
            {PATHS.map((p) => (
              <article key={p.title} className={`home-path home-path--${p.key}`}>
                <span className="home-path__icon"><Icon name={p.icon} size={24} /></span>
                <h3>{p.title}</h3>
                <p>{p.text}</p>
                <div className="home-path__chips">{p.chips.map((c) => <span key={c}>{c}</span>)}</div>
                <Link className="home-path__btn" to={testLink(testFor(p))}>Start Practice<Icon name="arrowRight" size={16} /></Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- jobs ---------- */}
      <section className="home-sec" id="jobs">
        <div className="pw-container home-split">
          <div className="home-intro">
            <p className="home-eyebrow">Jobs • Fresher</p>
            <h2>Fresher roles open now</h2>
            <p>Kickstart your career with top companies.</p>
            <Link className="pw-btn home-btn home-btn--line" to="/jobs">View All Jobs<Icon name="arrowRight" size={18} /></Link>
          </div>
          <div>
            {loading && <Spinner />}
            <ErrorBox error={error} onRetry={reload} />
            {data && !data.latest.length && <p className="pw-support">New jobs appear here as soon as they are approved.</p>}
            <div className="home-jobs">{data?.latest.slice(0, 6).map((j) => <JobCard key={j._id} job={j} variant="mini" />)}</div>
          </div>
        </div>
      </section>

      {/* ---------- why choose us ---------- */}
      <section className="home-sec" id="why">
        <div className="pw-container home-split">
          <div className="home-intro">
            <p className="home-eyebrow">Why choose us</p>
            <h2>Why TekTitans</h2>
            <p>Skills first, for both sides of hiring.</p>
          </div>
          <div className="home-why">
            {[['user', 'For freshers', WHY_CANDIDATE, isCandidate ? '/candidate/tests' : '/register', 'Take a free test'],
              ['building', 'For companies', WHY_COMPANY.slice(0, 4), '/employers', 'See how hiring works']].map(([icon, title, items, to, cta]) => (
              <div key={title} className="home-why__col">
                <h3><Icon name={icon} size={22} />{title}</h3>
                <ul>{items.map(([, t, d]) => <li key={t}><Icon name="check" size={18} /><div><strong>{t}</strong><span>{d}</span></div></li>)}</ul>
                <Link className="pw-btn pw-btn--secondary home-btn" to={to}>{cta}<Icon name="arrowRight" size={18} /></Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- employers ---------- */}
      <section className="home-sec home-sec--cta">
        <div className="pw-container">
          <div className="home-cta">
            <Trophy />
            <div className="home-cta__text">
              <h2>Shortlist freshers who have already proved their skills.</h2>
              <p>Get access to talent who has mastered the skills and is ready to contribute.</p>
            </div>
            <div className="home-cta__actions">
              <Link className="pw-btn pw-btn--lg home-cta__primary" to={isEmployer ? '/employer/jobs/new' : '/register?role=employer'}>Post a Job Free<Icon name="arrowRight" size={18} /></Link>
              <Link className="pw-btn pw-btn--lg home-cta__ghost" to="/jobs">Explore Jobs<Icon name="arrowRight" size={18} /></Link>
            </div>
          </div>
        </div>
      </section>

      {/* ---------- FAQ ---------- */}
      <section className="home-sec" id="faq">
        <div className="pw-container home-split home-split--top">
          <div className="home-intro">
            <p className="home-eyebrow">FAQ</p>
            <h2>Frequently asked questions</h2>
          </div>
          <div className="home-faq">
            {FAQS.map(([q, a]) => (
              <details key={q} className="home-faq__item">
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
