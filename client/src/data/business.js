// Business details shown on About, Contact and the legal pages, and in the footer.
// Fill in phone, address and grievance officer before applying for Razorpay: empty values are simply not shown.
// Keep server/src/routes/prerender.js (CONTACT_EMAIL, SOCIAL) in step with this file.
export const BUSINESS = {
  brand: 'TekTitans',
  legalName: 'TekTitans', // registered business name, e.g. "Easily Grow Pvt. Ltd."
  email: 'info@tektitans.in',
  phone: '', // e.g. '+91 98xxxxxxxx'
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
  X: 'https://x.com/tektitans_'
};
