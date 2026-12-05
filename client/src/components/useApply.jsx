import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../api/auth';
import { Icon, Modal, useToast } from './ui';

// Opens an external application link in a new tab. Only http(s) links are followed.
export function openExternal(url) {
  if (!/^https?:\/\//i.test(url || '')) return false;
  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
}

export const testRunUrl = (skill, jobId) => `/candidate/tests/run?skill=${encodeURIComponent(skill)}&applyJob=${encodeURIComponent(jobId)}`;
// The job's own test (questions picked by the employer).
export const jobTestRunUrl = (jobId) => `/candidate/tests/run?job=${encodeURIComponent(jobId)}&applyJob=${encodeURIComponent(jobId)}`;

// One Apply action for every place a job is shown, following the job's apply method:
//   direct   -> apply now
//   test     -> the server says which test is missing; confirm, then open it (the test applies on submit)
//   external -> open the company's own application page
// Returns { apply, busy, dialog }; render `dialog` once.
export function useApply(job, { onApplied } = {}) {
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [needsTest, setNeedsTest] = useState(null);
  const [needsResume, setNeedsResume] = useState(false);

  async function apply() {
    if (job.applyMode === 'external') {
      if (!openExternal(job.applyUrl)) toast('This job’s application link is not available', 'error');
      return;
    }
    if (!user) return nav('/login', { state: { from: `/jobs/${job._id}` } });
    if (user.role === 'candidate' && !user.subscription?.plan) return nav('/plans', { state: { from: `/jobs/${job._id}` } });
    if (user.role === 'candidate' && !user.resume?.name) return setNeedsResume(true);
    setBusy(true);
    try {
      await api(`/jobs/${job._id}/apply`, { method: 'POST', body: {} });
      toast(`Applied to ${job.title}`);
      onApplied?.();
    } catch (e) {
      if (e.details?.needsPlan) nav('/plans', { state: { from: `/jobs/${job._id}` } });
      else if (e.details?.needsResume) setNeedsResume(true);
      else if (e.details?.needsJobTest) setNeedsTest({ job: true, questions: e.details.questions });
      else if (e.details?.needsTest) setNeedsTest(e.details.needsTest);
      else if (e.status === 409) { onApplied?.(); toast(e.message); }
      else toast(e.message, 'error');
    } finally { setBusy(false); }
  }

  const isJobTest = typeof needsTest === 'object' && needsTest !== null;
  const asker = job.company?.name ? `${job.company.name} asks` : 'This employer asks';
  const dialog = needsTest && (
    <Modal title={isJobTest ? 'Job test required' : `${needsTest} test required`} onClose={() => setNeedsTest(null)}
      footer={<><button type="button" className="pw-btn pw-btn--secondary" onClick={() => setNeedsTest(null)}>Not now</button><button type="button" className="pw-btn pw-btn--primary" onClick={() => nav(isJobTest ? jobTestRunUrl(job._id) : testRunUrl(needsTest, job._id))}>Start test</button></>}>
      {isJobTest
        ? <p className="pw-support">{asker} candidates to take a <strong>{needsTest.questions}-question test</strong>{job.testMinutes ? ` (${job.testMinutes} min)` : ''} before applying to <strong>{job.title}</strong>. It runs in full screen, and leaving full screen or switching tabs submits it. You can take it only once.</p>
        : <p className="pw-support">{asker} candidates to take a short <strong>{needsTest}</strong> test before applying to <strong>{job.title}</strong>.</p>}
      <ul className="apply-steps">
        <li><Icon name="clock" size={18} />The test is timed and starts as soon as you click Start test.</li>
        <li><Icon name="shield" size={18} />{isJobTest ? 'Stay in full screen on the test tab: leaving it submits your test.' : 'Stay on the test tab: tab switches are recorded.'}</li>
        <li><Icon name="check" size={18} />When you submit, your application is sent automatically with your score.</li>
      </ul>
    </Modal>
  );

  const resumeDialog = needsResume && (
    <Modal title="Upload your resume to apply" onClose={() => setNeedsResume(false)}
      footer={<><button type="button" className="pw-btn pw-btn--secondary" onClick={() => setNeedsResume(false)}>Not now</button><button type="button" className="pw-btn pw-btn--primary" onClick={() => nav('/candidate/profile#resume')}><Icon name="upload" size={18} />Upload resume</button></>}>
      <p className="pw-support">Employers need your resume to review your application for <strong>{job.title}</strong>. Upload it once on your profile (PDF or Word, up to 2 MB) and then apply.</p>
    </Modal>
  );

  return { apply, busy, dialog: <>{dialog}{resumeDialog}</> };
}
