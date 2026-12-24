// Business details shown on About, Contact and the legal pages, and in the footer.
// Fill in address and grievance officer before applying for Razorpay: empty values are simply not shown.
// Keep server/src/routes/prerender.js (CONTACT_EMAIL, SOCIAL) in step with this file.
export const BUSINESS = {
  brand: 'TekTitans',
  legalName: 'TekTitans', // registered business name, e.g. "Easily Grow Pvt. Ltd."
  email: 'info@tektitans.in',
  phone: '', // left empty on purpose: the site shows email only
  whatsapp: '', // digits only with country code, e.g. '9198xxxxxxxx'
  address: '', // registered address, as on GST / bank / Razorpay
  grievanceOfficer: '', // name, for the Privacy Policy (DPDP Act 2023)
  jurisdiction: 'New Delhi, India',
  policiesUpdated: '10 December 2026'
};

export const SOCIAL = {
  Facebook: 'https://www.facebook.com/profile.php?id=61597046832346',
  Instagram: 'https://www.instagram.com/tektitans_official',
  LinkedIn: 'https://www.linkedin.com/company/tektitans/',
  X: 'https://x.com/tektitans_',
  'WhatsApp channel': 'https://whatsapp.com/channel/0029VbE6iTkEquiSifY6ab3P'
};

// Launch offer shown on the For Companies page. Set to null to hide it.
export const FOUNDING_OFFER = {
  title: 'Founding partner offer',
  text: 'The first 50 companies to join get 3 months free: post a job, use custom skill tests and track applicants, with no payment details needed.',
  cta: 'Claim your free 3 months'
};
