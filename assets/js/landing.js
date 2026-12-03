/* ═══════════════════════════════════════════════
   landing.js — Prenotazione con acconto · Natale e Capodanno
   Masseria Sacramento
═══════════════════════════════════════════════ */
import { MS, calcBooking } from './storage.js';
import { initPixel, trackEvent } from './pixel.js';

const state = { event: null, adults: 2, kids: 0, kidsFree: 0 };
let cfg = {};
let remaining = {};   // posti residui per festa: { eventId: n }

const $ = id => document.getElementById(id);
const eur = c => '€ ' + ((Number(c) || 0) / 100).toFixed(2).replace('.', ',').replace(',00', '');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICONS = { natale: '🎄', silvestro: '🥂', capodanno: '🎆', stefano: '🍷' };
const icon = ev => ICONS[ev.key] || '✨';
// Simbolo natalizio per ogni festa
const SYMBOLS = {
  natale: '<svg viewBox="0 0 32 40"><path d="M16 4l4 6h-2.5l5 7H20l6 8h-4l6 8H4l6-8H6l6-8H9.5l5-7H12z" fill="#1F3A2C"/><rect x="14" y="33" width="4" height="5" fill="#7A5230"/><path d="M16 0l1.2 2.6 2.8.3-2.1 1.9.6 2.8L16 6.2l-2.5 1.4.6-2.8L12 2.9l2.8-.3z" fill="#C49A4A"/><circle cx="12" cy="22" r="1.6" fill="#B3242D"/><circle cx="20" cy="27" r="1.6" fill="#C49A4A"/><circle cx="17" cy="15" r="1.4" fill="#B3242D"/></svg>',
  silvestro: '<svg viewBox="0 0 32 40"><path d="M16 7c-6 0-9 5-9 11v6l-3 5h24l-3-5v-6c0-6-3-11-9-11z" fill="#C49A4A"/><circle cx="16" cy="32" r="3" fill="#8C1C24"/><path d="M11 5c2-3 8-3 10 0" stroke="#8C1C24" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>',
  capodanno: '<svg viewBox="0 0 40 40"><path d="M20 3l4.9 10 11 1.6-8 7.8 1.9 11L20 28.2 10.2 33.4l1.9-11-8-7.8 11-1.6z" fill="#C49A4A"/></svg>',
};
const dayNum = ev => (String(ev.label || '').match(/\d+/) || [''])[0];
const telHref = p => 'tel:+39' + String(p || '').replace(/\D/g, '');

/* ── INIT ── */
snow();
lights();

document.addEventListener('DOMContentLoaded', async () => {
  cfg = await MS.loadCfg();
  initPixel(cfg.pixelId);

  const evs = MS.events();
  state.event = evs[0] ? evs[0].id : null;

  renderStatic();
  renderHero();
  renderEvents();
  renderMenuTabs();
  renderDays();
  bindSteppers();
  bindNav();
  recalc();

  await refreshAvailability();
  renderEvents();
  renderDays();
  recalc();

  document.addEventListener('click', e => {
    const go = e.target.closest('[data-goto-prenota]');
    if (go) {
      if (go.dataset.event) selectEvent(go.dataset.event);
      trackEvent('ClickPrenota');
      $('prenota').scrollIntoView({ behavior: 'smooth' });
    }
    const mb = e.target.closest('[data-menu]');
    if (mb) { showMenu(mb.dataset.menu); if (mb.dataset.scroll) $('menu').scrollIntoView({ behavior: 'smooth' }); }
  });

  $('pay-btn').addEventListener('click', handlePay);
});

/* ── EFFETTI ── */
function snow() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('.snow').forEach(box => {
    const n = window.innerWidth < 600 ? 24 : 50;
    for (let i = 0; i < n; i++) {
      const f = document.createElement('span');
      f.className = 'flake';
      const s = 2 + Math.random() * 4;
      f.style.width = f.style.height = s + 'px';
      f.style.left = Math.random() * 100 + '%';
      f.style.setProperty('--drift', (Math.random() * 80 - 40) + 'px');
      f.style.animationDuration = (9 + Math.random() * 10) + 's';
      f.style.animationDelay = (-Math.random() * 18) + 's';
      box.appendChild(f);
    }
  });
}

function lights() {
  const box = $('lights'); if (!box) return;
  const cols = ['#D4A93F', '#C42B35', '#2F7A4E', '#E8B84A', '#B3242D', '#3E8E62'];
  const W = 1200, n = 26;
  let bulbs = '', path = `M0,8`;
  for (let i = 0; i <= n; i++) {
    const x = (W / n) * i;
    const y = 8 + Math.sin((i / n) * Math.PI * 6) * 6 + 14;
    path += ` Q${x - W / n / 2},${y + 10} ${x},${y}`;
    if (i > 0 && i < n) bulbs += `<ellipse class="bulb" cx="${x}" cy="${y + 7}" rx="4.5" ry="7" fill="${cols[i % cols.length]}" style="filter:drop-shadow(0 0 5px ${cols[i % cols.length]});animation-delay:${(i % 5) * 0.4}s"/>`;
  }
  box.innerHTML = `<svg viewBox="0 0 ${W} 60" preserveAspectRatio="none"><path d="${path}" stroke="#2F4A3A" stroke-width="1.6" fill="none"/>${bulbs}</svg>`;
}

function bindNav() {
  const nav = $('nav');
  const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 40);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/* ── TESTI DA CONFIGURAZIONE ── */
function renderStatic() {
  $('q-kid-age').textContent = cfg.childAge || '';
  $('q-free-age').textContent = cfg.freeAge || '';
  $('terms').textContent = cfg.depositTerms || '';
  if (cfg.address) $('info-address').textContent = cfg.address;
  if (cfg.contactPhone) {
    document.querySelectorAll('[data-phone]').forEach(a => { a.textContent = cfg.contactPhone; a.href = telHref(cfg.contactPhone); });
    document.querySelectorAll('[data-phone-btn]').forEach(a => { a.href = telHref(cfg.contactPhone); });
  }
  if (!cfg.onlinePayment && !cfg.paymentLink) {
    $('pay-btn').textContent = 'Prenota il tavolo';
    $('sum-note').textContent = "Riceverai la conferma: l'acconto lo verserai in masseria, come concordato con lo staff.";
  }
}

function renderHero() {
  const evs = MS.events();
  if (evs.length) {
    $('hero-dates').innerHTML = evs.map(ev =>
      `<div class="hdate${ev.key === 'silvestro' ? ' hdate--red' : ''}"><b>${esc(dayNum(ev) || icon(ev))}</b><span>${esc(ev.title)}</span></div>`).join('');
  }
  const deps = evs.map(e => Number(e.depositAdult) || 0).filter(Boolean);
  if (deps.length) {
    const min = Math.min(...deps);
    $('seal-price').textContent = (deps.every(d => d === min) ? '' : 'da ') + Math.round(min / 100) + '€';
  } else $('seal').classList.add('hidden');
}

/* ── CARD DELLE FESTE ── */
function renderEvents() {
  $('events').innerHTML = MS.events().map(ev => {
    const left = remaining[ev.id];
    const full = left !== undefined && left <= 0;
    const leftTxt = left === undefined ? '' : full ? 'Posti esauriti' : left <= 30 ? `Ultimi ${left} posti` : '';
    const month = String(ev.label || '').replace(/^\s*\d+\s*/, '');
    return `<article class="ev">
      <div class="ev__body">
        <div class="ev__date"><b>${esc(dayNum(ev) || icon(ev))}</b><span>${esc(month)}</span><i class="ev__sym" aria-hidden="true">${SYMBOLS[ev.key] || SYMBOLS.capodanno}</i></div>
        <h3>${esc(ev.title)}</h3>
        <div class="ev__sub">${esc(ev.sub)}</div>
        <div class="ev__prices">
          <div class="ev__p"><b>${eur(ev.priceAdult)}</b><span>Adulti</span></div>
          <div class="ev__p"><b>${eur(ev.priceChild)}</b><span>Bambini</span></div>
        </div>
        <div class="ev__dep">Acconto <b>${eur(ev.depositAdult)}</b> a persona, il resto in masseria</div>
        <div class="ev__left">${esc(leftTxt)}</div>
        <div class="ev__actions">
          <button class="btn btn--line btn--sm" data-menu="${esc(ev.id)}" data-scroll="1">Vedi menù</button>
          <button class="btn btn--wine btn--sm" data-goto-prenota data-event="${esc(ev.id)}" ${full ? 'disabled' : ''}>Prenota</button>
        </div>
      </div>
    </article>`;
  }).join('');
}

/* ── MENÙ ── */
function parseMenu(text) {
  const secs = [], notes = [];
  let cur = null;
  String(text || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).forEach(l => {
    if (l.startsWith('#')) { cur = { title: l.replace(/^#+\s*/, ''), items: [] }; secs.push(cur); }
    else if (l.startsWith('>')) notes.push(l.replace(/^>\s*/, ''));
    else { if (!cur) { cur = { title: '', items: [] }; secs.push(cur); } cur.items.push(l); }
  });
  return { secs, notes };
}

function renderMenuTabs() {
  const evs = MS.events();
  $('menu-tabs').innerHTML = evs.map(ev =>
    `<button class="menu-tab" role="tab" data-menu="${esc(ev.id)}">${icon(ev)} ${esc(ev.title)}</button>`).join('');
  if (evs[0]) showMenu(evs[0].id);
}

function showMenu(id) {
  const ev = MS.event(id); if (!ev) return;
  document.querySelectorAll('.menu-tab').forEach(t => {
    const on = t.dataset.menu === id;
    t.classList.toggle('active', on); t.setAttribute('aria-selected', on);
  });
  const { secs, notes } = parseMenu(ev.menu);
  $('menu-card').innerHTML = `
    <div class="menu-card__kicker">Masseria Sacramento</div>
    <div class="menu-card__title">${esc(ev.title)}</div>
    <div class="menu-card__date">${esc(ev.label.charAt(0) + ev.label.slice(1).toLowerCase())} · ${esc(ev.sub)}</div>
    ${secs.length ? secs.map(s => `<div class="menu-sec">${s.title ? `<h4>${esc(s.title)}</h4>` : ''}<ul>${s.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('')
      : '<div class="menu-sec"><ul><li>Menù in arrivo: chiamaci per i dettagli.</li></ul></div>'}
    ${notes.length ? `<div class="menu-notes">${notes.map(n => `<p>${esc(n)}</p>`).join('')}</div>` : ''}
    <div class="menu-card__price">Adulti <b>${eur(ev.priceAdult)}</b> &nbsp;·&nbsp; Bambini <b>${eur(ev.priceChild)}</b></div>
    <button class="btn btn--red" data-goto-prenota data-event="${esc(ev.id)}">Prenota ${esc(ev.title)}</button>`;
  trackEvent('ViewContent', { content_name: 'Menu ' + ev.title });
}

/* ── SCELTA FESTA NEL MODULO ── */
function renderDays() {
  $('days').innerHTML = MS.events().map(ev => {
    const left = remaining[ev.id];
    const full = left !== undefined && left <= 0;
    return `<button type="button" class="day-opt${ev.id === state.event ? ' active' : ''}" data-day="${esc(ev.id)}" ${full ? 'disabled' : ''}>
      <div class="day-opt__ico">${icon(ev)}</div>
      <div class="day-opt__d">${esc(ev.title)}</div>
      <div class="day-opt__m">${esc(ev.label)}${full ? ' · esaurito' : ''}</div>
    </button>`;
  }).join('');
  $('days').querySelectorAll('.day-opt').forEach(b => b.addEventListener('click', () => selectEvent(b.dataset.day)));
}

function selectEvent(id) {
  if (!MS.event(id)) return;
  state.event = id;
  document.querySelectorAll('.day-opt').forEach(b => b.classList.toggle('active', b.dataset.day === id));
  recalc();
}

/* ── STEPPER ── */
function bindSteppers() {
  document.querySelectorAll('.stepper').forEach(st => {
    const key = st.dataset.key;
    const min = Number(st.dataset.min || 0);
    st.querySelector('[data-act="minus"]').onclick = () => { state[key] = Math.max(min, state[key] - 1); recalc(); };
    st.querySelector('[data-act="plus"]').onclick = () => { state[key] = Math.min(30, state[key] + 1); recalc(); };
  });
}

/* ── RICALCOLO ── */
function recalc() {
  document.querySelectorAll('.stepper').forEach(st => {
    const key = st.dataset.key, min = Number(st.dataset.min || 0);
    st.querySelector('.stepper__val').textContent = state[key];
    st.querySelector('[data-act="minus"]').disabled = state[key] <= min;
  });

  const ev = MS.event(state.event);
  const people = state.adults + state.kids + state.kidsFree;
  const { total, deposit, balance } = calcBooking(ev, state.adults, state.kids);

  if (ev) {
    $('q-adult-price').textContent = `${eur(ev.priceAdult)} · acconto ${eur(ev.depositAdult)}`;
    $('q-kid-price').textContent = `${eur(ev.priceChild)} · acconto ${eur(ev.depositChild)}`;
    $('sum-event').innerHTML = `${icon(ev)} ${esc(ev.title)}<small>${esc(ev.label)} · ${esc(ev.sub)}</small>`;
  }
  $('tree-people').textContent = people + (people === 1 ? ' persona' : ' persone');
  $('tree-amt').textContent = eur(deposit);
  setTree(people);

  const rows = [row(`Adulti × ${state.adults}`, eur(state.adults * (ev ? ev.priceAdult : 0)))];
  if (state.kids) rows.push(row(`Bambini × ${state.kids}`, eur(state.kids * (ev ? ev.priceChild : 0))));
  if (state.kidsFree) rows.push(row(`Piccolissimi × ${state.kidsFree}`, 'Gratis', true));
  rows.push(`<div class="sum-row" style="border-top:1px solid var(--line);margin-top:.4rem;padding-top:.6rem"><span>Totale menù</span><span>${eur(total)}</span></div>`);
  rows.push(`<div class="sum-row sum-row--dep"><span>Acconto ora</span><span>${eur(deposit)}</span></div>`);
  rows.push(row('Saldo in masseria', eur(balance), true));
  $('sum-rows').innerHTML = rows.join('');

  checkCapacityUI(people);
}
const row = (l, v, muted) => `<div class="sum-row${muted ? ' sum-row--muted' : ''}"><span>${l}</span><span>${v}</span></div>`;

/* Albero: si accende una lucina per ogni persona */
const LIGHTS = [[40,30],[30,44],[50,44],[22,62],[40,58],[58,62],[16,84],[32,76],[48,76],[64,84],[10,96],[26,92],[40,94],[54,92],[70,96]];
const LCOLS = ['#F0CC72', '#D23B43', '#FFF9EF', '#7FD1A0', '#6FB6FF'];
function setTree(people) {
  const g = $('tree-lights'); if (!g) return;
  if (!g.childElementCount) g.innerHTML = LIGHTS.map(([x, y]) => `<circle class="light" cx="${x}" cy="${y}" r="3"/>`).join('');
  [...g.children].forEach((c, i) => {
    const on = i < people;
    c.classList.toggle('on', on);
    c.style.fill = on ? LCOLS[i % LCOLS.length] : '';
    c.style.filter = on ? `drop-shadow(0 0 3px ${LCOLS[i % LCOLS.length]})` : '';
  });
  $('tree-star').style.opacity = people >= 1 ? 1 : 0.3;
}

/* ── DISPONIBILITÀ ── */
async function refreshAvailability() {
  try {
    const bks = await MS.getBookings();
    remaining = {};
    MS.events().forEach(ev => { remaining[ev.id] = Math.max(0, MS.capacity(ev.id) - MS.countPeople(bks, ev.id)); });
  } catch (e) { remaining = {}; }
}

function checkCapacityUI(people) {
  const warn = $('cap-warn');
  const left = remaining[state.event];
  if (left !== undefined && people > left) {
    warn.classList.remove('hidden');
    warn.textContent = left <= 0
      ? 'I posti per questa festa sono esauriti. Chiamaci per la lista d\'attesa o scegli un\'altra data.'
      : `Restano solo ${left} posti per questa festa: riduci il numero di persone o chiamaci.`;
    $('pay-btn').disabled = true;
  } else {
    warn.classList.add('hidden');
    $('pay-btn').disabled = false;
  }
}

/* ── VALIDAZIONE ── */
function validate() {
  const err = $('pay-err');
  const nome = $('f-nome').value.trim();
  const cognome = $('f-cognome').value.trim();
  const tel = $('f-tel').value.trim();
  const email = $('f-email').value.trim();
  const note = $('f-note').value.trim().slice(0, 300);
  if (!MS.event(state.event)) { err.textContent = 'Scegli la festa.'; return null; }
  if (!nome || !cognome) { err.textContent = 'Inserisci nome e cognome.'; return null; }
  if (!/^[\d\s+().-]{6,}$/.test(tel)) { err.textContent = 'Inserisci un numero di telefono valido.'; return null; }
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { err.textContent = 'L\'email non sembra valida.'; return null; }
  if (!$('f-privacy').checked) { err.textContent = 'Accetta il trattamento dei dati per procedere.'; return null; }
  err.textContent = '';
  return { nome, cognome, tel, email, note };
}

/* ── PRENOTAZIONE + ACCONTO ── */
async function handlePay() {
  const data = validate();
  if (!data) return;

  const ev = MS.event(state.event);
  const people = state.adults + state.kids + state.kidsFree;
  const { total, deposit, balance } = calcBooking(ev, state.adults, state.kids);

  await refreshAvailability();
  const left = remaining[ev.id];
  if (left !== undefined && people > left) { renderDays(); recalc(); return; }

  const btn = $('pay-btn');
  const btnTxt = btn.textContent;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Attendere…';

  const online = !!cfg.onlinePayment || !!cfg.paymentLink;
  const booking = {
    ...data,
    day: ev.id, eventTitle: ev.title,
    adults: state.adults, kids: state.kids, kidsFree: state.kidsFree, people,
    total, deposit, amount: deposit, balance, depositPaid: 0,
    payment: online ? 'pending' : 'da_saldare', source: 'online',
    createdAt: new Date().toISOString(),
  };

  let bid = '';
  try { bid = await MS.addBooking(booking); } catch (e) { bid = 'tmp_' + Date.now(); }
  try { localStorage.setItem('ms_pending', JSON.stringify({ bid, ...booking })); } catch (e) {}
  trackEvent('InitiateCheckout', { value: deposit / 100, currency: 'EUR', num_items: people });

  // 1) Stripe Checkout (importo calcolato dal server)
  if (cfg.onlinePayment) {
    try {
      const resp = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: ev.id, adults: state.adults, kids: state.kids, kidsFree: state.kidsFree,
                               bid, nome: data.nome, cognome: data.cognome, tel: data.tel }),
      });
      const result = await resp.json().catch(() => ({}));
      if (result.url) { window.location.href = result.url; return; }
      throw new Error(result.error || 'errore del server');
    } catch (e) {
      $('pay-err').textContent = 'Pagamento non disponibile (' + (e.message || 'errore') + '). La richiesta è stata registrata: ti richiameremo per confermare.';
    }
  } else if (cfg.paymentLink) {
    // 2) Payment Link Stripe (importo fisso)
    window.location.href = cfg.paymentLink + (cfg.paymentLink.includes('?') ? '&' : '?') + 'client_reference_id=' + encodeURIComponent(bid);
    return;
  } else {
    // 3) Nessun pagamento online: prenotazione registrata, acconto da versare
    const p = new URLSearchParams({ bid, unpaid: '1' });
    window.location.href = '/grazie?' + p.toString();
    return;
  }

  btn.disabled = false;
  btn.textContent = btnTxt;
}
