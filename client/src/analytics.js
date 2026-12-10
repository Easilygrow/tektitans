// Google Analytics 4. Loads only when VITE_GA_ID (e.g. G-XXXXXXX) is set at build time.
// The deploy workflow fills it from the GitHub repository variable GA_MEASUREMENT_ID.
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const GA_ID = import.meta.env.VITE_GA_ID;
let loaded = false;

function load() {
  if (loaded || !GA_ID || typeof window === 'undefined') return;
  loaded = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  // Page views are sent by <Analytics /> on every route change instead.
  window.gtag('config', GA_ID, { send_page_view: false });
  const s = document.createElement('script');
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
  document.head.appendChild(s);
}

// Signed-in areas are left out so no personal pages are recorded.
const PRIVATE = /^\/(candidate|employer|admin)(\/|$)/;

export function track(event, params = {}) {
  if (GA_ID && window.gtag) window.gtag('event', event, params);
}

export default function Analytics() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (!GA_ID || PRIVATE.test(pathname)) return;
    load();
    // Wait a tick so react-helmet has set the new page title.
    const t = setTimeout(() => track('page_view', { page_path: pathname, page_title: document.title, page_location: window.location.origin + pathname }), 0);
    return () => clearTimeout(t);
  }, [pathname]);
  return null;
}
