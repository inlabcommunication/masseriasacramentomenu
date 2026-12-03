/* Crea la sessione Stripe Checkout per l'ACCONTO.
   L'importo lo calcola il server dalla configurazione della festa:
   il browser invia solo quale festa e quante persone. */
const Stripe = require('stripe');
const { loadConfig, toInt } = require('./_config');

const clip = (s, n) => String(s == null ? '' : s).slice(0, n);

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Metodo non consentito' });
  if (!process.env.STRIPE_SECRET_KEY) return res.status(503).json({ error: 'Pagamento online non configurato' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const adults = toInt(body.adults, 0, 50);
  const kids = toInt(body.kids, 0, 50);
  const kidsFree = toInt(body.kidsFree, 0, 50);
  const bid = clip(body.bid, 80);
  if (adults < 1) return res.status(400).json({ error: 'Serve almeno un adulto' });
  if (!bid) return res.status(400).json({ error: 'Prenotazione mancante' });

  let cfg;
  try { cfg = await loadConfig(); }
  catch (e) { console.error(e); return res.status(503).json({ error: 'Configurazione non disponibile, riprova tra poco' }); }

  const ev = (cfg.events || []).find(e => e && e.id === body.eventId);
  if (!ev) return res.status(400).json({ error: 'Festa non trovata' });

  const depA = toInt(ev.depositAdult, 0, 100000);
  const depC = toInt(ev.depositChild, 0, 100000);
  const total = adults * toInt(ev.priceAdult, 0, 1000000) + kids * toInt(ev.priceChild, 0, 1000000);

  const lineItems = [];
  if (depA > 0) lineItems.push({
    quantity: adults,
    price_data: { currency: 'eur', unit_amount: depA, product_data: { name: `Acconto adulto · ${clip(ev.title, 80)}` } },
  });
  if (kids > 0 && depC > 0) lineItems.push({
    quantity: kids,
    price_data: { currency: 'eur', unit_amount: depC, product_data: { name: `Acconto bambino · ${clip(ev.title, 80)}` } },
  });
  if (!lineItems.length) return res.status(400).json({ error: 'Nessun acconto da pagare per questa festa' });

  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const origin = `https://${host}`;

  try {
    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: lineItems,
      success_url: `${origin}/grazie?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/#prenota`,
      client_reference_id: bid,
      locale: 'it',
      metadata: {
        bid,
        eventId: clip(ev.id, 40),
        eventTitle: clip(ev.title, 100),
        nome: clip(body.nome, 60),
        cognome: clip(body.cognome, 60),
        tel: clip(body.tel, 30),
        adults: String(adults),
        kids: String(kids),
        kidsFree: String(kidsFree),
        total: String(total),
      },
    });
    res.status(200).json({ url: session.url });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Errore nella creazione del pagamento' });
  }
};
