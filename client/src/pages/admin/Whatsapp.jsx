import { useEffect, useState } from 'react';
import { useApi } from '../../api/hooks';
import { chatShareUrl, markShared, postOnChannel } from '../../api/whatsapp';
import { Empty, ErrorBox, Icon, Spinner, useToast } from '../../components/ui';
import ShareJob from '../../components/ShareJob';
import { date } from '../../utils';

// Super admin: post new jobs on the WhatsApp channel, all in one message or one by one.
export default function AdminWhatsapp() {
  const { data, loading, error, reload } = useApi('/admin/whatsapp');
  const toast = useToast();
  const [tab, setTab] = useState('waiting');
  const [text, setText] = useState('');
  const [share, setShare] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setText(data.digest.message); }, [data]);

  async function run(fn) {
    setBusy(true);
    try { toast(await fn()); reload(); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  }
  const mark = (j, shared) => run(async () => { await markShared([j._id], shared); return shared ? 'Marked as posted' : 'Moved back to Not posted'; });

  if (loading && !data) return <Spinner />;
  if (error && !data) return <ErrorBox error={error} onRetry={reload} />;

  const { digest, total } = data;
  const n = digest.ids.length;
  const items = data[tab];
  return (
    <>
      <div className="page-head">
        <div><h1 className="pw-h2">WhatsApp sharing</h1><p className="pw-support">New live jobs, ready to post on your WhatsApp channel. WhatsApp does not let websites post to a channel, so the button copies the message and opens your channel: paste it and send.</p></div>
        <a className="pw-btn pw-btn--secondary" href={data.channel} target="_blank" rel="noopener noreferrer"><Icon name="external" size={18} />Open channel</a>
      </div>

      {n > 0 && (
        <section className="pw-card wa-digest">
          <div>
            <h2 className="pw-h4" style={{ margin: 0 }}>Latest jobs in one message</h2>
            <p className="pw-support" style={{ margin: '4px 0 0' }}>{total > n ? `The newest ${n} of ${total} jobs. After you post this, the next ones appear here.` : `${n} ${n === 1 ? 'job' : 'jobs'} not posted yet.`} You can change the text before posting.</p>
          </div>
          <label className="sr-only" htmlFor="wa-digest">Message</label>
          <textarea id="wa-digest" className="textarea wa-text" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="row">
            <button className="pw-btn pw-btn--primary" disabled={busy || !text.trim()} onClick={() => run(() => postOnChannel({ message: text, ids: digest.ids, channel: data.channel }))}><Icon name="share" size={18} />{n === 1 ? 'Post to WhatsApp' : `Post all ${n} to WhatsApp`}</button>
            <a className="pw-btn pw-btn--secondary" href={chatShareUrl(text)} target="_blank" rel="noopener noreferrer"><Icon name="send" size={18} />Send to a chat or group</a>
          </div>
        </section>
      )}

      <section className="pw-card dt">
        <div className="tabs u-tabs" role="tablist" aria-label="Jobs">
          {[['waiting', 'Not posted', total], ['shared', 'Posted', data.shared.length]].map(([k, l, c]) => <button key={k} role="tab" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}<span className="u-tabs__n">{c}</span></button>)}
        </div>
        {!items.length ? <Empty title={tab === 'waiting' ? 'All live jobs are posted' : 'Nothing posted yet'} text={tab === 'waiting' ? 'A new job shows here as soon as it goes live.' : 'Jobs you post on the channel move here.'} /> : (
          <div className="table-wrap"><table className="table" style={{ minWidth: 720 }}>
            <thead><tr><th>Job</th><th>Company</th><th>{tab === 'waiting' ? 'Live since' : 'Posted on'}</th><th className="dt__actions">Actions</th></tr></thead>
            <tbody>{items.map((j) => (
              <tr key={j._id}>
                <td><div className="cell-title"><strong style={{ fontWeight: 500 }}>{j.title}</strong><span>{j.location}</span></div></td>
                <td>{j.company}</td>
                <td className="muted" style={{ whiteSpace: 'nowrap' }}>{date(tab === 'waiting' ? j.liveAt : j.sharedAt)}</td>
                <td className="dt__actions"><div className="row" style={{ flexWrap: 'nowrap', gap: 'var(--space-2)', justifyContent: 'flex-end' }}>
                  <button className={`pw-btn pw-btn--sm ${tab === 'waiting' ? 'pw-btn--primary' : 'pw-btn--secondary'}`} aria-label={`Share ${j.title} on WhatsApp`} onClick={() => setShare(j._id)}><Icon name="share" size={16} />{tab === 'waiting' ? 'Share' : 'Share again'}</button>
                  <button className="pw-btn pw-btn--ghost pw-btn--sm" disabled={busy} aria-label={`${tab === 'waiting' ? 'Mark as posted' : 'Move back'}: ${j.title}`} onClick={() => mark(j, tab === 'waiting')}>{tab === 'waiting' ? 'Mark as posted' : 'Move back'}</button>
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      {share && <ShareJob id={share} onClose={() => setShare(null)} onShared={() => { setShare(null); reload(); }} />}
    </>
  );
}
