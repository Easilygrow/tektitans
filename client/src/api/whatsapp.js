import { api } from './client';

// WhatsApp has no way to post to a channel from a website: copy the message, open the channel, and the person pastes it.
export const chatShareUrl = (message) => `https://wa.me/?text=${encodeURIComponent(message)}`;

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export const markShared = (ids, shared = true) => api('/admin/whatsapp/shared', { method: 'POST', body: { ids, shared } });

// Copies the message, opens the channel and marks the jobs as posted. Throws when the message could not be copied.
export async function postOnChannel({ message, ids, channel }) {
  if (!await copyText(message)) throw new Error('The message could not be copied. Select the text and copy it yourself.');
  const w = window.open(channel, '_blank');
  if (w) w.opener = null;
  await markShared(ids);
  return w ? 'Message copied. Paste it in your channel.' : 'Message copied. Open your channel and paste it.';
}
