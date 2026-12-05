import { Helmet } from 'react-helmet-async';
import { useLocation } from 'react-router-dom';

// Page <head> tags for search engines and link previews.
// Set VITE_SITE_URL (e.g. https://tektitans.in) in client/.env for production; otherwise the current origin is used.
export const SITE_NAME = 'TekTitans';
export const SITE_URL = (import.meta.env.VITE_SITE_URL || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '');
const DEFAULT_DESC = 'TekTitans helps tech freshers practise skill tests, earn verified scores and get hired. Employers post jobs and shortlist pre-assessed candidates.';
// 1200×630 banner for link previews (Google, LinkedIn, WhatsApp, X).
const DEFAULT_IMAGE = '/og-banner.png';
export const HOME_TITLE = `${SITE_NAME} – Skill Tests & IT Jobs for Freshers in India`;

/**
 * title     page title, shown as "<title> | TekTitans" (the home page passes none)
 * desc      one or two sentences, about 150 characters
 * path      canonical path; defaults to the current path without query
 * noindex   keep the page out of search results (login, dashboards, ...)
 * jsonLd    structured data object (or array) for Google, e.g. a JobPosting
 */
export default function Seo({ title, desc = DEFAULT_DESC, path, image = DEFAULT_IMAGE, type = 'website', noindex = false, jsonLd }) {
  const loc = useLocation();
  const fullTitle = title ? `${title} | ${SITE_NAME}` : HOME_TITLE;
  const url = SITE_URL + (path ?? loc.pathname);
  const img = /^https?:/.test(image) ? image : SITE_URL + image;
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
      <meta property="og:image:alt" content={`${SITE_NAME} – skill tests and IT jobs for tech freshers`} />
      {image === DEFAULT_IMAGE && <meta property="og:image:width" content="1200" />}
      {image === DEFAULT_IMAGE && <meta property="og:image:height" content="630" />}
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
