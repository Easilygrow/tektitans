import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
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
import JobSearch from './pages/public/JobSearch';
import JobDetail from './pages/public/JobDetail';
import Practice from './pages/public/Practice';
import Employers from './pages/public/Employers';

import CandidateDashboard from './pages/candidate/Dashboard';
import CandidateProfile from './pages/candidate/Profile';
import CandidateApplications from './pages/candidate/Applications';
import Tests from './pages/candidate/Tests';
import TestRunner from './pages/candidate/TestRunner';
import TestResult from './pages/candidate/TestResult';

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

const employerNav = [
  { to: '/employer', label: 'Dashboard', icon: 'home', end: true },
  { to: '/employer/jobs', label: 'Jobs', icon: 'briefcase' },
  { to: '/employer/jobs/new', label: 'Post a job', icon: 'plus' },
  { to: '/employer/candidates', label: 'Candidate search', icon: 'search' },
  { to: '/employer/company', label: 'Company profile', icon: 'building' }
];
const adminNav = [
  { to: '/admin', label: 'Dashboard', icon: 'chart', end: true },
  { to: '/admin/jobs', label: 'Job approvals', icon: 'briefcase' },
  { to: '/admin/companies', label: 'Employer verification', icon: 'shield' },
  { to: '/admin/users', label: 'Users', icon: 'users' },
  { to: '/admin/questions', label: 'Question bank', icon: 'list' }
];

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HelmetProvider>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route element={<PublicLayout />}>
              <Route path="/" element={<Landing />} />
              <Route path="/login" element={<Auth mode="login" />} />
              <Route path="/register" element={<Auth mode="register" />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/jobs" element={<JobSearch />} />
              <Route path="/jobs/:id" element={<JobDetail />} />
              <Route path="/practice" element={<Practice />} />
              <Route path="/employers" element={<Employers />} />
              <Route element={<RequireRole roles={['candidate']} />}>
                <Route path="/candidate" element={<CandidateDashboard />} />
                <Route path="/candidate/profile" element={<CandidateProfile />} />
                <Route path="/candidate/applications" element={<CandidateApplications />} />
                <Route path="/candidate/tests" element={<Tests />} />
                <Route path="/candidate/tests/result/:id" element={<TestResult />} />
              </Route>
            </Route>
            <Route element={<RequireRole roles={['candidate']} />}>
              <Route path="/candidate/tests/run" element={<TestRunner />} />
            </Route>
            <Route element={<RequireRole roles={['employer']} />}>
              <Route element={<PanelLayout items={employerNav} title="Employer" />}>
                <Route path="/employer" element={<EmployerDashboard />} />
                <Route path="/employer/jobs" element={<EmployerJobs />} />
                <Route path="/employer/jobs/new" element={<JobForm />} />
                <Route path="/employer/jobs/:id/edit" element={<JobForm />} />
                <Route path="/employer/jobs/:id/applicants" element={<Applicants />} />
                <Route path="/employer/candidates" element={<CandidateSearch />} />
                <Route path="/employer/company" element={<CompanyProfile />} />
              </Route>
            </Route>
            <Route element={<RequireRole roles={['superadmin']} />}>
              <Route element={<PanelLayout items={adminNav} dark title="Super admin" />}>
                <Route path="/admin" element={<AdminDashboard />} />
                <Route path="/admin/jobs" element={<AdminJobs />} />
                <Route path="/admin/companies" element={<AdminCompanies />} />
                <Route path="/admin/users" element={<AdminUsers />} />
                <Route path="/admin/questions" element={<QuestionBank />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
    </HelmetProvider>
  </React.StrictMode>
);
