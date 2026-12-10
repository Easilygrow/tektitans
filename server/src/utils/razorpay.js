// Razorpay (online payments) through its REST API: create an order, then check the signature
// the checkout returns. Keys come from RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET in server/.env.
// Without keys, payments are off and paid plans start without payment (as before).
const crypto = require('crypto');

const keyId = () => (process.env.RAZORPAY_KEY_ID || '').trim();
const keySecret = () => (process.env.RAZORPAY_KEY_SECRET || '').trim();
const paymentsEnabled = () => !!(keyId() && keySecret());
const testMode = () => keyId().startsWith('rzp_test_');

async function createOrder({ amount, receipt, notes }) {
  const auth = Buffer.from(`${keyId()}:${keySecret()}`).toString('base64');
  const r = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount, currency: 'INR', receipt, notes }),
    signal: AbortSignal.timeout(15000)
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data.error && data.error.description) || `Razorpay error ${r.status}`);
  return data; // { id, amount, currency, ... }
}

// The checkout's signature is HMAC-SHA256 of "order_id|payment_id" with the key secret.
function validSignature(orderId, paymentId, signature) {
  if (!orderId || !paymentId || !signature) return false;
  const expected = crypto.createHmac('sha256', keySecret()).update(`${orderId}|${paymentId}`).digest('hex');
  const a = Buffer.from(expected); const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { keyId, paymentsEnabled, testMode, createOrder, validSignature };
