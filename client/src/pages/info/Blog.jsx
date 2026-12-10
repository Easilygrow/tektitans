import { Link } from 'react-router-dom';
import Seo, { SITE_URL } from '../../components/Seo';
import { POSTS, readMinutes, postDate } from '../../content';
import { PageBanner, CtaBanner } from '../../components/SiteBanner';

export default function Blog() {
  return (
    <>
    <PageBanner eyebrow="Blog" title="Interview prep and career tips" icon="book"
      nodes={[['code', 'Interview Q&A'], ['rocket', 'Career plans'], ['building', 'Hiring guides']]}
      lead="Practical guides for tech freshers, and hiring guides for companies." />
    <section className="pw-section">
      <Seo title="Blog: interview questions and career tips for tech freshers" desc="Interview questions with answers, career plans for freshers and hiring guides for companies, from the TekTitans team."
        jsonLd={{ '@context': 'https://schema.org', '@type': 'Blog', name: 'TekTitans Blog', url: `${SITE_URL}/blog` }} />
      <div className="pw-container pw-section-inner">
        <div className="pw-grid pw-grid--2">
          {POSTS.map((p) => (
            <article key={p.slug} className="pw-card blog-card">
              <div className="blog-card__tags">{p.tags.map((t) => <span key={t}>{t}</span>)}</div>
              <h2 className="pw-h4"><Link to={`/blog/${p.slug}`}>{p.title}</Link></h2>
              <p className="pw-support">{p.description}</p>
              <p className="blog-meta">{postDate(p.date)} · {readMinutes(p)} min read</p>
            </article>
          ))}
        </div>
      </div>
    </section>
    <CtaBanner title="Ready to prove your skills?" text="Take a free, timed test and add a verified score to your profile."
      primary={{ to: '/practice', label: 'Browse skill tests' }} secondary={{ to: '/jobs', label: 'Explore jobs' }} />
    </>
  );
}
