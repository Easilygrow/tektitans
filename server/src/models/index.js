const mongoose = require('mongoose');
const { Schema } = mongoose;

const ROLES = ['candidate', 'employer', 'superadmin'];
const APP_STATUSES = ['applied', 'shortlisted', 'interview', 'offer', 'rejected'];
const WORK_MODES = ['onsite', 'hybrid', 'remote'];

// ---------- User (candidate, employer, superadmin) ----------
const skillScoreSchema = new Schema(
  {
    skill: { type: String, required: true },
    score: { type: Number, min: 0, max: 100, required: true },
    verifiedAt: { type: Date, default: Date.now },
    attempt: { type: Schema.Types.ObjectId, ref: 'TestAttempt' }
  },
  { _id: false }
);

const workExperienceSchema = new Schema(
  {
    company: { type: String, trim: true, required: true },
    designation: { type: String, trim: true },
    from: Number, // year
    to: Number // year; empty means "present"
  },
  { _id: false }
);

const educationSchema = new Schema(
  {
    qualification: { type: String, trim: true },
    institution: { type: String, trim: true },
    specialization: { type: String, trim: true },
    passingYear: Number
  },
  { _id: false }
);

// A project the candidate built (Profile > Projects). The first project's link is mirrored into projectLink.
const projectSchema = new Schema(
  {
    title: { type: String, trim: true, required: true },
    link: { type: String, trim: true },
    technologies: { type: String, trim: true }, // e.g. "React, Node.js, MongoDB"
    description: { type: String, trim: true }
  },
  { _id: false }
);

// The plan a candidate (on the user) or a company (on the company) chose. Copied at the time of choosing,
// so later price changes by the super admin do not change it.
const subscriptionSchema = new Schema(
  {
    plan: { type: String, required: true }, // trial | half | year | promo
    name: String,
    price: Number, // ₹ at the time of choosing
    days: Number,
    startedAt: Date,
    endsAt: Date,
    payment: { type: String, enum: ['free', 'skipped', 'paid'], default: 'skipped' }, // 'skipped' until Razorpay is added
    paymentRef: String
  },
  { _id: false }
);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    passwordChangedAt: Date, // set on reset; login tokens issued before it stop working
    // Forgot-password code: only a hash is stored. Never selected unless asked for.
    resetOtp: {
      type: new Schema({ hash: String, expiresAt: Date, attempts: { type: Number, default: 0 }, sentAt: Date }, { _id: false }),
      select: false
    },
    // false only for accounts made through sign-up that have not clicked the email link yet. Older accounts and
    // accounts the super admin or a company creates have no value, and count as verified.
    emailVerified: Boolean,
    // true for new sign-ups until they first complete their profile (candidate) or company profile (employer).
    // Older accounts have no value, so they go straight to the dashboard after login.
    profilePending: Boolean,
    // Sign-up email link: only a hash of its token is stored.
    verifyToken: {
      type: new Schema({ hash: String, expiresAt: Date, sentAt: Date }, { _id: false }),
      select: false
    },
    // "Log in with OTP" code. Kept apart from resetOtp so a login code cannot reset a password.
    loginOtp: {
      type: new Schema({ hash: String, expiresAt: Date, attempts: { type: Number, default: 0 }, sentAt: Date }, { _id: false }),
      select: false
    },
    role: { type: String, enum: ROLES, required: true },
    phone: { type: String, trim: true },
    status: { type: String, enum: ['active', 'blocked'], default: 'active' },
    // candidate profile
    city: String,
    country: { type: String, default: 'India' },
    state: String,
    pinCode: String,
    address: String,
    githubUrl: String,
    linkedinUrl: String,
    workExperience: [workExperienceSchema],
    // education[0] is the highest qualification; it is mirrored into degree / college / graduationYear
    education: [educationSchema],
    degree: String,
    college: String,
    graduationYear: Number,
    experienceYears: { type: Number, default: 0 },
    skills: [String],
    domain: String, // candidate's work area, from content/domains.json; its skills get tests too
    projectLink: String, // the first project's link (kept for search, matching and older screens)
    projects: [projectSchema],
    resumeUrl: String, // older profiles: a link to the resume (replaced by the uploaded file below)
    // The uploaded resume's details; the file itself is in the ResumeFile collection. Needed to apply for jobs.
    resume: { name: String, mime: String, size: Number, uploadedAt: Date },
    subscription: subscriptionSchema, // candidates only; employers use their company's
    about: String,
    skillScores: [skillScoreSchema],
    alerts: {
      email: { type: Boolean, default: true },
      whatsapp: { type: Boolean, default: false },
      sms: { type: Boolean, default: false }
    },
    savedJobs: [{ type: Schema.Types.ObjectId, ref: 'Job' }],
    // employer
    company: { type: Schema.Types.ObjectId, ref: 'Company' },
    // A custom role made by the super admin limits which menus an employer or admin sees. Empty = full access.
    accessRole: { type: Schema.Types.ObjectId, ref: 'Role' },
    // The main super admin (the first one). Only this account manages roles & access.
    isOwner: { type: Boolean, default: false },
    // Team members a company adds from its own Manage Users page (the company that added them).
    createdByCompany: { type: Schema.Types.ObjectId, ref: 'Company' },
    addedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    // shown in admin user management
    designation: { type: String, trim: true },
    organization: { type: String, trim: true }, // admins only; employers use company, candidates use college
    avatar: String // small data:image/... URL (resized to 256px in the browser)
  },
  { timestamps: true }
);

userSchema.methods.profileCompleteness = function () {
  if (this.role !== 'candidate') return 100;
  const checks = [
    !!this.name, !!this.phone, !!this.city, !!this.state, !!this.address, !!this.degree, !!this.college,
    !!this.graduationYear, (this.skills || []).length > 0, !!this.projectLink || (this.projects || []).length > 0,
    !!(this.resume && this.resume.name), (this.skillScores || []).length > 0
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
};

userSchema.methods.toSafeJSON = function () {
  const o = this.toObject();
  delete o.password;
  delete o.resetOtp;
  delete o.loginOtp;
  delete o.verifyToken;
  delete o.passwordChangedAt;
  o.profileCompleteness = this.profileCompleteness();
  // What the panel menus show. accessRole must be populated for a custom role to count.
  const r = this.accessRole && this.accessRole.menus ? this.accessRole : null;
  o.access = r ? { full: false, owner: false, roleId: r._id, role: r.name, menus: r.menus } : { full: true, owner: this.role === 'superadmin' && !!this.isOwner, role: null, menus: null };
  if (r) o.accessRole = r._id;
  return o;
};

// ---------- Company ----------
const companySchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    website: String,
    domainEmail: String,
    gstNumber: String,
    industry: String,
    size: String,
    city: String,
    state: String,
    country: { type: String, default: 'India' },
    pinCode: String,
    address: String,
    about: String,
    type: { type: String, enum: ['startup', 'product', 'service', 'mnc', 'other'], default: 'other' },
    typeOther: String, // what "Other" means, typed by the company
    // Business proof (GST certificate, incorporation certificate, etc.). The file is in CompanyDoc.
    document: { name: String, mime: String, size: Number, kind: String, uploadedAt: Date },
    logo: { type: String, select: false }, // data:image/...;base64 — served by GET /api/meta/jobs/:id/logo
    verification: { type: String, enum: ['pending', 'verified', 'rejected'], default: 'pending' },
    verificationNote: String,
    owner: { type: Schema.Types.ObjectId, ref: 'User' },
    subscription: subscriptionSchema,
    // Super admin controls: an inactive company cannot log in and its jobs are taken down;
    // paymentDue ends a free trial or promo plan and makes the company buy a paid plan.
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    paymentDue: Boolean,
    // The super admin picks which companies appear in "Companies Associated with Us" on the home and For Companies pages (only while active).
    showOnHome: { type: Boolean, default: false },
    // Extra job posts bought on top of the plan's own. They count in the plan period they were bought in.
    extraJobs: [{ _id: false, count: Number, price: Number, paidAt: Date, orderId: String, paymentId: String }]
  },
  { timestamps: true }
);

// ---------- Job ----------
const minScoreSchema = new Schema(
  { skill: { type: String, required: true }, score: { type: Number, min: 0, max: 100, required: true } },
  { _id: false }
);

const jobSchema = new Schema(
  {
    company: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
    postedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    skills: [{ type: String, trim: true }],
    ctcMin: { type: Number, min: 0 },
    ctcMax: { type: Number, min: 0 },
    location: { type: String, required: true },
    workMode: { type: String, enum: WORK_MODES, default: 'onsite' },
    experienceMin: { type: Number, default: 0 },
    experienceMax: { type: Number, default: 2 },
    openings: { type: Number, default: 1, min: 1 },
    deadline: Date,
    eligibility: String,
    hiringProcess: String, // legacy free text; selectionSteps replaces it
    employmentType: { type: String, enum: ['full-time', 'internship', 'contract', 'part-time'], default: 'full-time' },
    joining: String, // e.g. "Within 30 days"
    responsibilities: [String], // "What you'll do"
    requirements: [String], // "What we're looking for"
    perks: [String],
    selectionSteps: [String], // e.g. ["Java test", "Technical round", "HR round", "Offer"]
    // "Reject" ticked in the selection process: the poster can reject candidates. Older jobs (unset) allow it.
    rejectStep: { type: Boolean },
    // How candidates apply: 'direct' (one click), 'test' (skill test on minScores skills first), 'external' (company website).
    // No default on purpose: older jobs without it are read through applyModeOf().
    applyMode: { type: String, enum: ['direct', 'test', 'external'] },
    applyUrl: { type: String, trim: true },
    screening: { type: String, enum: ['none', 'minScore', 'test'], default: 'none' },
    minScores: [minScoreSchema],
    // 'Skill test first' jobs: questions picked from the bank, grouped by subject/topic/severity. One combined test per job.
    testBlocks: [{
      _id: false,
      subject: { type: Schema.Types.ObjectId, ref: 'Subject' },
      topic: { type: Schema.Types.ObjectId, ref: 'Topic' },
      difficulty: { type: String, enum: ['easy', 'medium', 'hard'] },
      questions: [{ type: Schema.Types.ObjectId, ref: 'Question' }]
    }],
    // Job test written by AI from the chosen skills (like skill tests). Made once when the job is saved; same questions for every applicant.
    aiTest: {
      skills: [String],
      level: { type: String, enum: ['mixed', 'easy', 'medium', 'hard'] },
      perSkill: Number,
      key: String, // skills + level + count: a change makes a new set of questions
      status: { type: String, enum: ['preparing', 'ready', 'failed'] },
      questions: [{ type: Schema.Types.ObjectId, ref: 'AiQuestion' }],
      preparedAt: Date,
      error: String
    },
    testCutoff: { type: Number, min: 0, max: 100 }, // pass mark (%) for the job test; below it is highlighted
    testMinutes: { type: Number, min: 1, max: 180 }, // countdown for the job test, set by the poster
    testAutoReject: { type: Boolean, default: false }, // applicants scoring below testCutoff are rejected on apply
    // New-job alert emails: alertsFrom = when the job first went live; 1 year plan candidates are emailed at once
    // (alertsEarlyAt), the other matching candidates 24 hours later (alertsLateAt). See utils/jobAlerts.js.
    alertsFrom: Date,
    alertsEarlyAt: Date,
    alertsLateAt: Date,
    // WhatsApp channel: when the super admin posted the job there, and when the daily email listed it. See utils/whatsapp.js.
    whatsappSharedAt: Date,
    whatsappMailedAt: Date,
    aiWrittenAt: Date, // first save that used AI writing on the job form
    plan: { type: String, enum: ['basic', 'standard', 'featured'], default: 'basic' }, // featured: 1 year company plan, shown first
    featuredUntil: Date, // when the company's 1 year plan ends; then the job goes back to basic (utils/featuredJobs.js)
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'closed'], default: 'pending' },
    pausedByAdmin: Boolean, // closed because the super admin made the company inactive; reopened when it is active again
    reviewNote: String,
    spamFlag: { type: Boolean, default: false },
    views: { type: Number, default: 0 }
  },
  { timestamps: true }
);
jobSchema.index({ title: 'text', description: 'text', skills: 'text' });
// A job going live (posted live, or approved by the super admin) starts its new-job alerts. Edits of a live job do not.
jobSchema.pre('save', function markAlerts(next) {
  if (this.status === 'approved' && !this.alertsFrom && (this.isNew || this.isModified('status'))) this.alertsFrom = new Date();
  next();
});

// ---------- Application ----------
const applicationSchema = new Schema(
  {
    job: { type: Schema.Types.ObjectId, ref: 'Job', required: true },
    candidate: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    company: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
    status: { type: String, enum: APP_STATUSES, default: 'applied' },
    stage: String, // the job's selection step the candidate is at (from job.selectionSteps)
    match: Number,
    scoresAtApply: [{ _id: false, skill: String, score: Number }],
    jobTest: { _id: false, attempt: { type: Schema.Types.ObjectId, ref: 'TestAttempt' }, score: Number, passed: Boolean, endReason: String },
    coverNote: String,
    interviewAt: Date,
    interviewNote: String,
    history: [{ _id: false, status: String, stage: String, at: { type: Date, default: Date.now }, by: { type: Schema.Types.ObjectId, ref: 'User' } }]
  },
  { timestamps: true }
);
applicationSchema.index({ job: 1, candidate: 1 }, { unique: true });

// ---------- Question bank ----------
const questionSchema = new Schema(
  {
    skill: { type: String, required: true, trim: true }, // the subject's name; tests are grouped by it
    topic: { type: String, trim: true }, // the topic's name
    subject: { type: Schema.Types.ObjectId, ref: 'Subject' },
    topicRef: { type: Schema.Types.ObjectId, ref: 'Topic' },
    // 'mcq' is the older name for 'single'. Candidate tests use single-answer questions only for now.
    type: { type: String, enum: ['mcq', 'single', 'multiple'], default: 'single' },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'easy' },
    text: { type: String, required: true },
    marks: { type: Number, default: 1, min: 1, max: 100 },
    options: {
      type: [String],
      validate: { validator: (v) => !v || v.length === 0 || (v.length >= 2 && v.length <= 6), message: 'A question needs 2 to 6 options' }
    },
    correctIndex: { type: Number, min: 0 }, // single answer
    correctIndexes: [Number], // multiple answer
    shuffle: { type: Boolean, default: true },
    explanation: String,
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    usage: { type: Number, default: 0 },
    // Chosen by the super admin: false keeps the question out of candidate skill tests (job tests can still use it).
    inSkillTest: { type: Boolean, default: true },
    // Set for a company's own questions: used only in that company's job tests, never in candidate skill tests.
    company: { type: Schema.Types.ObjectId, ref: 'Company' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

// ---------- Test attempt ----------
const testAttemptSchema = new Schema(
  {
    candidate: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    skill: { type: String, required: true }, // for a job test: the job title
    // Set for a practice test on one topic at one level; it does not change verified skill scores either.
    topic: String,
    level: { type: String, enum: ['easy', 'medium', 'hard'] },
    job: { type: Schema.Types.ObjectId, ref: 'Job' }, // set for a job's own test; it does not change verified skill scores
    questions: [{ type: Schema.Types.ObjectId, ref: 'Question' }],
    answers: [Number],
    correct: Number,
    score: Number,
    percentile: Number,
    durationSec: { type: Number, default: 1200 },
    startedAt: { type: Date, default: Date.now },
    submittedAt: Date,
    tabSwitches: { type: Number, default: 0 },
    // How the test ended. Job tests submit themselves when the candidate leaves full screen or switches tab.
    endReason: { type: String, enum: ['manual', 'time', 'tab-switch', 'fullscreen-exit'] },
    status: { type: String, enum: ['in_progress', 'submitted', 'expired'], default: 'in_progress' },
    topicBreakdown: [{ _id: false, topic: String, correct: Number, total: Number }]
  },
  { timestamps: true }
);

// ---------- Subject & Topic (question bank) ----------
const subjectSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    key: { type: String, required: true, unique: true }, // lower-case name
    description: { type: String, trim: true, maxlength: 500 },
    // Added by a company: waits for super admin approval before other job posters can use it.
    status: { type: String, enum: ['approved', 'pending', 'rejected'], default: 'approved' },
    company: { type: Schema.Types.ObjectId, ref: 'Company' }, // the requesting company; empty when added by the super admin
    reviewNote: { type: String, trim: true, maxlength: 300 },
    addedBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);
const topicSchema = new Schema(
  {
    subject: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    key: { type: String, required: true }, // lower-case name, unique within a subject
    severity: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
    description: { type: String, trim: true, maxlength: 500 },
    // Added by a company: waits for super admin approval before other job posters can use it.
    status: { type: String, enum: ['approved', 'pending', 'rejected'], default: 'approved' },
    company: { type: Schema.Types.ObjectId, ref: 'Company' }, // the requesting company; empty when added by the super admin
    reviewNote: { type: String, trim: true, maxlength: 300 },
    addedBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);
topicSchema.index({ subject: 1, key: 1 }, { unique: true });

// ---------- Notification ----------
// Shown under the bell icon; application status changes also go out by email.
const notificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true },
    text: String,
    link: String, // in-app path, e.g. /candidate/applications
    read: { type: Boolean, default: false }
  },
  { timestamps: true }
);
notificationSchema.index({ user: 1, createdAt: -1 });

// ---------- Role ----------
// Custom roles for employer team members or limited admins: a name plus the menus they may open.
const roleSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    key: { type: String, required: true, unique: true },
    base: { type: String, enum: ['employer', 'admin'], required: true },
    description: { type: String, trim: true, maxlength: 300 },
    menus: [{ type: String }],
    addedBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

// ---------- Plan ----------
// Subscription plans shown after sign-up. The super admin sets the prices (separately for candidates and companies).
const planSchema = new Schema(
  {
    key: { type: String, required: true, unique: true }, // trial | half | year
    name: { type: String, required: true, trim: true, maxlength: 40 },
    description: { type: String, trim: true, maxlength: 200 },
    days: { type: Number, required: true, min: 1, max: 3650 },
    candidatePrice: { type: Number, required: true, min: 0 },
    employerPrice: { type: Number, required: true, min: 0 },
    active: { type: Boolean, default: true },
    order: { type: Number, default: 0 }
  },
  { timestamps: true }
);

// Every plan chosen, for the super admin's list and revenue.
const subscriptionLogSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    company: { type: Schema.Types.ObjectId, ref: 'Company' },
    audience: { type: String, enum: ['candidate', 'employer'], required: true },
    plan: String, name: String, price: Number, days: Number,
    startedAt: Date, endsAt: Date,
    payment: { type: String, enum: ['free', 'skipped', 'paid'], default: 'skipped' },
    paymentRef: String, // Razorpay payment id
    promo: String // the promo code, when the plan came from one
  },
  { timestamps: true }
);
subscriptionLogSchema.index({ createdAt: -1 });

// ---------- Payment order ----------
// One Razorpay order per "Pay" click. Becomes 'paid' once the checkout signature is checked.
const paymentOrderSchema = new Schema(
  {
    orderId: { type: String, required: true, unique: true }, // Razorpay order id
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    company: { type: Schema.Types.ObjectId, ref: 'Company' },
    audience: { type: String, enum: ['candidate', 'employer'], required: true },
    kind: { type: String, enum: ['plan', 'jobs'], default: 'plan' }, // jobs: extra job posts for a company
    plan: String, name: String, days: Number,
    count: Number, // kind 'jobs': how many job posts
    amount: Number, // ₹ (Razorpay gets paise)
    status: { type: String, enum: ['created', 'paid'], default: 'created' },
    paymentId: String,
    paidAt: Date
  },
  { timestamps: true }
);

// ---------- Promo code ----------
// A code the super admin makes and emails to users. Applying it on the Plans page gives a free plan for `days`.
// Each candidate, and each company, can apply a code once.
const promoCodeSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    days: { type: Number, default: 90 },
    audience: { type: String, enum: ['all', 'candidate', 'employer'], default: 'all' },
    expiresAt: Date, // last moment the code can be applied (empty = no end)
    active: { type: Boolean, default: true },
    autoSend: { type: Boolean, default: false }, // emailed to each new user right after they verify their email (one code at a time)
    redemptions: { type: Number, default: 0 },
    emailed: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], select: false }, // who already got the email
    emailedCount: { type: Number, default: 0 },
    lastEmailedAt: Date,
    sendingSince: Date, // set while emails go out; cleared when done
    lastError: String,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

// ---------- Testimonial ----------
// Quotes shown in "What our users say" on the home page. The super admin writes them and decides which are shown.
const testimonialSchema = new Schema(
  {
    quote: { type: String, required: true, trim: true, maxlength: 400 },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    role: { type: String, trim: true, maxlength: 60 }, // e.g. Credit Analyst, HR Manager
    org: { type: String, trim: true, maxlength: 60 }, // company or city
    field: { type: String, trim: true, maxlength: 30 }, // e.g. Banking, IT, Hiring
    rating: { type: Number, min: 1, max: 5, default: 5 },
    visible: { type: Boolean, default: false },
    order: { type: Number, default: 0 }, // lower first
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
    source: { type: String, enum: ['admin', 'link'], default: 'admin' }, // 'link': sent by a user from a review share link
    link: { type: Schema.Types.ObjectId, ref: 'ReviewLink' }
  },
  { timestamps: true }
);

// A link the super admin shares (WhatsApp, email). Opening it shows a page where anyone gives stars and a comment.
// Each answer becomes a hidden testimonial that the super admin can show on the home page.
const reviewLinkSchema = new Schema(
  {
    token: { type: String, required: true, unique: true },
    label: { type: String, trim: true, maxlength: 80 }, // who it was made for, e.g. "Candidates Dec batch"
    active: { type: Boolean, default: true },
    submissions: { type: Number, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

// ---------- Resume file ----------
// One uploaded resume per candidate (PDF or Word, up to 2 MB), kept in the database so it survives redeploys.
const resumeFileSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    name: String,
    mime: String,
    size: Number,
    data: { type: Buffer, required: true }
  },
  { timestamps: true }
);

// ---------- Company business document ----------
// One business proof file per company (PDF, JPG or PNG, up to 5 MB), seen only by the company and super admins.
const companyDocSchema = new Schema(
  {
    company: { type: Schema.Types.ObjectId, ref: 'Company', required: true, unique: true },
    name: String,
    mime: String,
    size: Number,
    data: { type: Buffer, required: true }
  },
  { timestamps: true }
);

// ---------- Skill ----------
// Skills the super admin has verified; only these are offered in skill dropdowns.
const skillSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    key: { type: String, required: true, unique: true }, // lower-case name, so "sql" and "SQL" are one skill
    addedBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

// ---------- AI skill tests ----------
// The subjects and topics AI listed for skill tests (one document, _id 'skill-tests').
const aiCatalogSchema = new Schema({ _id: String, subjects: [{ _id: false, name: String, topics: [String] }], refreshedAt: Date });
// One test AI writes for one candidate: preparing > ready > used, or failed > reported.
const aiTestSchema = new Schema(
  {
    candidate: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    skill: { type: String, required: true },
    topic: { type: String, default: null },
    level: { type: String, default: null },
    status: { type: String, enum: ['preparing', 'ready', 'used', 'failed', 'reported'], required: true },
    questions: [{ type: Schema.Types.ObjectId, ref: 'AiQuestion' }],
    free: Boolean // AI was not set up: does not count towards the daily limit
  },
  { timestamps: true }
);
aiTestSchema.index({ candidate: 1, createdAt: -1 });
aiTestSchema.index({ candidate: 1 }, { name: 'one_preparing', unique: true, partialFilterExpression: { status: 'preparing' } });

// AI mock interview: open questions answered in the candidate's own words (typed or spoken), then marked by AI.
const mockInterviewSchema = new Schema(
  {
    candidate: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    skill: { type: String, required: true },
    level: { type: String, enum: ['easy', 'medium', 'hard'], required: true },
    status: { type: String, enum: ['in_progress', 'reviewing', 'completed', 'discarded'], default: 'in_progress' },
    questions: [{ _id: false, text: String, topic: String }],
    answers: [String],
    feedback: [{ _id: false, score: Number, feedback: String, strengths: String, improve: String, sampleAnswer: String }],
    score: { type: Number, default: null }, // 0-100
    summary: String,
    submittedAt: Date
  },
  { timestamps: true }
);
mockInterviewSchema.index({ candidate: 1, createdAt: -1 });

// AI Resume Builder + ATS Checker (paid and promo plans): one AI run. kind: check (an uploaded or pasted resume),
// tailor (a checked resume rewritten for a job) or build (made from the profile). resume is the structured resume,
// which the candidate can edit and print; ats is the score and report for it.
const resumeReviewSchema = new Schema(
  {
    candidate: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, enum: ['check', 'tailor', 'build'], required: true },
    status: { type: String, enum: ['done', 'deleted'], default: 'done' }, // deleted rows still count towards the daily limit
    source: { type: String, enum: ['profile', 'upload', 'text', 'builder', 'review'] },
    fileName: String,
    job: { type: Schema.Types.ObjectId, ref: 'Job' }, // when the target job is a TekTitans job
    jobTitle: String,
    jobText: String,
    parent: { type: Schema.Types.ObjectId, ref: 'ResumeReview' }, // the check a tailored resume came from
    resume: Schema.Types.Mixed,
    ats: Schema.Types.Mixed,
    changes: [String],
    notAdded: [String]
  },
  { timestamps: true }
);
resumeReviewSchema.index({ candidate: 1, createdAt: -1 });

// One PDF download of a Resume AI resume (counts toward the plan's monthly download limit).
const resumeDownloadSchema = new Schema(
  { candidate: { type: Schema.Types.ObjectId, ref: 'User', required: true }, review: { type: Schema.Types.ObjectId, ref: 'ResumeReview' } },
  { timestamps: true }
);
resumeDownloadSchema.index({ candidate: 1, createdAt: -1 });

// Coding practice (HackerRank-style): one AI-written problem; the candidate's code runs in their browser.
// Practice only: scores are not shown to employers.
const codingAttemptSchema = new Schema(
  {
    candidate: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    skill: { type: String, required: true },
    level: { type: String, enum: ['easy', 'medium', 'hard'], required: true },
    language: { type: String, enum: ['javascript', 'python', 'sql'], default: 'javascript' }, // last one used (sql for SQL problems)
    status: { type: String, enum: ['open', 'discarded'], default: 'open' }, // discarded rows still count towards the daily limit
    problem: Schema.Types.Mixed, // DSA: functionName, params, examples, tests; SQL (kind 'sql'): tables, tests with datasets. Expected outputs included.
    code: { javascript: String, python: String, sql: String },
    submissions: { type: Number, default: 0 },
    lastScore: { type: Number, default: null }, // 0-100, tests passed in the last submission
    bestScore: { type: Number, default: null },
    solved: { type: Boolean, default: false },
    lastResults: [Boolean],
    submittedAt: Date
  },
  { timestamps: true }
);
codingAttemptSchema.index({ candidate: 1, createdAt: -1 });

module.exports = {
  ROLES, APP_STATUSES, WORK_MODES,
  Skill: mongoose.model('Skill', skillSchema),
  Role: mongoose.model('Role', roleSchema),
  ResumeFile: mongoose.model('ResumeFile', resumeFileSchema),
  CompanyDoc: mongoose.model('CompanyDoc', companyDocSchema),
  Plan: mongoose.model('Plan', planSchema),
  SubscriptionLog: mongoose.model('SubscriptionLog', subscriptionLogSchema),
  PromoCode: mongoose.model('PromoCode', promoCodeSchema),
  Testimonial: mongoose.model('Testimonial', testimonialSchema),
  ReviewLink: mongoose.model('ReviewLink', reviewLinkSchema),
  PaymentOrder: mongoose.model('PaymentOrder', paymentOrderSchema),
  Notification: mongoose.model('Notification', notificationSchema),
  Subject: mongoose.model('Subject', subjectSchema),
  Topic: mongoose.model('Topic', topicSchema),
  User: mongoose.model('User', userSchema),
  Company: mongoose.model('Company', companySchema),
  Job: mongoose.model('Job', jobSchema),
  Application: mongoose.model('Application', applicationSchema, 'portal.applications'),
  Question: mongoose.model('Question', questionSchema),
  AiQuestion: mongoose.model('AiQuestion', questionSchema.clone()), // written by AI for one test; kept out of the question bank
  AiTest: mongoose.model('AiTest', aiTestSchema),
  AiCatalog: mongoose.model('AiCatalog', aiCatalogSchema),
  TestAttempt: mongoose.model('TestAttempt', testAttemptSchema),
  MockInterview: mongoose.model('MockInterview', mockInterviewSchema),
  ResumeReview: mongoose.model('ResumeReview', resumeReviewSchema),
  ResumeDownload: mongoose.model('ResumeDownload', resumeDownloadSchema),
  CodingAttempt: mongoose.model('CodingAttempt', codingAttemptSchema)
};
