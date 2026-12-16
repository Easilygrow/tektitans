const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const { HttpError } = require('./utils/http');

function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(','), credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  if (process.env.NODE_ENV !== 'test') {
    app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 50, standardHeaders: true, legacyHeaders: false }));
    app.use('/api/reviews', rateLimit({ windowMs: 60 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many tries. Please try again in an hour.' } }));
    app.use('/api/contact', rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many messages. Please try again in an hour or email us directly.' } }));
  }

  app.get('/api/health', (_req, res) => res.json({ ok: true, db: mongoose.connection.readyState === 1 }));
  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/jobs', require('./routes/jobs'));
  app.use('/api/candidate', require('./routes/candidate'));
  app.use('/api/tests', require('./routes/tests'));
  app.use('/api/interviews', require('./routes/interviews'));
  app.use('/api/resume-ai', require('./routes/resumeAi'));
  app.use('/api/coding', require('./routes/coding'));
  app.use('/api/employer', require('./routes/employer'));
  app.use('/api/job-ai', require('./routes/jobAi'));
  app.use('/api/admin', require('./routes/admin'));
  app.use('/api/meta', require('./routes/meta'));
  app.use('/api/bank', require('./routes/bank'));
  app.use('/api/notifications', require('./routes/notifications'));
  app.use('/api/resumes', require('./routes/resumes'));
  app.use('/api/subscription', require('./routes/subscription'));
  app.use('/api/contact', require('./routes/contact'));
  app.use('/api/reviews', require('./routes/reviews'));
  app.use(require('./routes/seo')); // /sitemap.xml

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));
  app.use(require('./routes/prerender')); // public pages with SEO tags in the HTML (needs client/dist)

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    let status = err.status || 500;
    let message = err.message || 'Something went wrong';
    if (err.name === 'ValidationError') { status = 400; message = Object.values(err.errors).map((e) => e.message).join(', '); }
    if (err.name === 'CastError') { status = 400; message = 'Invalid id'; }
    if (err.code === 11000) { status = 409; message = 'This record already exists'; }
    if (err.name === 'MulterError') { status = 400; if (err.code === 'LIMIT_FILE_SIZE') message = 'The file is too large. Upload a file under 2 MB.'; }
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 && !(err instanceof HttpError) ? 'Something went wrong on our side' : message, details: err.details });
  });
  return app;
}

module.exports = { createApp };
