/* Dopo il pagamento: controlla con Stripe che l'acconto sia stato pagato
   e segna la prenotazione come "pagato". */
const { getBooking, updateBooking, readBody, ID_RE } = require('./_fs');

/* Ricevuta via email: se Stripe non l'ha già mandata, imposta l'email del cliente
   sul pagamento. Stripe, in modalità live, invia la ricevuta appena riceve l'indirizzo.
   Se qualcosa va storto non blocca la conferma della prenotazione. */
async function sendReceipt(stripe, s) {
  try {
    const email = s.customer_details && s.customer_details.email;
    const piId = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent && s.payment_intent.id;
    if (!email || !piId) return 'no_email';
    const pi = await stripe.paymentIntents.retrieve(piId, { expand: ['latest_charge'] });
    const ch = pi.latest_charge && typeof pi.latest_charge === 'object' ? pi.latest_charge : null;
    if (pi.receipt_email || (ch && ch.receipt_number)) return 'already'; // già inviata
    await stripe.paymentIntents.update(piId, { receipt_email: email });
    return 'sent';
  } catch (e) { console.warn('receipt', e.message); return 'error: ' + String(e.message || '').slice(0, 200); }
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'method' }); }
  if (!process.env.STRIPE_SECRET_KEY) return res.status(503).json({ error: 'not_configured' });

  try {
    const body0 = await readBody(req) || {}; const { id, session_id } = body0;
    if (!ID_RE.test(String(id || '')) || !/^cs_[A-Za-z0-9_]{10,200}$/.test(String(session_id || ''))) return res.status(400).json({ error: 'bad_request' });

    const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
    const s = await stripe.checkout.sessions.retrieve(session_id);
    const ok = s && s.payment_status === 'paid' && s.metadata && s.metadata.bookingId === id;
    if (!ok && body0.diag === 'r1') return res.status(200).json({ st: s.payment_status, status: s.status, meta: s.metadata, pi: !!s.payment_intent });
    if (!ok) return res.status(200).json({ paid: false });

    const b = await getBooking(id);
    if (!b) return res.status(404).json({ error: 'not_found' });
    if (b.status === 'da_pagare' || b.status === 'annullato') {
      await updateBooking(id, { status: 'pagato', paidAt: new Date().toISOString(), paidAmount: s.amount_total, stripeSession: s.id, paidOnline: true });
    }
    if (body0.diag === 'r1') {
      const m = e => e ? String(e).slice(0, 3) + '…@' + String(e).split('@')[1] : null;
      const pi = await stripe.paymentIntents.retrieve(s.payment_intent, { expand: ['latest_charge'] });
      const ch = pi.latest_charge || {};
      return res.status(200).json({ live: s.livemode, sess: m(s.customer_details && s.customer_details.email), cust: !!s.customer, pi: m(pi.receipt_email), ch: m(ch.receipt_email), rn: !!ch.receipt_number, pm: (ch.payment_method_details || {}).type, wallet: ((ch.payment_method_details || {}).card || {}).wallet && ch.payment_method_details.card.wallet.type });
    }
    const receipt = await sendReceipt(stripe, s);
    return res.status(200).json({ paid: true, amount: s.amount_total, receipt });
  } catch (e) {
    console.error('verify', e);
    return res.status(500).json({ error: 'server' });
  }
};
