// Menus a custom role can grant, and which API calls each menu needs.
const { HttpError } = require('./http');

const ADMIN_MENUS = [
  ['dashboard', 'Dashboard'], ['jobs', 'Job approvals'], ['companies', 'Employer verification'], ['users', 'Users'],
  ['subjects', 'Subjects'], ['topics', 'Topics'], ['questions', 'Question bank'], ['skills', 'Verified skills'], ['plans', 'Plans & pricing']
];
const EMPLOYER_MENUS = [
  ['dashboard', 'Dashboard'], ['jobs', 'Jobs & applicants'], ['post', 'Post a job'], ['candidates', 'Candidate search'],
  ['subjects', 'Subjects'], ['topics', 'Topics'], ['questions', 'Question bank'], ['users', 'Manage users'], ['company', 'Company profile']
];
const MENUS = { admin: ADMIN_MENUS, employer: EMPLOYER_MENUS };

const isLimited = (user) => !!(user && user.accessRole && user.accessRole.menus);
const hasMenu = (user, ...keys) => !isLimited(user) || keys.some((k) => user.accessRole.menus.includes(k));
// A super admin without a custom role: the only one who can manage roles and other admins.
const isFullAdmin = (user) => !!user && user.role === 'superadmin' && !isLimited(user);
// The main super admin (first account): the only one who can create, edit or delete roles.
const isOwner = (user) => isFullAdmin(user) && !!user.isOwner;

// Express middleware: `rules(req)` returns the menus that allow this call, 'owner' for the main super admin only, 'full' for full admins only, or null for anyone.
const guard = (rules) => (req, _res, next) => {
  const need = rules(req);
  if (!need) return next();
  if (need === 'owner') return next(isOwner(req.user) ? undefined : new HttpError(403, 'Only the main super admin can manage roles'));
  if (need === 'full') return next(isFullAdmin(req.user) ? undefined : new HttpError(403, 'Only a full super admin can do this'));
  return next(hasMenu(req.user, ...need) ? undefined : new HttpError(403, 'Your role does not include this section'));
};

const seg = (path) => String(path).split('/')[1] || '';

const adminRules = (req) => {
  const s = seg(req.path); const read = req.method === 'GET';
  if (s === 'roles') return read ? ['users'] : 'owner';
  if (s === 'stats') return ['dashboard'];
  if (s === 'jobs' || s === 'portal') return ['jobs'];
  if (s === 'companies') return ['companies'];
  if (s === 'users' || s === 'admins') return ['users'];
  if (s === 'skills') return ['skills'];
  if (s === 'subjects') return read ? ['subjects', 'topics', 'questions'] : ['subjects'];
  if (s === 'topics') return read ? ['topics', 'questions'] : ['topics'];
  if (s === 'questions') return ['questions'];
  if (s === 'plans' || s === 'subscriptions') return ['plans'];
  return 'full';
};

const employerRules = (req) => {
  const s = seg(req.path); const read = req.method === 'GET';
  if (s === 'dashboard') return ['dashboard'];
  if (s === 'company') return read ? null : ['company'];
  if (s === 'jobs') {
    if (req.method === 'POST' && req.path === '/jobs') return ['post'];
    return read ? ['jobs', 'post'] : ['jobs'];
  }
  if (s === 'applications') return ['jobs'];
  if (s === 'candidates') return ['candidates'];
  if (s === 'team') return ['users'];
  return null;
};

// Company question-bank requests (bank.js); reading the bank is open to every job poster.
const bankRules = (req) => {
  if (req.user.role !== 'employer') return null;
  const parts = req.path.split('/').filter(Boolean);
  const kind = parts[0] === 'manage' ? parts[1] : parts[0];
  const writes = req.method !== 'GET' || parts[0] === 'manage';
  if (!writes) return null;
  if (kind === 'subjects') return ['subjects'];
  if (kind === 'topics') return ['topics'];
  if (kind === 'questions') return ['questions'];
  return null;
};

module.exports = { ADMIN_MENUS, EMPLOYER_MENUS, MENUS, isLimited, hasMenu, isFullAdmin, isOwner, guard, adminRules, employerRules, bankRules };
