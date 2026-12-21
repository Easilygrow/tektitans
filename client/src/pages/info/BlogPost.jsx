import { Link, Navigate, useParams } from 'react-router-dom';
import Seo, { SITE_NAME, SITE_URL } from '../../components/Seo';
import { Icon } from '../../components/ui';
import { POSTS, POST_REDIRECTS, postBySlug, blocks, readMinutes, postDate } from '../../content';
import NotFound from './NotFound';
import { PageBanner } from '../../components/SiteBanner';

export default function BlogPost() {
  const { slug } = useParams();
  const post = postBySlug(slug);
  if (!post && Object.prototype.hasOwnProperty.call(POST_REDIRECTS, slug)) {
    const to = POST_REDIRECTS[slug];
    return <Navigate to={to ? `/blog/${to}` : '/blog'} replace />;
  }
  if (!post) return <NotFound />;
  const url = `${SITE_URL}/blog/${post.slug}`;
  const ld = {
    '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title, description: post.description,
    datePublished: post.date, dateModified: post.updated || post.date, mainEntityOfPage: url,
    author: { '@type': 'Organization', name: post.author || SITE_NAME },
    publisher: { '@type': 'Organization', name: SITE_NAME, logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo.png` } },
    image: `${SITE_URL}${post.ogImage || '/og-image.png'}`
  };
  const isCompany = post.tags.includes('Companies');
  // Read next: same audience first (company or job seeker), then the rest.
  const more = POSTS.filter((p) => p.slug !== post.slug)
    .sort((a, b) => Number(b.tags.includes('Companies') === isCompany) - Number(a.tags.includes('Companies') === isCompany)).slice(0, 2);
  return (
    <>
    <Seo title={post.title} desc={post.description} type="article" jsonLd={ld} image={post.ogImage} imageAlt={post.imageAlt} />
    <PageBanner eyebrow={post.tags.join(' · ')} title={post.title} lead={`${post.author} · ${postDate(post.date)} · ${readMinutes(post)} min read`} center compact>
      <Link to="/blog" className="blog-back"><Icon name="arrowLeft" size={16} /> All articles</Link>
    </PageBanner>
    <section className="pw-section site-after-banner">
      <div className="pw-container">
        <article className="legal blog-post pw-card">
          {post.image && <img className="blog-post__img" src={post.image} alt={post.imageAlt || ''} width="1200" height="630" />}
          {blocks(post.body).map((b, i) => (
            b.type === 'h2' ? <h2 key={i} className="pw-h3">{b.text}</h2>
              : b.type === 'h3' ? <h3 key={i} className="pw-h4">{b.text}</h3>
                : b.type === 'ul' ? <ul key={i}>{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>
                  : <p key={i}>{b.text}</p>
          ))}
          <div className="blog-cta">
            {isCompany
              ? <><strong>Hire candidates who have already proved their skills.</strong><div className="pw-actions"><Link className="pw-btn pw-btn--primary" to="/register?role=employer">Post a job free</Link><Link className="pw-btn pw-btn--secondary" to="/employers#demo">Book a free demo</Link></div></>
              : <><strong>Find your next job with verified companies.</strong><span>Browse open jobs, or take a free, timed skill test and add a verified score to your profile.</span><div className="pw-actions"><Link className="pw-btn pw-btn--primary" to="/jobs">Explore jobs</Link><Link className="pw-btn pw-btn--secondary" to="/practice">Browse skill tests</Link></div></>}
          </div>
          {more.length > 0 && <nav className="blog-more" aria-label="More articles"><h2 className="pw-h4">Read next</h2>{more.map((p) => <Link key={p.slug} to={`/blog/${p.slug}`}>{p.title}</Link>)}</nav>}
        </article>
      </div>
    </section>
    </>
  );
}
