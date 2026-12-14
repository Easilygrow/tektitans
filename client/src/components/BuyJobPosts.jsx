// "Buy more job posts": a company pays (Razorpay) for extra job posts in its current plan period.
import { useState } from 'react';
import { api } from '../api/client';
import { payOrder } from '../api/checkout';
import { rupees } from '../utils';
import { Modal, useToast } from './ui';

export default function BuyJobPosts({ quota, onDone, className = 'pw-btn pw-btn--primary pw-btn--sm' }) {
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  if (!quota?.active || !quota.payments) return null;
  const max = quota.maxPerOrder || 20;
  const n = Math.min(max, Math.max(1, Math.floor(Number(count)) || 1));

  async function buy() {
    setBusy(true);
    try {
      const order = await api('/subscription/jobs-order', { method: 'POST', body: { count: n } });
      const r = await payOrder(order);
      toast(`${r.extraJobs} job ${r.extraJobs === 1 ? 'post' : 'posts'} added. You can post ${r.quota.left} more.`);
      setOpen(false); onDone?.();
    } catch (e) { if (!e.quiet) toast(e.message, 'error'); else toast(e.message); } finally { setBusy(false); }
  }

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>Buy more job posts</button>
      {open && (
        <Modal title="Buy more job posts" onClose={() => !busy && setOpen(false)}
          footer={<><button className="pw-btn pw-btn--secondary" disabled={busy} onClick={() => setOpen(false)}>Cancel</button><button className="pw-btn pw-btn--primary" disabled={busy} onClick={buy}>{busy ? 'Opening payment…' : `Pay ${rupees(n * quota.price)}`}</button></>}>
          <p className="pw-support">Each extra job post costs {rupees(quota.price)}. Extra posts are added to your current plan and can be used until it ends.</p>
          <div className="field" style={{ maxWidth: 220 }}>
            <label htmlFor="buy-jobs">How many job posts?</label>
            <input id="buy-jobs" className="input" type="number" min="1" max={max} value={count} onChange={(e) => setCount(e.target.value)} />
          </div>
          <p className="pw-support" style={{ fontSize: 14 }}>Total: <strong>{rupees(n * quota.price)}</strong> for {n} job {n === 1 ? 'post' : 'posts'}. Secure payment by Razorpay.</p>
        </Modal>
      )}
    </>
  );
}
