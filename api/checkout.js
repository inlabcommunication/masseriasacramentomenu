/* Crea il pagamento Stripe dell'acconto di una prenotazione.
   L'importo viene letto dalla prenotazione salvata, non dal browser. */
const { getBooking, updateBooking, siteUrl, readBody, ID_RE } = require('./_fs');

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'method' }); }
  if (!process.env.STRIPE_SECRET_KEY) return res.status(503).json({ error: 'not_configured' });

  try {
    const { id } = await readBody(req);
    if (!ID_RE.test(String(id || ''))) return res.status(400).json({ error: 'bad_id' });
    const b = await getBooking(id);
    if (!b) return res.status(404).json({ error: 'not_found' });
    if (b.status === 'pagato' || b.status === 'saldato') return res.status(409).json({ error: 'already_paid' });
    if (b.status !== 'da_pagare') return res.status(409).json({ error: 'not_payable', message: 'Questa prenotazione non è più attiva. Chiama la masseria.' });

    const amount = Math.round(Number(b.deposit));
    if (!Number.isFinite(amount) || amount < 50 || amount > 1000000) return res.status(400).json({ error: 'bad_amount', message: 'Importo dell\'acconto non valido. Chiama la masseria.' });

    const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
    const base = siteUrl(req);
    const persone = (Number(b.adults) || 0) + (Number(b.kids) || 0);
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      locale: 'it',
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'eur',
          unit_amount: amount,
          product_data: {
            name: `Acconto · ${b.eventTitle || 'Festa in masseria'}`,
            description: `${b.nome || ''} · ${persone} ${persone === 1 ? 'persona' : 'persone'} · Masseria Sacramento`.slice(0, 300),
          },
        },
      }],
      // cliente Stripe vero (non "ospite"): così Stripe gli manda la ricevuta via email
      customer_creation: 'always',
      client_reference_id: id,
      metadata: { bookingId: id, eventId: String(b.eventId || '') },
      payment_intent_data: { metadata: { bookingId: id }, description: `Acconto ${b.eventTitle || ''} - ${b.nome || ''}`.slice(0, 300) },
      success_url: `${base}/p/${id}?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}/p/${id}`,
    });
    try { await updateBooking(id, { lastSession: session.id }); } catch (e) { console.warn('lastSession', e.message); }
    return res.status(200).json({ url: session.url });
  } catch (e) {
    console.error('checkout', e);
    return res.status(500).json({ error: 'server' });
  }
};
