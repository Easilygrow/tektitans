import { Link, useParams } from 'react-router-dom';
import Seo, { SITE_NAME, SITE_URL } from '../../components/Seo';
import { Icon } from '../../components/ui';
import { POSTS, postBySlug, blocks, readMinutes, postDate } from '../../content';
import NotFound from './NotFound';
import { PageBanner } from '../../components/SiteBanner';

export default function BlogPost() {
  const { slug } = useParams();
  const post = postBySlug(slug);
  if (!post) return <NotFound />;
  const url = `${SITE_URL}/blog/${post.slug}`;
  const ld = {
    '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title, description: post.description,
    datePublished: post.date, dateModified: post.updated || post.date, mainEntityOfPage: url,
    author: { '@type': 'Organization', name: post.author || SITE_NAME },
    publisher: { '@type': 'Organization', name: SITE_NAME, logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo.png` } },
    image: `${SITE_URL}/og-image.png`
  };
  const more = POSTS.filter((p) => p.slug !== post.slug).slice(0, 2);
  const isCompany = post.tags.includes('Companies');
  return (
    <>
    <Seo title={post.title} desc={post.description} type="article" jsonLd={ld} />
    <PageBanner eyebrow={post.tags.join(' · ')} title={post.title} lead={`${post.author} · ${postDate(post.date)} · ${readMinutes(post)} min read`} center compact>
      <Link to="/blog" className="blog-back"><Icon name="arrowLeft" size={16} /> All articles</Link>
    </PageBanner>
    <section className="pw-section site-after-banner">
      <div className="pw-container">
        <article className="legal blog-post pw-card">
          {blocks(post.body).map((b, i) => (
            b.type === 'h2' ? <h2 key={i} className="pw-h3">{b.text}</h2>
              : b.type === 'h3' ? <h3 key={i} className="pw-h4">{b.text}</h3>
                : b.type === 'ul' ? <ul key={i}>{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>
                  : <p key={i}>{b.text}</p>
          ))}
          <div className="blog-cta">
            {isCompany
              ? <><strong>Hire candidates who have already proved their skills.</strong><div className="pw-actions"><Link className="pw-btn pw-btn--primary" to="/register?role=employer">Post a job free</Link><Link className="pw-btn pw-btn--secondary" to="/employers#demo">Book a free demo</Link></div></>
              : <><strong>{post.skill ? `Ready to test your ${post.skill}?` : 'Ready to prove your skills?'}</strong><span>Take a free, timed test and add a verified score to your profile.</span><div className="pw-actions"><Link className="pw-btn pw-btn--primary" to={post.skill ? `/candidate/tests?skill=${encodeURIComponent(post.skill)}` : '/practice'}>{post.skill ? `Take the ${post.skill} test` : 'Browse skill tests'}</Link></div></>}
          </div>
          {more.length > 0 && <nav className="blog-more" aria-label="More articles"><h2 className="pw-h4">Read next</h2>{more.map((p) => <Link key={p.slug} to={`/blog/${p.slug}`}>{p.title}</Link>)}</nav>}
        </article>
      </div>
    </section>
    </>
  );
}
