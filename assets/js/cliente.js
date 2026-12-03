/* Pagina del cliente: riepilogo, menù e pagamento dell'acconto. */
import { getDoc, COLL } from './db.js';
import { loadCfg, eur, esc, menuHtml, people, telHref } from './feste.js';
import { lights, snow } from './decor.js';

const $ = id => document.getElementById(id);
const show = id => { ['st-loading', 'st-missing', 'st-view'].forEach(x => $(x).classList.toggle('hidden', x !== id)); };

lights($('lights'));

const params = new URLSearchParams(location.search);
const id = (location.pathname.match(/^\/p\/([A-Za-z0-9]+)\/?$/) || [])[1] || params.get('id') || '';
let booking = null, cfg = null;

init().catch(err => { console.error(err); missing('Non riusciamo ad aprire la prenotazione in questo momento. Riprova tra poco oppure chiamaci.'); });

async function init() {
  if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return missing();
  [booking, cfg] = await Promise.all([getDoc(`${COLL}/${id}`), loadCfg()]);
  setContacts();
  if (!booking) return missing();
  if (booking.status === 'annullato') return missing('Questa prenotazione è stata annullata. Per informazioni chiama la masseria.');

  // ritorno da Stripe: conferma il pagamento con il server
  const sessionId = params.get('session_id');
  if (sessionId && booking.status === 'da_pagare') {
    try {
      const r = await fetch('/api/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, session_id: sessionId }) });
      const d = await r.json().catch(() => ({}));
      if (d.paid) { booking.status = 'pagato'; booking.paidAmount = d.amount; }
    } catch (e) { console.warn(e); }
  }
  if (sessionId) history.replaceState(null, '', location.pathname);
  render();
}

function missing(txt) {
  if (txt) $('missing-txt').textContent = txt;
  show('st-missing');
}

function setContacts() {
  const phone = (cfg && cfg.contactPhone) || '328 143 3143';
  document.querySelectorAll('[data-phone]').forEach(a => { a.href = telHref(phone); if (a.id === 'f-phone') a.textContent = phone; });
  if (cfg && cfg.address) $('f-address').textContent = cfg.address;
}

function render() {
  const b = booking;
  const ev = cfg.events.find(e => e.id === b.eventId) || {};
  const title = b.eventTitle || ev.title || 'Festa in masseria';
  const sub = b.eventSub || ev.sub || '';
  const label = String(b.eventLabel || ev.label || '').toLowerCase();
  const [day, ...rest] = sub.split('·').map(s => s.trim());
  const childLabel = cfg.childLabel || 'Menù baby';

  document.title = `${title} · ${b.nome || ''} · Masseria Sacramento`;
  $('v-name').textContent = String(b.nome || '').trim().split(/\s+/)[0] || 'ciao';
  $('v-lead').textContent = /^[aeiou]/i.test(title) ? "stai prenotando l'" : 'stai prenotando il';
  $('v-title').innerHTML = esc(title).replace(/ di (.+)$/, ' di <em>$1</em>');
  $('v-when').textContent = [day && label ? `${day} ${label}` : (day || label), ...rest].filter(Boolean).join(' · ');

  const adults = Number(b.adults) || 0, kids = Number(b.kids) || 0;
  $('v-count').textContent = adults + kids;
  $('v-people').textContent = people(b, childLabel);
  let rows = '';
  if (adults) rows += `<div class="row"><span>${adults} × Adulti · ${eur(b.priceAdult)}</span><span>${eur(adults * (b.priceAdult || 0))}</span></div>`;
  if (kids) rows += `<div class="row"><span>${kids} × ${esc(childLabel)} · ${eur(b.priceChild)}</span><span>${eur(kids * (b.priceChild || 0))}</span></div>`;
  rows += `<div class="row row--tot"><span>Totale</span><span>${eur(b.total)}</span></div>`;
  $('v-rows').innerHTML = rows;
  if (b.noteCliente) { $('v-note').textContent = b.noteCliente; $('v-note').classList.remove('hidden'); }

  const balance = Math.max(0, (Number(b.total) || 0) - (Number(b.deposit) || 0));
  const paid = b.status === 'pagato' || b.status === 'saldato';
  $('v-deposit').textContent = eur(b.deposit);
  $('pb-amt').textContent = eur(b.deposit);
  $('v-rest').textContent = balance ? `Il resto, ${eur(balance)}, lo saldi in masseria il giorno della festa.` : 'Con l\'acconto hai già pagato tutto.';
  $('pay-btn').textContent = `Paga l'acconto di ${eur(b.deposit)}`;
  $('v-terms').textContent = cfg.depositTerms || '';

  $('pay-box').classList.toggle('hidden', paid);
  $('again').classList.toggle('hidden', paid);
  $('done-box').classList.toggle('hidden', !paid);
  if (paid) {
    $('v-done').textContent = b.status === 'saldato'
      ? 'La tua prenotazione è saldata. Grazie e buone feste!'
      : `Abbiamo ricevuto il tuo acconto di ${eur(b.paidAmount || b.deposit)}. ${balance ? `Il giorno della festa salderai ${eur(balance)}. ` : ''}Ti aspettiamo!`;
  }

  $('v-menu').innerHTML = `<div class="menu-card__kicker">Masseria Sacramento</div>
    <div class="menu-card__title">${esc(title)}</div>
    <div class="menu-card__date">${esc($('v-when').textContent)}</div>
    ${ev.menu ? menuHtml(ev) : '<div class="menu-notes"><p>Il menù sarà pubblicato a breve.</p></div>'}`;

  show('st-view');
  snow($('snow'));
  if (!paid) bindPay();
}

function bindPay() {
  document.querySelectorAll('#pay-btn, [data-pay]').forEach(btn => btn.addEventListener('click', pay));
  const bar = $('paybar');
  bar.classList.remove('hidden');
  if ('IntersectionObserver' in window) {
    let payVisible = true, againVisible = false;
    const upd = () => bar.classList.toggle('show', !payVisible && !againVisible);
    new IntersectionObserver(([e]) => { payVisible = e.isIntersecting || e.boundingClientRect.top > window.innerHeight; upd(); }).observe($('pay-box'));
    new IntersectionObserver(([e]) => { againVisible = e.isIntersecting; upd(); }).observe($('again'));
  }
}

let paying = false;
async function pay() {
  if (paying) return;
  paying = true;
  const btns = document.querySelectorAll('#pay-btn, [data-pay]');
  btns.forEach(b => { b.disabled = true; b.dataset.txt = b.textContent; b.innerHTML = '<span class="spinner"></span> Attendi…'; });
  const err = $('pay-err'); err.classList.add('hidden');
  try {
    const r = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.url) { location.href = d.url; return; }
    if (d.error === 'already_paid') { location.reload(); return; }
    const phone = (cfg && cfg.contactPhone) || '328 143 3143';
    throw new Error(d.error === 'not_configured'
      ? `Il pagamento online non è ancora attivo. Per confermare il tavolo chiama la masseria al ${phone}.`
      : (d.message || `Non è stato possibile avviare il pagamento. Riprova oppure chiama la masseria al ${phone}.`));
  } catch (e) {
    err.textContent = e.message || 'Errore di connessione. Riprova.';
    err.classList.remove('hidden');
    $('pay-box').scrollIntoView({ behavior: 'smooth', block: 'center' });
    btns.forEach(b => { b.disabled = false; b.textContent = b.dataset.txt; });
    paying = false;
  }
}
