// FAQ and blog posts, shared with the API (server/src/routes/prerender.js reads the same files).
import faq from '../../content/faq.json';
import blog from '../../content/blog.json';
import domains from '../../content/domains.json';
import blogRedirects from '../../content/blog-redirects.json';

// Candidate domains and the skills each one adds to the candidate's skill tests (the server reads the same file).
export const DOMAINS = domains;
export const COMPANY_FAQ = faq.company;
export const CANDIDATE_FAQ = faq.candidate;
export const POSTS = [...blog].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
export const postBySlug = (slug) => POSTS.find((p) => p.slug === slug);
// Removed posts: old slug -> new slug ("" = the blog list). The server sends the same as 301 redirects.
export const POST_REDIRECTS = blogRedirects;

export const faqLd = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } }))
});

// Post body lines: "## " heading, "### " subheading, "- " list item (consecutive ones form a list), else a paragraph.
export function blocks(lines) {
  const out = [];
  for (const line of lines) {
    if (line.startsWith('- ')) {
      const last = out[out.length - 1];
      if (last?.type === 'ul') last.items.push(line.slice(2)); else out.push({ type: 'ul', items: [line.slice(2)] });
    } else if (line.startsWith('### ')) out.push({ type: 'h3', text: line.slice(4) });
    else if (line.startsWith('## ')) out.push({ type: 'h2', text: line.slice(3) });
    else out.push({ type: 'p', text: line });
  }
  return out;
}

export const readMinutes = (post) => Math.max(1, Math.round(post.body.join(' ').split(/\s+/).length / 200));
export const postDate = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
