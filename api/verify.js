/* Dopo il pagamento: controlla con Stripe che l'acconto sia stato pagato
   e segna la prenotazione come "pagato". */
const { getBooking, updateBooking, readBody, ID_RE } = require('./_fs');

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'method' }); }
  if (!process.env.STRIPE_SECRET_KEY) return res.status(503).json({ error: 'not_configured' });

  try {
    const { id, session_id } = await readBody(req);
    if (!ID_RE.test(String(id || '')) || !/^cs_[A-Za-z0-9_]{10,200}$/.test(String(session_id || ''))) return res.status(400).json({ error: 'bad_request' });

    const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
    const s = await stripe.checkout.sessions.retrieve(session_id);
    const ok = s && s.payment_status === 'paid' && s.metadata && s.metadata.bookingId === id;
    if (!ok) return res.status(200).json({ paid: false });

    const b = await getBooking(id);
    if (!b) return res.status(404).json({ error: 'not_found' });
    if (b.status === 'da_pagare' || b.status === 'annullato') {
      await updateBooking(id, { status: 'pagato', paidAt: new Date().toISOString(), paidAmount: s.amount_total, stripeSession: s.id, paidOnline: true });
    }
    return res.status(200).json({ paid: true, amount: s.amount_total });
  } catch (e) {
    console.error('verify', e);
    return res.status(500).json({ error: 'server' });
  }
};
