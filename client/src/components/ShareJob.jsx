import { useEffect, useState } from 'react';
import { useApi } from '../api/hooks';
import { chatShareUrl, postOnChannel } from '../api/whatsapp';
import { ErrorBox, Icon, Modal, Spinner, useToast } from './ui';
import { date } from '../utils';

// Super admin: the ready WhatsApp message for one live job. The text can be changed before it is sent.
export default function ShareJob({ id, onClose, onShared }) {
  const { data, loading, error, reload } = useApi(`/admin/whatsapp/jobs/${id}`);
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setText(data.job.message); }, [data]);

  async function post() {
    setBusy(true);
    try { toast(await postOnChannel({ message: text, ids: [id], channel: data.channel })); onShared(); }
    catch (e) { toast(e.message, 'error'); setBusy(false); }
  }

  return (
    <Modal title="Share on WhatsApp" onClose={onClose} footer={data && <>
      <a className="pw-btn pw-btn--secondary" href={chatShareUrl(text)} target="_blank" rel="noopener noreferrer"><Icon name="send" size={18} />Send to a chat or group</a>
      <button className="pw-btn pw-btn--primary" disabled={busy || !text.trim()} onClick={post}><Icon name="clipboard" size={18} />Copy and open channel</button>
    </>}>
      {error ? <ErrorBox error={error} onRetry={reload} /> : loading || !data ? <Spinner /> : (
        <div className="field">
          <label htmlFor="wa-job">Message</label>
          <textarea id="wa-job" className="textarea wa-text" value={text} onChange={(e) => setText(e.target.value)} />
          <span className="hint">{data.job.sharedAt ? `Already posted on ${date(data.job.sharedAt)}. ` : ''}The channel opens with the message copied: paste it and send.</span>
        </div>
      )}
    </Modal>
  );
}
