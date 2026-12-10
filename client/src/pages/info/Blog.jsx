import { Link } from 'react-router-dom';
import Seo, { SITE_URL } from '../../components/Seo';
import { POSTS, readMinutes, postDate } from '../../content';

export default function Blog() {
  return (
    <section className="pw-section pw-section--lg">
      <Seo title="Blog: interview questions and career tips for tech freshers" desc="Interview questions with answers, career plans for freshers and hiring guides for companies, from the TekTitans team."
        jsonLd={{ '@context': 'https://schema.org', '@type': 'Blog', name: 'TekTitans Blog', url: `${SITE_URL}/blog` }} />
      <div className="pw-container pw-section-inner">
        <div className="pw-heading-group">
          <p className="pw-eyebrow">Blog</p>
          <h1 className="pw-h1">Interview prep and career tips</h1>
          <p className="pw-lead">Practical guides for tech freshers, and hiring guides for companies.</p>
        </div>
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
  );
}
