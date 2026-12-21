import { Link } from 'react-router-dom';
import Seo, { SITE_URL } from '../../components/Seo';
import { POSTS, readMinutes, postDate } from '../../content';
import { PageBanner, CtaBanner } from '../../components/SiteBanner';

// Keep the title and description in step with '/blog' in server/src/routes/prerender.js.
export default function Blog() {
  return (
    <>
    <PageBanner eyebrow="Blog" title="Career and hiring guides" icon="book"
      nodes={[['search', 'Job search'], ['trendUp', 'Career growth'], ['building', 'Hiring guides']]}
      lead="Practical guides for job seekers at every stage, and hiring tips for companies." />
    <section className="pw-section">
      <Seo title="Blog: career guides for job seekers and hiring tips for companies" desc="How to find a good company, spot fake job offers, compare salaries and switch jobs, plus hiring guides for employers, from the TekTitans team."
        jsonLd={{ '@context': 'https://schema.org', '@type': 'Blog', name: 'TekTitans Blog', url: `${SITE_URL}/blog` }} />
      <div className="pw-container pw-section-inner">
        <div className="pw-grid pw-grid--2">
          {POSTS.map((p) => (
            <article key={p.slug} className="pw-card blog-card">
              {p.image && (
                <Link to={`/blog/${p.slug}`} className="blog-card__img" tabIndex={-1} aria-hidden="true">
                  <img src={p.image} alt="" width="1200" height="630" loading="lazy" />
                </Link>
              )}
              <div className="blog-card__tags">{p.tags.map((t) => <span key={t}>{t}</span>)}</div>
              <h2 className="pw-h4"><Link to={`/blog/${p.slug}`}>{p.title}</Link></h2>
              <p className="pw-support">{p.description}</p>
              <p className="blog-meta">{postDate(p.date)} · {readMinutes(p)} min read</p>
            </article>
          ))}
        </div>
      </div>
    </section>
    <CtaBanner title="Ready for your next job?" text="Browse verified jobs, or take a free skill test and add a verified score to your profile."
      primary={{ to: '/jobs', label: 'Explore jobs' }} secondary={{ to: '/practice', label: 'Browse skill tests' }} />
    </>
  );
}
