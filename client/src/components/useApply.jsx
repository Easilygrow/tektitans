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

  async function apply() {
    if (job.applyMode === 'external') {
      if (!openExternal(job.applyUrl)) toast('This job’s application link is not available', 'error');
      return;
    }
    if (!user) return nav('/login', { state: { from: `/jobs/${job._id}` } });
    setBusy(true);
    try {
      await api(`/jobs/${job._id}/apply`, { method: 'POST', body: {} });
      toast(`Applied to ${job.title}`);
      onApplied?.();
    } catch (e) {
      if (e.details?.needsTest) setNeedsTest(e.details.needsTest);
      else if (e.status === 409) { onApplied?.(); toast(e.message); }
      else toast(e.message, 'error');
    } finally { setBusy(false); }
  }

  const dialog = needsTest && (
    <Modal title={`${needsTest} test required`} onClose={() => setNeedsTest(null)}
      footer={<><button type="button" className="pw-btn pw-btn--secondary" onClick={() => setNeedsTest(null)}>Not now</button><button type="button" className="pw-btn pw-btn--primary" onClick={() => nav(testRunUrl(needsTest, job._id))}>Start test</button></>}>
      <p className="pw-support">{job.company?.name ? `${job.company.name} asks` : 'This employer asks'} candidates to take a short <strong>{needsTest}</strong> test before applying to <strong>{job.title}</strong>.</p>
      <ul className="apply-steps">
        <li><Icon name="clock" size={18} />The test is timed and starts as soon as you click Start test.</li>
        <li><Icon name="shield" size={18} />Stay on the test tab: tab switches are recorded.</li>
        <li><Icon name="check" size={18} />When you submit, your application is sent automatically with your score.</li>
      </ul>
    </Modal>
  );

  return { apply, busy, dialog };
}
