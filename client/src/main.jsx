import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import './styles/tokens.css';
import './styles/bundle.css';
import './styles/app.css';
import { AuthProvider } from './api/auth';
import { ToastProvider } from './components/ui';
import { PanelLayout, PublicLayout, RequireRole } from './components/Layouts';

import Landing from './pages/public/Landing';
import Auth from './pages/public/Auth';
import ForgotPassword from './pages/public/ForgotPassword';
import VerifyEmail from './pages/public/VerifyEmail';
import JobSearch from './pages/public/JobSearch';
import JobDetail from './pages/public/JobDetail';
import Practice from './pages/public/Practice';
import Employers from './pages/public/Employers';

import CandidateDashboard from './pages/candidate/Dashboard';
import CandidateProfile from './pages/candidate/Profile';
import CandidateApplications from './pages/candidate/Applications';
import SavedJobs from './pages/candidate/SavedJobs';
import Tests from './pages/candidate/Tests';
import TestTopics from './pages/candidate/TestTopics';
import TestRunner from './pages/candidate/TestRunner';
import TestResult from './pages/candidate/TestResult';
import MockInterview from './pages/candidate/MockInterview';
import ResumeAi, { ResumeReport } from './pages/candidate/ResumeAi';
import ProfileResume from './pages/candidate/ProfileResume';
import CodingProblem from './pages/candidate/Coding';

import EmployerDashboard from './pages/employer/Dashboard';
import EmployerJobs from './pages/employer/Jobs';
import JobForm from './pages/employer/JobForm';
import Applicants from './pages/employer/Applicants';
import CandidateSearch from './pages/employer/CandidateSearch';
import CompanyProfile from './pages/employer/Company';

import AdminDashboard from './pages/admin/Dashboard';
import AdminJobs from './pages/admin/Jobs';
import AdminCompanies from './pages/admin/Companies';
import AdminUsers from './pages/admin/Users';
import QuestionBank from './pages/admin/Questions';
import AdminSkills from './pages/admin/Skills';
import AdminSubjects from './pages/admin/Subjects';
import AdminTopics from './pages/admin/Topics';
import AdminRoles from './pages/admin/Roles';
import AdminPlans from './pages/admin/Plans';
import AdminWhatsapp from './pages/admin/Whatsapp';
import AdminTestimonials from './pages/admin/Testimonials';
import Team from './pages/employer/Team';
import Plans from './pages/public/Plans';
import About from './pages/info/About';
import Contact from './pages/info/Contact';
import Privacy from './pages/info/Privacy';
import Terms from './pages/info/Terms';
import Refund from './pages/info/Refund';
import NotFound from './pages/info/NotFound';
import Faq from './pages/info/Faq';
import Pricing from './pages/info/Pricing';
import Blog from './pages/info/Blog';
import BlogPost from './pages/info/BlogPost';
import Review from './pages/info/Review';
import Analytics from './analytics';

const employerNav = [
  { to: '/employer', label: 'Dashboard', icon: 'home', end: true, key: 'dashboard' },
  { to: '/employer/jobs', label: 'Jobs', icon: 'briefcase', key: 'jobs' },
  { to: '/employer/jobs/new', label: 'Post a job', icon: 'plus', key: 'post', hidden: true },
  { to: '/employer/candidates', label: 'Candidate search', icon: 'search', key: 'candidates' },
  { to: '/employer/users', label: 'Manage Users', icon: 'users', key: 'users' },
  { to: '/employer/company', label: 'Company profile', icon: 'building', key: 'company', hidden: true } // opened from the top-right menu
];
const adminNav = [
  { to: '/admin', label: 'Dashboard', icon: 'chart', end: true, key: 'dashboard' },
  { to: '/admin/jobs', label: 'Job approvals', icon: 'briefcase', key: 'jobs' },
  { to: '/admin/whatsapp', label: 'WhatsApp sharing', icon: 'share', key: 'jobs' },
  { to: '/admin/companies', label: 'Employer verification', icon: 'shield', key: 'companies' },
  { to: '/admin/skills', label: 'Verified skills', icon: 'badge', key: 'skills' },
  { to: '/admin/plans', label: 'Plans & pricing', icon: 'rupee', key: 'plans' },
  { to: '/admin/testimonials', label: 'Testimonials', icon: 'message', key: 'testimonials' },
  { to: '/admin/users', label: 'Manage Users', icon: 'users', key: 'users', group: 'Users' },
  { to: '/admin/roles', label: 'Roles', icon: 'key', key: 'roles', ownerOnly: true, group: 'Users' }
];

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HelmetProvider>
    <BrowserRouter>
      <Analytics />
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route element={<PublicLayout />}>
              <Route path="/" element={<Landing />} />
              <Route path="/login" element={<Auth mode="login" />} />
              <Route path="/register" element={<Auth mode="register" />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/verify-email" element={<VerifyEmail />} />
              <Route path="/jobs" element={<JobSearch />} />
              <Route path="/jobs/:id" element={<JobDetail />} />
              <Route path="/practice" element={<Practice />} />
              <Route path="/employers" element={<Employers />} />
              <Route path="/about" element={<About />} />
              <Route path="/contact" element={<Contact />} />
              <Route path="/review/:token" element={<Review />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/refund-policy" element={<Refund />} />
              <Route path="/faq" element={<Faq />} />
              <Route path="/pricing" element={<Pricing />} />
              <Route path="/blog" element={<Blog />} />
              <Route path="/blog/:slug" element={<BlogPost />} />
              <Route element={<RequireRole roles={['candidate', 'employer']} planFree />}>
                <Route path="/plans" element={<Plans />} />
              </Route>
              {/* Profile opens before a plan is chosen: new sign-ups complete it first (see homeFor). */}
              <Route element={<RequireRole roles={['candidate']} planFree />}>
                <Route path="/candidate/profile" element={<CandidateProfile />} />
              </Route>
              <Route element={<RequireRole roles={['candidate']} />}>
                <Route path="/candidate" element={<CandidateDashboard />} />
                <Route path="/candidate/applications" element={<CandidateApplications />} />
                <Route path="/candidate/saved" element={<SavedJobs />} />
                <Route path="/candidate/tests" element={<Tests />} />
                <Route path="/candidate/tests/topics" element={<TestTopics />} />
                <Route path="/candidate/tests/result/:id" element={<TestResult />} />
                <Route path="/candidate/interviews/:id" element={<MockInterview />} />
                <Route path="/candidate/resume" element={<ResumeAi />} />
                <Route path="/candidate/resume-builder" element={<ProfileResume />} />
                <Route path="/candidate/coding/:id" element={<CodingProblem />} />
                <Route path="/candidate/resume/:id" element={<ResumeReport />} />
              </Route>
            </Route>
            <Route element={<RequireRole roles={['candidate']} />}>
              <Route path="/candidate/tests/run" element={<TestRunner />} />
            </Route>
            <Route element={<RequireRole roles={['employer']} planFree />}>
              <Route element={<PanelLayout items={employerNav} title="Employer" />}>
                <Route path="/employer/company" element={<CompanyProfile />} />
              </Route>
            </Route>
            <Route element={<RequireRole roles={['employer']} />}>
              <Route element={<PanelLayout items={employerNav} title="Employer" />}>
                <Route path="/employer" element={<EmployerDashboard />} />
                <Route path="/employer/jobs" element={<EmployerJobs />} />
                <Route path="/employer/jobs/new" element={<JobForm />} />
                <Route path="/employer/jobs/:id/edit" element={<JobForm />} />
                <Route path="/employer/jobs/:id/applicants" element={<Applicants />} />
                <Route path="/employer/candidates" element={<CandidateSearch />} />
                <Route path="/employer/users" element={<Team />} />
                <Route path="/employer/subjects" element={<AdminSubjects mode="employer" />} />
                <Route path="/employer/topics" element={<AdminTopics mode="employer" />} />
                <Route path="/employer/questions" element={<QuestionBank mode="employer" />} />
              </Route>
            </Route>
            <Route element={<RequireRole roles={['superadmin']} />}>
              <Route element={<PanelLayout items={adminNav} dark title="Super admin" />}>
                <Route path="/admin" element={<AdminDashboard />} />
                <Route path="/admin/jobs" element={<AdminJobs />} />
                <Route path="/admin/jobs/new" element={<JobForm admin />} />
                <Route path="/admin/jobs/:id/applicants" element={<Applicants admin />} />
                <Route path="/admin/whatsapp" element={<AdminWhatsapp />} />
                <Route path="/admin/companies" element={<AdminCompanies />} />
                <Route path="/admin/users" element={<AdminUsers />} />
                <Route path="/admin/questions" element={<QuestionBank />} />
                <Route path="/admin/skills" element={<AdminSkills />} />
                <Route path="/admin/roles" element={<AdminRoles />} />
                <Route path="/admin/plans" element={<AdminPlans />} />
                <Route path="/admin/testimonials" element={<AdminTestimonials />} />
                <Route path="/admin/subjects" element={<AdminSubjects />} />
                <Route path="/admin/topics" element={<AdminTopics />} />
              </Route>
            </Route>
            <Route element={<PublicLayout />}><Route path="*" element={<NotFound />} /></Route>
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
    </HelmetProvider>
  </React.StrictMode>
);
