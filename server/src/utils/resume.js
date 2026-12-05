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

module.exports = { hasResume, readResume };
