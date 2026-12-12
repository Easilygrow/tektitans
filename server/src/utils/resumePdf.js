// Resume from profile data (free for every candidate) and the PDF file for any structured resume:
// the same layout as the resume preview in the app, one plain column that ATS software reads well.
const PDFDocument = require('pdfkit');
const { cleanResume } = require('./resumeAi');

// The candidate's profile as a structured resume (no AI). missing: what to add to the profile for a better resume.
function profileResume(u) {
  const work = u.workExperience || [];
  const edu = (u.education || []).length ? u.education
    : u.degree || u.college ? [{ qualification: u.degree, institution: u.college, passingYear: u.graduationYear }] : [];
  const projects = (u.projects || []).length ? u.projects : u.projectLink ? [{ title: 'Project', link: u.projectLink }] : [];
  const resume = cleanResume({
    name: u.name,
    headline: (work[0] && work[0].designation) || u.domain || '',
    email: u.email, phone: u.phone,
    location: [u.city, u.state].filter(Boolean).join(', '),
    links: [u.linkedinUrl, u.githubUrl].filter(Boolean),
    summary: u.about || '',
    skills: u.skills || [],
    experience: work.map((w) => ({ title: w.designation || '', company: w.company, location: '', start: w.from ? String(w.from) : '', end: w.to ? String(w.to) : 'Present', bullets: [] })),
    projects: projects.map((p) => ({
      name: p.title, link: p.link || '',
      bullets: [...String(p.description || '').split(/\n+/), p.technologies ? `Technologies: ${p.technologies}` : ''].map((s) => s.trim()).filter(Boolean)
    })),
    education: edu.map((e) => ({ degree: [e.qualification, e.specialization].filter(Boolean).join(' in '), institution: e.institution || '', year: e.passingYear ? String(e.passingYear) : '', score: '' })),
    certifications: [],
    achievements: (u.skillScores || []).length ? [`TekTitans verified skill scores: ${u.skillScores.map((s) => `${s.skill} ${s.score}/100`).join(', ')}`] : []
  });
  const missing = [
    !u.phone && 'mobile number',
    !u.about && 'a few lines about yourself (Add Other Details), used as your summary',
    !(u.skills || []).length && 'skills',
    !edu.length && 'education',
    !(u.projects || []).length && 'projects',
    !u.linkedinUrl && 'LinkedIn link'
  ].filter(Boolean);
  return { resume, missing };
}

// The built-in PDF fonts only have Latin characters: smart quotes and dashes become plain ones, anything else is dropped.
const safe = (s) => String(s || '')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/•/g, '-').replace(/₹/g, 'Rs.')
  .replace(/[^\x20-\x7E -ÿ\n]/g, '');

// A structured resume (see cleanResume) as a PDF file (A4).
function renderPdf(input) {
  const r = cleanResume(input);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 44, bottom: 44, left: 50, right: 50 }, info: { Title: `${safe(r.name)} Resume`, Author: safe(r.name), Creator: 'TekTitans' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c)).on('end', () => resolve(Buffer.concat(chunks))).on('error', reject);
    const W = doc.page.width - 100;
    const X = 50;
    const ink = '#111111'; const grey = '#444444';

    doc.font('Helvetica-Bold').fontSize(20).fillColor(ink).text(safe(r.name), { align: 'center' });
    if (r.headline) doc.font('Helvetica-Bold').fontSize(11).fillColor('#333333').text(safe(r.headline), { align: 'center' });
    const contact = [r.email, r.phone, r.location, ...r.links].filter(Boolean).map(safe).join('  |  ');
    if (contact) doc.moveDown(0.2).font('Helvetica').fontSize(9.5).fillColor(grey).text(contact, { align: 'center' });

    const section = (title) => {
      doc.moveDown(0.9);
      if (doc.y > doc.page.height - 110) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(10).fillColor(ink).text(title.toUpperCase(), X, doc.y, { characterSpacing: 0.8 });
      const y = doc.y + 2;
      doc.moveTo(X, y).lineTo(X + W, y).lineWidth(0.8).strokeColor('#222222').stroke();
      doc.y = y + 6;
    };
    const body = (t) => doc.font('Helvetica').fontSize(10).fillColor(ink).text(safe(t), X, doc.y, { width: W, lineGap: 1.5 });
    const bullets = (list) => list.forEach((b) => {
      const y = doc.y;
      doc.font('Helvetica').fontSize(10).fillColor(ink).text('\u2022', X + 6, y, { width: 10 });
      doc.text(safe(b), X + 18, y, { width: W - 18, lineGap: 1.5 });
      doc.moveDown(0.15);
    });
    // Title on the left, dates or link on the right.
    const head = (left, right) => {
      if (doc.y > doc.page.height - 90) doc.addPage();
      const y = doc.y;
      const rw = right ? Math.min(doc.font('Helvetica').fontSize(9.5).widthOfString(safe(right)) + 4, W / 2) : 0;
      if (right) doc.font('Helvetica').fontSize(9.5).fillColor(grey).text(safe(right), X + W - rw, y + 0.5, { width: rw, align: 'right' });
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(ink).text(safe(left), X, y, { width: W - rw - 12 });
    };
    const sub = (t) => { if (t) doc.font('Helvetica').fontSize(9.5).fillColor(grey).text(safe(t), X, doc.y, { width: W }); };
    const gap = () => doc.moveDown(0.5);

    if (r.summary) { section('Summary'); body(r.summary); }
    if (r.skills.length) { section('Skills'); body(r.skills.join(', ')); }
    if (r.experience.length) {
      section('Experience');
      r.experience.forEach((x, i) => {
        if (i) gap();
        head([x.title, x.company].filter(Boolean).join(', '), [x.start, x.end].filter(Boolean).join(' - '));
        sub(x.location); doc.moveDown(0.15); bullets(x.bullets);
      });
    }
    if (r.projects.length) {
      section('Projects');
      r.projects.forEach((x, i) => { if (i) gap(); head(x.name, x.link); doc.moveDown(0.15); bullets(x.bullets); });
    }
    if (r.education.length) {
      section('Education');
      r.education.forEach((x, i) => { if (i) gap(); head(x.degree || x.institution, x.year); sub([x.degree ? x.institution : '', x.score].filter(Boolean).join(' | ')); });
    }
    if (r.certifications.length) { section('Certifications'); bullets(r.certifications); }
    if (r.achievements.length) { section('Achievements'); bullets(r.achievements); }
    doc.end();
  });
}

const fileNameFor = (r) => `${safe(r && r.name).replace(/[^\w ]+/g, '').trim().replace(/\s+/g, '_') || 'My'}_Resume.pdf`;

module.exports = { profileResume, renderPdf, fileNameFor, safe };
