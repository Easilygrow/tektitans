// Razorpay checkout: loads the script once, opens the payment window for a server order, and sends the signed answer
// to /subscription/verify. Resolves with the server's answer; rejects (quiet: true) when the person closes the window.
import { api } from './client';

export function loadCheckout() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true); s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export async function payOrder(order) {
  if (!(await loadCheckout())) throw new Error('Could not open the payment window. Check your internet connection and try again.');
  return new Promise((resolve, reject) => {
    const rzp = new window.Razorpay({
      key: order.keyId, order_id: order.orderId, amount: order.amount, currency: order.currency,
      name: 'TekTitans', description: order.plan, prefill: order.prefill, theme: { color: '#0f766e' },
      handler: async (resp) => {
        try { resolve(await api('/subscription/verify', { method: 'POST', body: resp })); } catch (e) { reject(e); }
      },
      modal: { ondismiss: () => reject(Object.assign(new Error('Payment cancelled. Nothing was charged.'), { quiet: true })) }
    });
    rzp.on('payment.failed', (r) => reject(new Error(r?.error?.description || 'Payment failed. No money was taken, or it will be refunded automatically.')));
    rzp.open();
  });
}
