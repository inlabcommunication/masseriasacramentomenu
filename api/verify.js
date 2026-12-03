/* Verifica con Stripe che l'acconto sia stato davvero pagato.
   La pagina /grazie segna la prenotazione come "acconto versato"
   solo se questa verifica risponde paid = true. */
const Stripe = require('stripe');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Metodo non consentito' });
  if (!process.env.STRIPE_SECRET_KEY) return res.status(503).json({ error: 'Pagamento online non configurato' });

  const sid = String(req.query.session_id || '');
  if (!/^cs_[A-Za-z0-9_]+$/.test(sid)) return res.status(400).json({ error: 'Sessione non valida' });

  try {
    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
    const s = await stripe.checkout.sessions.retrieve(sid);
    const m = s.metadata || {};
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      paid: s.payment_status === 'paid',
      deposit: s.amount_total || 0,
      bid: m.bid || s.client_reference_id || '',
      eventId: m.eventId || '',
      eventTitle: m.eventTitle || '',
      nome: m.nome || '', cognome: m.cognome || '', tel: m.tel || '',
      adults: +m.adults || 0, kids: +m.kids || 0, kidsFree: +m.kidsFree || 0,
      total: +m.total || 0,
    });
  } catch (err) {
    console.error(err);
    res.status(404).json({ error: 'Pagamento non trovato' });
  }
};
