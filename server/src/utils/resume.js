const { HttpError } = require('./http');

const TYPES = {
  pdf: { mime: 'application/pdf', magic: (b) => b.slice(0, 5).toString('latin1') === '%PDF-' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: (b) => b[0] === 0x50 && b[1] === 0x4b },
  doc: { mime: 'application/msword', magic: (b) => b.slice(0, 4).toString('hex') === 'd0cf11e0' }
};

const hasResume = (user) => !!(user && user.resume && user.resume.name);

// Checks an uploaded resume (multer memory file) by extension and file signature.
function readResume(file) {
  if (!file || !file.buffer || !file.buffer.length) throw new HttpError(400, 'Choose a resume file to upload');
  const ext = String(file.originalname || '').toLowerCase().split('.').pop();
  const type = TYPES[ext];
  if (!type || !type.magic(file.buffer)) throw new HttpError(400, 'Upload your resume as a PDF or Word (.doc, .docx) file');
  const name = String(file.originalname).replace(/[^\w .()-]+/g, '_').slice(-120) || `resume.${ext}`;
  return { name, mime: type.mime, size: file.size, data: file.buffer };
}

const DOC_TYPES = {
  pdf: TYPES.pdf,
  jpg: { mime: 'image/jpeg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: 'image/jpeg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  png: { mime: 'image/png', magic: (b) => b.slice(0, 8).toString('hex') === '89504e470d0a1a0a' }
};
// The kinds of business proof a company can upload.
const DOC_KINDS = ['GST certificate', 'Certificate of incorporation', 'Udyam / MSME certificate', 'Shop & establishment licence', 'Other registration proof'];

// Checks an uploaded company business document (PDF, JPG or PNG) by extension and file signature.
function readCompanyDoc(file) {
  if (!file || !file.buffer || !file.buffer.length) throw new HttpError(400, 'Choose a document to upload');
  const ext = String(file.originalname || '').toLowerCase().split('.').pop();
  const type = DOC_TYPES[ext];
  if (!type || !type.magic(file.buffer)) throw new HttpError(400, 'Upload the document as a PDF, JPG or PNG file');
  const name = String(file.originalname).replace(/[^\w .()-]+/g, '_').slice(-120) || `document.${ext}`;
  return { name, mime: type.mime, size: file.size, data: file.buffer };
}

module.exports = { hasResume, readResume, readCompanyDoc, DOC_KINDS };
