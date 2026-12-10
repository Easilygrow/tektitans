// Deploy check: can the server create a Razorpay order with the keys in server/.env?
// Run from server/: node scripts/payment-check.js   (makes a ₹1 test order that is never paid; prints no keys)
require('dotenv').config();
const razorpay = require('../src/utils/razorpay');

(async () => {
  if (!razorpay.paymentsEnabled()) { console.log('Payment check skipped: Razorpay keys are not set.'); return; }
  const id = razorpay.keyId();
  console.log(`Razorpay mode: ${razorpay.testMode() ? 'test' : 'live'} (key id ends …${id.slice(-4)}, ${id.length} chars)`);
  const t = Date.now();
  const order = await razorpay.createOrder({ amount: 100, receipt: `check_${Date.now().toString(36)}`, notes: { purpose: 'deploy check' } });
  console.log(`Payment check OK in ${((Date.now() - t) / 1000).toFixed(1)}s: order ${order.id} created (not paid).`);
})().catch((e) => { console.log(`Payment check FAILED: ${e.name === 'TimeoutError' ? 'no answer from api.razorpay.com in 15s' : e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ''}`); process.exitCode = 1; });
