import Seo, { SITE_NAME, SITE_URL } from '../../components/Seo';
import { Link } from 'react-router-dom';
import { useApi } from '../../api/hooks';
import { useAuth } from '../../api/auth';
import JobCard from '../../components/JobCard';
import { ErrorBox, Icon, Spinner } from '../../components/ui';

const STEPS = [
  ['book', 'Learn', 'Pick a path for the role you want.'],
  ['code', 'Practice', 'Solve topic-wise questions.'],
  ['chart', 'Get Scored', 'Take timed tests and earn a verified score.'],
  ['rocket', 'Apply', 'Find jobs you qualify for and apply in one tap.']
];

// `tests` lists platform tests in order of preference; the first one that exists is used.
const PATHS = [
  { key: 'blue', icon: 'code', title: 'Frontend', text: 'Build modern web interfaces.', chips: ['React', 'JavaScript', 'HTML'], tests: ['JavaScript', 'React', 'HTML'] },
  { key: 'green', icon: 'layers', title: 'Java Backend', text: 'Develop scalable backend applications.', chips: ['Java', 'Spring Boot', 'APIs'], tests: ['Java', 'SQL'] },
  { key: 'purple', icon: 'chart', title: 'Data Analyst', text: 'Analyse data and find insights.', chips: ['Python', 'SQL', 'Data Viz'], tests: ['SQL', 'Python', 'Aptitude'] },
  { key: 'orange', icon: 'shield', title: 'QA', text: 'Test software for high quality.', chips: ['Selenium', 'Test Cases', 'Bug Tracking'], tests: ['Selenium', 'Aptitude', 'SQL'] }
];

const testLink = (s) => `/candidate/tests?skill=${encodeURIComponent(s)}`;

/* ---------- original hero illustration (decorative) ---------- */
function HeroArt() {
  return (
    <svg className="home-art" viewBox="0 0 440 340" aria-hidden="true">
      <ellipse className="t1" cx="250" cy="300" rx="190" ry="26" />
      <circle className="t1" cx="300" cy="150" r="120" />
      <circle className="t2" cx="120" cy="60" r="6" /><circle className="t2" cx="410" cy="120" r="5" /><circle className="t3" cx="96" cy="120" r="4" />
      {/* growth arrows */}
      <path className="arrow" d="M330 250c30-20 50-50 62-92" /><path className="arrow-head" d="M384 160l9-8 3 12z" />
      <path className="arrow" d="M350 280c25-10 45-30 58-58" /><path className="arrow-head" d="M400 226l9-6 1 12z" />
      {/* plant */}
      <path className="leaf" d="M86 228c-26-14-34-48-22-66 20 12 28 42 22 66z" />
      <path className="leaf2" d="M92 226c2-30 22-50 46-52-2 26-20 46-46 52z" />
      <path className="leaf" d="M90 230c-30-2-50-20-54-40 24-2 44 14 54 40z" />
      <path className="pot" d="M66 228h52l-7 52H73z" /><rect className="pot-rim" x="62" y="222" width="60" height="10" rx="4" />
      {/* person: legs */}
      <path className="pants" d="M168 266c10-26 54-34 92-26l50 10c22 4 26 34 2 38l-118 8c-26 2-34-14-26-30z" />
      <path className="pants" d="M300 262c-12-22-56-30-90-22l-46 12c-20 6-20 34 4 36l112 6c26 2 32-14 20-32z" />
      <path className="shoe" d="M150 292c-6-14 4-24 20-22l26 4c6 12-2 24-16 24z" />
      <path className="shoe" d="M330 292c6-14-4-24-20-22l-26 4c-6 12 2 24 16 24z" />
      {/* torso and arms */}
      <path className="hoodie" d="M190 250c-6-50 2-104 46-112h18c44 8 52 62 46 112z" />
      <path className="hoodie-dark" d="M232 138h26l-13 20z" />
      <path className="hoodie" d="M200 170c-20 22-26 52-14 76l24-4c-6-22-2-44 10-60z" />
      <path className="hoodie" d="M290 170c20 22 26 52 14 76l-24-4c6-22 2-44-10-60z" />
      {/* laptop */}
      <path className="laptop" d="M176 196h110l14 60H190z" />
      <path className="laptop-base" d="M176 256h150v10H186z" />
      <path className="laptop-mark" d="M232 222l10-5 10 5-10 5zM236 226v6c4 3 8 3 12 0v-6" />
      {/* head */}
      <rect className="skin" x="236" y="118" width="18" height="22" rx="6" />
      <circle className="skin" cx="245" cy="98" r="30" />
      <path className="hair" d="M214 96c-4-30 18-48 42-46 22 2 34 18 32 40-8-10-20-16-34-14-14 2-24 10-40 20z" />
      <path className="hair" d="M222 70c4-12 14-18 26-18-6 6-8 12-6 18z" />
      <circle className="eye" cx="236" cy="102" r="2.6" /><circle className="eye" cx="256" cy="102" r="2.6" />
      <path className="smile" d="M238 114c5 5 11 5 16 0" />
    </svg>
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
  ['Are the skill tests free?', 'Yes. Create a free account to start practising and taking skill tests in areas like Java, JavaScript, Python and SQL. Longer plans are available once you sign up.'],
  ['What is a verified skill score?', 'It is the score you earn in a timed TekTitans skill test. It appears on your profile and applications, so recruiters can shortlist you on what you can actually do, not just your resume.'],
  ['What kind of jobs are listed?', 'Fresher and early-career tech roles such as frontend and backend developer, data analyst, QA and testing, from companies hiring across India and remotely.'],
  ['Can I apply with no work experience?', 'Yes. TekTitans is built for freshers. Many jobs need no experience, and a strong verified score helps you stand out.'],
  ['How do employers hire on TekTitans?', 'Employers post a job, choose the skills it needs and shortlist candidates who have already passed the relevant tests. Posting a job is free.']
];

// Tells Google the site's name and logo (shown beside search results), the job search box and the FAQ.
const HOME_LD = [
  { '@context': 'https://schema.org', '@type': 'Organization', name: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/logo.png`, description: HOME_DESC },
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
            <span className="home-pill"><Icon name="zap" size={15} />Learn • Practice • Get Hired</span>
            <h1>Skill Tests &amp; IT Jobs<span>for Tech Freshers</span></h1>
            <p>From practice to offer in four simple steps. Build skills, ace interviews and kickstart your career with confidence.</p>
            <div className="home-hero__actions">
              <Link className="pw-btn pw-btn--primary pw-btn--lg home-btn" to={isCandidate ? '/candidate/tests' : '/register'}>Start Learning<Icon name="arrowRight" size={18} /></Link>
              <a className="pw-btn pw-btn--secondary pw-btn--lg home-btn home-btn--ghost" href="#how"><span className="home-play"><Icon name="play" size={12} /></span>See How It Works</a>
            </div>
          </div>
          <div className="home-hero__art">
            <HeroArt />
            <span className="home-bubble home-bubble--learn"><Icon name="book" size={24} />Learn</span>
            <span className="home-bubble home-bubble--practice"><Icon name="code" size={24} />Practice</span>
            <span className="home-bubble home-bubble--hired"><Icon name="briefcase" size={24} />Get Hired</span>
          </div>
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
                <span>{d}</span>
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
            <p className="home-eyebrow">Explore paths</p>
            <h2>Choose a path, prove the skills</h2>
            <p>Sharpen your skills with industry-relevant tracks.</p>
            <Link className="pw-btn pw-btn--primary home-btn" to="/practice"><Icon name="check" size={18} />Explore All Paths<Icon name="arrowRight" size={18} /></Link>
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
            <Link className="pw-btn pw-btn--secondary home-btn home-btn--ghost" to="/jobs">View All Jobs<Icon name="arrowRight" size={18} /></Link>
          </div>
          <div>
            {loading && <Spinner />}
            <ErrorBox error={error} onRetry={reload} />
            {data && !data.latest.length && <p className="pw-support">New jobs appear here as soon as they are approved.</p>}
            <div className="home-jobs">{data?.latest.slice(0, 6).map((j) => <JobCard key={j._id} job={j} variant="mini" />)}</div>
          </div>
        </div>
      </section>

      {/* ---------- employers ---------- */}
      <section className="home-sec home-sec--cta">
        <div className="pw-container">
          <div className="home-cta">
            <Trophy />
            <div className="home-cta__text">
              <h2>Shortlist freshers who have already proved their skills</h2>
              <p>Get access to skilled, job-ready freshers who have taken verified skill tests.</p>
            </div>
            <div className="home-cta__actions">
              <Link className="pw-btn pw-btn--lg home-cta__primary" to={isEmployer ? '/employer/jobs/new' : '/register?role=employer'}>Post a Job Free<Icon name="arrowRight" size={18} /></Link>
              <Link className="pw-btn pw-btn--lg home-cta__ghost" to={isEmployer ? '/employer/candidates' : '/employers'}>Explore Talent</Link>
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
