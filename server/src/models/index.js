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
    projectLink: String,
    resumeUrl: String,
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
    !!this.graduationYear, (this.skills || []).length > 0, !!this.projectLink,
    !!this.resumeUrl, (this.skillScores || []).length > 0
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
};

userSchema.methods.toSafeJSON = function () {
  const o = this.toObject();
  delete o.password;
  delete o.resetOtp;
  delete o.passwordChangedAt;
  o.profileCompleteness = this.profileCompleteness();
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
    about: String,
    type: { type: String, enum: ['startup', 'product', 'service', 'mnc', 'other'], default: 'other' },
    verification: { type: String, enum: ['pending', 'verified', 'rejected'], default: 'pending' },
    verificationNote: String,
    owner: { type: Schema.Types.ObjectId, ref: 'User' }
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
    // How candidates apply: 'direct' (one click), 'test' (skill test on minScores skills first), 'external' (company website).
    // No default on purpose: older jobs without it are read through applyModeOf().
    applyMode: { type: String, enum: ['direct', 'test', 'external'] },
    applyUrl: { type: String, trim: true },
    screening: { type: String, enum: ['none', 'minScore', 'test'], default: 'none' },
    minScores: [minScoreSchema],
    plan: { type: String, enum: ['basic', 'standard', 'featured'], default: 'basic' },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'closed'], default: 'pending' },
    reviewNote: String,
    spamFlag: { type: Boolean, default: false },
    views: { type: Number, default: 0 }
  },
  { timestamps: true }
);
jobSchema.index({ title: 'text', description: 'text', skills: 'text' });

// ---------- Application ----------
const applicationSchema = new Schema(
  {
    job: { type: Schema.Types.ObjectId, ref: 'Job', required: true },
    candidate: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    company: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
    status: { type: String, enum: APP_STATUSES, default: 'applied' },
    match: Number,
    scoresAtApply: [{ _id: false, skill: String, score: Number }],
    coverNote: String,
    interviewAt: Date,
    interviewNote: String,
    history: [{ _id: false, status: String, at: { type: Date, default: Date.now }, by: { type: Schema.Types.ObjectId, ref: 'User' } }]
  },
  { timestamps: true }
);
applicationSchema.index({ job: 1, candidate: 1 }, { unique: true });

// ---------- Question bank ----------
const questionSchema = new Schema(
  {
    skill: { type: String, required: true, trim: true },
    topic: { type: String, trim: true },
    type: { type: String, enum: ['mcq'], default: 'mcq' },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'easy' },
    text: { type: String, required: true },
    options: {
      type: [String],
      validate: { validator: (v) => Array.isArray(v) && v.length >= 2 && v.length <= 6, message: 'A question needs 2 to 6 options' }
    },
    correctIndex: { type: Number, required: true, min: 0 },
    explanation: String,
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    usage: { type: Number, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

// ---------- Test attempt ----------
const testAttemptSchema = new Schema(
  {
    candidate: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    skill: { type: String, required: true },
    questions: [{ type: Schema.Types.ObjectId, ref: 'Question' }],
    answers: [Number],
    correct: Number,
    score: Number,
    percentile: Number,
    durationSec: { type: Number, default: 900 },
    startedAt: { type: Date, default: Date.now },
    submittedAt: Date,
    tabSwitches: { type: Number, default: 0 },
    status: { type: String, enum: ['in_progress', 'submitted', 'expired'], default: 'in_progress' },
    topicBreakdown: [{ _id: false, topic: String, correct: Number, total: Number }]
  },
  { timestamps: true }
);

module.exports = {
  ROLES, APP_STATUSES, WORK_MODES,
  User: mongoose.model('User', userSchema),
  Company: mongoose.model('Company', companySchema),
  Job: mongoose.model('Job', jobSchema),
  Application: mongoose.model('Application', applicationSchema, 'portal.applications'),
  Question: mongoose.model('Question', questionSchema),
  TestAttempt: mongoose.model('TestAttempt', testAttemptSchema)
};
