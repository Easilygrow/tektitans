import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import { useAuth } from '../api/auth';
import { Icon, Modal, useToast } from './ui';

const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

// Small toolbar glyphs not in the shared icon set.
const G = {
  undo: <path d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" />,
  redo: <path d="m15 14 5-5-5-5M20 9H9a5 5 0 0 0 0 10h3" />,
  ul: <><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></>,
  ol: <path d="M10 6h10M10 12h10M10 18h10M4 4h1v4M4 8h2M4 14.5a1.2 1.2 0 0 1 2 .9L4 18h2.2" />,
  left: <path d="M4 6h16M4 10h10M4 14h16M4 18h10" />,
  center: <path d="M4 6h16M7 10h10M4 14h16M7 18h10" />,
  right: <path d="M4 6h16M10 10h10M4 14h16M10 18h10" />,
  clear: <path d="M6 5h11M11 5l-3 14M5 19h6M15 14l5 5M20 14l-5 5" />
};
const Glyph = ({ name }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{G[name]}</svg>;

// Address field: chips plus a text box. Enter, comma or space adds the typed address.
// `locked`: chips can be removed but nothing typed in (To holds only the selected candidates).
function AddressField({ id, label, value, onChange, locked = false, placeholder }) {
  const [text, setText] = useState('');
  const add = (raw) => {
    const parts = raw.split(/[,;\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return;
    onChange([...new Set([...value, ...parts])]);
    setText('');
  };
  return (
    <div className="cm-row">
      {locked ? <span className="cm-label">{label}</span> : <label htmlFor={id} className="cm-label">{label}</label>}
      <div className="cm-chips" onClick={() => document.getElementById(id)?.focus()} aria-label={locked ? `${label}: ${value.join(', ')}` : undefined}>
        {value.map((e) => (
          <span key={e} className={`cm-chip ${EMAIL.test(e) ? '' : 'is-bad'}`} title={EMAIL.test(e) ? e : 'Not a valid email address'}>
            {e}
            <button type="button" aria-label={`Remove ${e}`} onClick={(ev) => { ev.stopPropagation(); onChange(value.filter((x) => x !== e)); }}><Icon name="close" size={12} /></button>
          </span>
        ))}
        {!locked && (
          <input id={id} value={text} placeholder={value.length ? '' : placeholder} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (['Enter', ',', ';', ' '].includes(e.key)) { e.preventDefault(); add(text); }
              else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
            }}
            onBlur={() => add(text)} />
        )}
      </div>
    </div>
  );
}

// Compose a message to the selected applicants. Each candidate gets their own copy.
export default function ComposeMessage({ apps, apiBase, fromName, jobTitle, onClose, onSent }) {
  const { user } = useAuth();
  const toast = useToast();
  const [to, setTo] = useState(() => apps.map((a) => a.candidate?.email).filter(Boolean));
  const [cc, setCc] = useState([]);
  const [bcc, setBcc] = useState([]);
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);
  const [subject, setSubject] = useState(jobTitle ? `Regarding your application for ${jobTitle}` : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const editor = useRef(null);

  useEffect(() => {
    if (editor.current && !editor.current.innerHTML) editor.current.innerHTML = `<div>Hi,</div><div><br></div><div><br></div><div>Regards,</div><div>${fromName.replace(/[&<>]/g, '')}</div>`;
  }, [fromName]);

  const exec = (cmd, arg) => { editor.current?.focus(); document.execCommand(cmd, false, arg); };
  const idsFor = () => apps.filter((a) => to.includes(a.candidate?.email)).map((a) => a._id);

  async function send() {
    setError('');
    const ids = idsFor();
    const bad = [...cc, ...bcc].find((e) => !EMAIL.test(e));
    const html = editor.current?.innerHTML || '';
    const text = editor.current?.innerText.trim() || '';
    if (!ids.length) return setError('Add at least one selected candidate in To.');
    if (bad) return setError(`"${bad}" is not a valid email address.`);
    if (!subject.trim()) return setError('Add a subject.');
    if (!text) return setError('Write a message.');
    setBusy(true);
    try {
      const r = await api(`${apiBase}/applications/message`, { method: 'POST', body: { ids, subject: subject.trim(), html, cc, bcc } });
      toast(r.failed?.length ? `Sent to ${r.sent}. Not sent: ${r.failed.join(', ')}` : `Message sent to ${r.sent} ${r.sent === 1 ? 'candidate' : 'candidates'}`, r.failed?.length ? 'error' : undefined);
      onSent?.();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  const tool = (name, cmd, label, arg) => (
    <button type="button" className="cm-tool" title={label} aria-label={label} onMouseDown={(e) => e.preventDefault()} onClick={() => exec(cmd, arg)}>
      {G[name] ? <Glyph name={name} /> : name}
    </button>
  );

  return (
    <Modal title="New message" onClose={onClose} width={860}>
      <div className="cm">
        <div className="cm-actions">
          <button type="button" className="pw-btn pw-btn--primary pw-btn--sm" onClick={send} disabled={busy}><Icon name="send" size={16} />{busy ? 'Sending…' : 'Send'}</button>
          <span className="pw-support" style={{ fontSize: 13 }}>{to.length} {to.length === 1 ? 'recipient' : 'recipients'} · each gets a separate email</span>
          <div className="cm-actions__end">
            {!showCc && <button type="button" className="cm-link" onClick={() => setShowCc(true)}>Cc</button>}
            {!showBcc && <button type="button" className="cm-link" onClick={() => setShowBcc(true)}>Bcc</button>}
            <button type="button" className="icon-btn" title="Discard" aria-label="Discard message" style={{ color: 'var(--danger)' }} onClick={onClose}><Icon name="trash" size={18} /></button>
          </div>
        </div>

        <div className="cm-fields">
          <div className="cm-row"><span className="cm-label">From</span><span className="cm-from">{fromName} via TekTitans <small>Replies go to {user?.email}</small></span></div>
          <AddressField id="cm-to" label="To" value={to} onChange={setTo} locked />
          {showCc && <AddressField id="cm-cc" label="Cc" value={cc} onChange={setCc} placeholder="Add email and press Enter" />}
          {showBcc && <AddressField id="cm-bcc" label="Bcc" value={bcc} onChange={setBcc} placeholder="Add email and press Enter" />}
          <div className="cm-row">
            <label htmlFor="cm-subject" className="cm-label">Subject</label>
            <input id="cm-subject" className="cm-subject" value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" />
          </div>
        </div>

        <div className="cm-toolbar" role="toolbar" aria-label="Formatting">
          {tool('undo', 'undo', 'Undo')}{tool('redo', 'redo', 'Redo')}
          <span className="cm-sep" />
          <button type="button" className="cm-tool" title="Bold" aria-label="Bold" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('bold')}><strong>B</strong></button>
          <button type="button" className="cm-tool" title="Italic" aria-label="Italic" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('italic')}><em style={{ fontFamily: 'Georgia, serif' }}>I</em></button>
          <button type="button" className="cm-tool" title="Underline" aria-label="Underline" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('underline')}><span style={{ textDecoration: 'underline' }}>U</span></button>
          <button type="button" className="cm-tool" title="Strikethrough" aria-label="Strikethrough" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('strikeThrough')}><span style={{ textDecoration: 'line-through' }}>S</span></button>
          <span className="cm-sep" />
          {tool('left', 'justifyLeft', 'Align left')}{tool('center', 'justifyCenter', 'Align centre')}{tool('right', 'justifyRight', 'Align right')}
          <span className="cm-sep" />
          {tool('ul', 'insertUnorderedList', 'Bulleted list')}{tool('ol', 'insertOrderedList', 'Numbered list')}
          <span className="cm-sep" />
          {tool('clear', 'removeFormat', 'Clear formatting')}
        </div>

        <div ref={editor} className="cm-editor" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Message"
          onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }} />

        {error && <p className="cm-error" role="alert"><Icon name="alert" size={16} />{error}</p>}
      </div>
    </Modal>
  );
}
