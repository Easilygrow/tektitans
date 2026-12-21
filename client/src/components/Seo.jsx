import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';

// Page <head> tags for search engines and link previews.
// Set VITE_SITE_URL (e.g. https://tektitans.in) in client/.env for production; otherwise the current origin is used.
export const SITE_NAME = 'TekTitans';
export const SITE_URL = (import.meta.env.VITE_SITE_URL || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '');
const DEFAULT_DESC = 'TekTitans helps freshers and experienced professionals practise skill tests, earn verified scores and get hired. Employers post jobs and shortlist pre-assessed candidates.';
const DEFAULT_IMAGE = '/og-image.png';
export const HOME_TITLE = `${SITE_NAME} – Skill Tests & Jobs for Freshers and Experienced Professionals`;

/**
 * title     page title, shown as "<title> | TekTitans" (the home page passes none)
 * desc      one or two sentences, about 150 characters
 * path      canonical path; defaults to the current path without query
 * noindex   keep the page out of search results (login, dashboards, ...)
 * jsonLd    structured data object (or array) for Google, e.g. a JobPosting
 * image     link preview picture (1200×630), imageAlt its description
 */
export default function Seo({ title, desc = DEFAULT_DESC, path, image, imageAlt, type = 'website', noindex = false, jsonLd }) {
  const loc = useLocation();
  const fullTitle = title ? `${title} | ${SITE_NAME}` : HOME_TITLE;
  const url = SITE_URL + (path ?? loc.pathname);
  const pic = image || DEFAULT_IMAGE;
  const img = /^https?:/.test(pic) ? pic : SITE_URL + pic;
  const description = String(desc).replace(/\s+/g, ' ').trim().slice(0, 300);
  return (
    <Helmet prioritizeSeoTags>
      <title>{fullTitle}</title>
      <meta name="description" content={description} />
      {noindex ? <meta name="robots" content="noindex, nofollow" /> : <link rel="canonical" href={url} />}
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:type" content={type} />
      <meta property="og:title" content={fullTitle} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={img} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={imageAlt || `${SITE_NAME}: Learn. Practice. Get Hired.`} />
      {/* og-image.png is a 1200×630 banner, so link previews show it large. */}
      <meta property="og:locale" content="en_IN" />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={fullTitle} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={img} />
      {/* "<" escaped so text like "</script>" in a job description cannot end the tag early. */}
      {jsonLd && <script type="application/ld+json">{JSON.stringify(jsonLd).replace(/</g, String.fromCharCode(92) + 'u003c')}</script>}
    </Helmet>
  );
}
