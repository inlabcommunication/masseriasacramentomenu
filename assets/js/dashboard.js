/* ═══════════════════════════════════════════════
   dashboard.js — Area staff · Natale e Capodanno
   Masseria Sacramento
═══════════════════════════════════════════════ */
import { MS, calcBooking, hashPw, DEFAULT_CFG } from './storage.js';

const $ = id => document.getElementById(id);
const eur = c => '€ ' + ((Number(c) || 0) / 100).toFixed(2).replace('.', ',').replace(',00', '');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cents = v => Math.max(0, Math.round((Number(v) || 0) * 100));
let CFG = {};
let ALL = [];
let EDIT_EVENTS = [];   // copia di lavoro dell'editor feste

/* ── AUTH ── */
if (sessionStorage.getItem('ms_auth') !== '1') location.href = '/admin/login';

const STATUS = {
  paid:       ['badge--paid', 'Acconto versato'],
  da_saldare: ['badge--due', 'Acconto da versare'],
  saldato:    ['badge--done', 'Saldato'],
  pending:    ['badge--pending', 'In attesa'],
};
const badge = p => { const s = STATUS[p] || ['badge--pending', '—']; return `<span class="badge ${s[0]}">${s[1]}</span>`; };
const srcBadge = b => b.source === 'manuale' ? '<span class="badge badge--manual">Telefono</span>' : '<span class="badge badge--online">Online</span>';

/* ── TABS ── */
function switchTab(name, btn) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  $('panel-' + name).classList.add('active');
  if (name === 'impostazioni') loadSettings();
}

const events = () => CFG.events || [];
const evById = id => events().find(e => e.id === id);
function dayLabel(id) {
  const e = evById(id);
  return e ? e.title : dayLabelArchived(id);
}
function dayLabelArchived(id) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(id || '');
  if (m) {
    const dt = new Date(+m[1], +m[2] - 1, +m[3]);
    if (!isNaN(dt)) return dt.toLocaleDateString('it-IT', { day: '2-digit', month: 'long', year: 'numeric' });
  }
  return id || '—';
}

/* Attive = prenotazioni delle feste in Impostazioni. Le altre vanno nello storico "Clienti". */
const isActiveDay = id => events().some(e => e.id === id);
const getActiveBookings = () => ALL.filter(b => isActiveDay(b.day));
const getArchivedBookings = () => ALL.filter(b => !isActiveDay(b.day));

/* Importi di una prenotazione (compatibili con quelle vecchie che avevano solo "amount") */
function money(b) {
  const total = b.total != null ? Number(b.total) : Number(b.amount) || 0;
  const deposit = b.deposit != null ? Number(b.deposit) : 0;
  const depositPaid = b.depositPaid != null ? Number(b.depositPaid)
    : (b.payment === 'paid' || b.payment === 'saldato') ? deposit : 0;
  const due = b.payment === 'saldato' ? 0 : Math.max(0, total - depositPaid);
  return { total, deposit, depositPaid, due };
}

function fillDaySelects() {
  const cur = $('f-day').value;
  const opts = events().map(e => `<option value="${esc(e.id)}">${esc(e.title)} · ${esc(e.label)}</option>`).join('');
  $('f-day').innerHTML = '<option value="">Tutte le feste</option>' + opts;
  if (events().some(e => e.id === cur)) $('f-day').value = cur;
  const mcur = $('m-day').value;
  $('m-day').innerHTML = opts;
  if (events().some(e => e.id === mcur)) $('m-day').value = mcur;
}

async function renderAll() {
  ALL = await MS.getBookings();
  refreshViews();
}
function refreshViews() {
  applyFilters();
  fillClientDaySelect();
  applyClientFilters();
}

function getFilteredByDay() {
  const fd = $('f-day').value;
  const active = getActiveBookings();
  return fd ? active.filter(b => b.day === fd) : active;
}

function updateCapacity() {
  const fd = $('f-day').value;
  $('caps').innerHTML = events().map(e => {
    const used = MS.countPeople(ALL, e.id);
    const cap = MS.capacity(e.id);
    const pct = Math.min(100, Math.round((used / cap) * 100));
    return `<div class="cap${fd === e.id ? ' sel' : ''}">
      <div class="cap__title">${esc(e.title)}<small>${esc(e.label)}</small></div>
      <div class="cap__top">
        <span class="cap__num">${used} <small>/ ${cap}</small></span>
        <div style="text-align:right"><div class="cap__label">${pct}% occupato</div><div class="cap__label gold">${Math.max(0, cap - used)} posti liberi</div></div>
      </div>
      <div class="cap__bar"><div class="cap__fill${used >= cap ? ' full' : ''}" style="width:${pct}%"></div></div>
    </div>`;
  }).join('') || '<p class="note">Nessuna festa configurata: aggiungile in Impostazioni.</p>';
}

function updateStats() {
  const bks = getFilteredByDay();
  const by = p => bks.filter(b => b.payment === p);
  const occupying = bks.filter(b => MS.occupies(b));
  $('s-book').textContent = occupying.length;
  $('s-paid').textContent = by('paid').length;
  $('s-due').textContent = by('da_saldare').length;
  $('s-pending').textContent = by('pending').length;
  $('s-done').textContent = by('saldato').length;
  $('s-income').textContent = eur(occupying.reduce((a, b) => a + money(b).depositPaid, 0));
  $('s-balance').textContent = eur(occupying.reduce((a, b) => a + money(b).due, 0));
}

function filterActive() {
  let bks = [...getActiveBookings()];
  const fd = $('f-day').value, fp = $('f-payment').value, fs = $('f-source').value, ft = $('f-search').value.trim().toLowerCase();
  if (fd) bks = bks.filter(b => b.day === fd);
  if (fp) bks = bks.filter(b => b.payment === fp);
  if (fs) bks = bks.filter(b => (b.source || 'online') === fs);
  if (ft) bks = bks.filter(b => ((b.nome || '') + ' ' + (b.cognome || '') + ' ' + (b.tel || '')).toLowerCase().includes(ft));
  return bks;
}

const fmtDate = (iso, year) => iso ? new Date(iso).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', ...(year ? { year: 'numeric' } : {}), hour: '2-digit', minute: '2-digit' }) : '—';
const peopleCell = b => `${b.adults || 0} ad · ${b.kids || 0} bm · ${b.kidsFree || 0} pic.<br><strong>${b.people || 0} pers.</strong>`;
const nameCell = b => `<strong>${esc(b.nome)} ${esc(b.cognome)}</strong><br><span style="color:var(--muted);font-size:.78rem">${esc(b.email || '')}</span>${b.note ? `<br><span style="color:var(--gold);font-size:.76rem">📝 ${esc(b.note)}</span>` : ''}`;

function applyFilters() {
  updateCapacity();
  updateStats();
  const bks = filterActive();
  const tb = $('tbody');
  if (!bks.length) { tb.innerHTML = '<tr><td colspan="10" class="empty">Nessuna prenotazione trovata.</td></tr>'; return; }
  tb.innerHTML = bks.map((b, i) => {
    const m = money(b);
    const id = esc(b.id);
    return `<tr>
      <td>${i + 1}</td>
      <td>${nameCell(b)}</td>
      <td>${esc(b.tel || '—')}</td>
      <td>${esc(dayLabel(b.day))}</td>
      <td>${peopleCell(b)}</td>
      <td><strong>${eur(m.total)}</strong><br><span style="color:var(--muted);font-size:.78rem">acconto ${eur(m.deposit)}${m.due ? ` · resto ${eur(m.due)}` : ''}</span></td>
      <td>${badge(b.payment)}</td>
      <td>${srcBadge(b)}</td>
      <td style="font-size:.76rem;color:var(--muted)">${fmtDate(b.createdAt)}</td>
      <td style="white-space:nowrap">
        ${b.payment === 'pending' || b.payment === 'da_saldare' ? `<button class="act" data-action="markpaid" data-id="${id}" title="Segna acconto versato">✓ Acconto</button>` : ''}
        ${b.payment !== 'saldato' ? `<button class="act" data-action="marksettled" data-id="${id}" title="Il cliente ha pagato tutto">€ Saldato</button>` : ''}
        <button class="act" data-action="edit" data-id="${id}" title="Modifica">✏️</button>
        <button class="act act--danger" data-action="delete" data-id="${id}" title="Elimina">🗑</button>
      </td>
    </tr>`;
  }).join('');
}

/* ── CLIENTI (storico) ── */
function fillClientDaySelect() {
  const sel = $('f2-day'); if (!sel) return;
  const cur = sel.value;
  const ids = [...new Set(getArchivedBookings().map(b => b.day))].filter(Boolean).sort().reverse();
  sel.innerHTML = '<option value="">Tutte le date</option>' + ids.map(id => `<option value="${esc(id)}">${esc(dayLabelArchived(id))}</option>`).join('');
  if (ids.includes(cur)) sel.value = cur;
}
function filterArchived() {
  let bks = [...getArchivedBookings()];
  const fd = $('f2-day').value, ft = $('f2-search').value.trim().toLowerCase();
  if (fd) bks = bks.filter(b => b.day === fd);
  if (ft) bks = bks.filter(b => ((b.nome || '') + ' ' + (b.cognome || '') + ' ' + (b.tel || '') + ' ' + (b.email || '')).toLowerCase().includes(ft));
  return bks;
}
function applyClientFilters() {
  const bks = filterArchived();
  $('clienti-count').textContent = bks.length;
  const tb2 = $('tbody2');
  if (!bks.length) { tb2.innerHTML = '<tr><td colspan="9" class="empty">Nessun cliente trovato.</td></tr>'; return; }
  tb2.innerHTML = bks.map((b, i) => `<tr>
      <td>${i + 1}</td>
      <td>${nameCell(b)}</td>
      <td>${esc(b.tel || '—')}</td>
      <td>${esc(b.eventTitle ? b.eventTitle + ' · ' : '')}${esc(dayLabelArchived(b.day))}</td>
      <td>${peopleCell(b)}</td>
      <td><strong>${eur(money(b).total)}</strong></td>
      <td>${badge(b.payment)}</td>
      <td>${srcBadge(b)}</td>
      <td style="font-size:.76rem;color:var(--muted)">${fmtDate(b.createdAt, true)}</td>
    </tr>`).join('');
}
function clearClientFilters() { $('f2-day').value = ''; $('f2-search').value = ''; applyClientFilters(); }
function clearFilters() {
  ['f-day', 'f-payment', 'f-source'].forEach(id => $(id).value = '');
  $('f-search').value = '';
  applyFilters();
}

/* ── AZIONI ── */
async function markPaid(id) {
  const b = ALL.find(x => x.id === id); if (!b) return;
  await MS.updateBooking(id, { payment: 'paid', depositPaid: money(b).deposit, paidAt: new Date().toISOString() });
  await renderAll(); toast('Acconto segnato come versato');
}
async function markSettled(id) {
  const b = ALL.find(x => x.id === id); if (!b) return;
  if (!confirm(`Confermi che ${b.nome} ${b.cognome} ha saldato ${eur(money(b).due)}?`)) return;
  await MS.updateBooking(id, { payment: 'saldato', settledAt: new Date().toISOString() });
  await renderAll(); toast('Prenotazione saldata');
}
async function delBooking(id) {
  if (!confirm('Eliminare questa prenotazione?')) return;
  await MS.deleteBooking(id); await renderAll(); toast('Prenotazione eliminata');
}

function openEdit(id) {
  const b = ALL.find(x => x.id === id); if (!b) return;
  $('e-id').value = id;
  $('e-nome').value = b.nome || ''; $('e-cognome').value = b.cognome || '';
  $('e-tel').value = b.tel || ''; $('e-email').value = b.email || '';
  $('e-day').innerHTML = events().map(e => `<option value="${esc(e.id)}" ${e.id === b.day ? 'selected' : ''}>${esc(e.title)}</option>`).join('');
  $('e-adults').value = b.adults || 0; $('e-kids').value = b.kids || 0; $('e-free').value = b.kidsFree || 0;
  $('e-payment').value = b.payment || 'paid';
  $('e-deposit-paid').value = (money(b).depositPaid / 100) || 0;
  $('e-note').value = b.note || '';
  $('modal-bg').classList.add('open');
}
function closeModal() { $('modal-bg').classList.remove('open'); }
async function saveEdit() {
  const id = $('e-id').value;
  const adults = +$('e-adults').value || 0, kids = +$('e-kids').value || 0, kidsFree = +$('e-free').value || 0;
  const ev = evById($('e-day').value);
  const { total, deposit, balance } = calcBooking(ev, adults, kids);
  await MS.updateBooking(id, {
    nome: $('e-nome').value.trim(), cognome: $('e-cognome').value.trim(),
    tel: $('e-tel').value.trim(), email: $('e-email').value.trim(),
    day: $('e-day').value, eventTitle: ev ? ev.title : '',
    adults, kids, kidsFree, people: adults + kids + kidsFree,
    total, deposit, amount: deposit, balance, depositPaid: cents($('e-deposit-paid').value),
    payment: $('e-payment').value, note: $('e-note').value.trim(),
  });
  closeModal(); await renderAll(); toast('Modifiche salvate');
}

/* ── AGGIUNTA MANUALE ── */
function mstep(key, delta) {
  const el = $('m-' + key);
  const min = key === 'adults' ? 1 : 0;
  el.value = Math.max(min, (+el.value || 0) + delta);
  recalcManual();
}
function recalcManual() {
  const ev = evById($('m-day').value);
  const { total, deposit } = calcBooking(ev, +$('m-adults').value || 0, +$('m-kids').value || 0);
  $('m-total').textContent = eur(total);
  $('m-deposit').textContent = eur(deposit);
}
async function addManual() {
  const nome = $('m-nome').value.trim(), cognome = $('m-cognome').value.trim(), tel = $('m-tel').value.trim();
  const err = $('m-err');
  if (!nome || !cognome) { err.textContent = 'Inserisci nome e cognome.'; return; }
  if (!tel) { err.textContent = 'Inserisci il telefono.'; return; }
  const ev = evById($('m-day').value);
  if (!ev) { err.textContent = 'Scegli la festa.'; return; }
  err.textContent = '';
  const adults = +$('m-adults').value || 0, kids = +$('m-kids').value || 0, kidsFree = +$('m-free').value || 0;
  const people = adults + kids + kidsFree;
  const { total, deposit, balance } = calcBooking(ev, adults, kids);
  const used = MS.countPeople(ALL, ev.id), cap = MS.capacity(ev.id);
  if (used + people > cap && !confirm(`Attenzione: superi la capienza di ${ev.title} (${used + people}/${cap}). Aggiungere comunque?`)) return;
  const payment = $('m-payment').value;
  const now = new Date().toISOString();
  await MS.addBooking({
    nome, cognome, tel, email: $('m-email').value.trim(),
    day: ev.id, eventTitle: ev.title, adults, kids, kidsFree, people,
    total, deposit, amount: deposit, balance,
    depositPaid: payment === 'da_saldare' ? 0 : deposit,
    payment, source: 'manuale', note: $('m-note').value.trim(), createdAt: now,
    paidAt: payment === 'da_saldare' ? '' : now, settledAt: payment === 'saldato' ? now : '',
  });
  ['m-nome', 'm-cognome', 'm-tel', 'm-email', 'm-note'].forEach(id => $(id).value = '');
  $('m-adults').value = 2; $('m-kids').value = 0; $('m-free').value = 0; recalcManual();
  await renderAll(); toast('Prenotazione aggiunta');
}

/* ── CSV ── */
function bookingsToCSV(bks, filenamePrefix) {
  if (!bks.length) { toast('Nessun dato da esportare'); return; }
  const H = ['Nome', 'Cognome', 'Telefono', 'Email', 'Festa', 'Data', 'Adulti', 'Bambini', 'Piccolissimi', 'Persone', 'Totale €', 'Acconto €', 'Acconto versato €', 'Da incassare €', 'Stato', 'Origine', 'Note', 'Creato il'];
  const R = bks.map(b => {
    const m = money(b);
    return [b.nome, b.cognome, b.tel, b.email, b.eventTitle || dayLabel(b.day), b.day, b.adults, b.kids, b.kidsFree, b.people,
      (m.total / 100).toFixed(2), (m.deposit / 100).toFixed(2), (m.depositPaid / 100).toFixed(2), (m.due / 100).toFixed(2),
      (STATUS[b.payment] || ['', b.payment])[1], b.source || 'online', b.note || '', b.createdAt];
  });
  // il prefisso ' evita che Excel interpreti come formula i campi che iniziano con = + - @
  const cell = v => { let s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const csv = [H, ...R].map(r => r.map(cell).join(';')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }));
  a.download = filenamePrefix + '_' + new Date().toISOString().slice(0, 10) + '.csv';
  a.click();
}
const exportCSV = () => bookingsToCSV(filterActive(), 'feste_prenotazioni');
const exportClientiCSV = () => bookingsToCSV(filterArchived(), 'feste_clienti');

/* ── IMPOSTAZIONI ── */
function loadSettings() {
  const c = CFG;
  $('cfg-child-age').value = c.childAge || '';
  $('cfg-free-age').value = c.freeAge || '';
  $('cfg-phone').value = c.contactPhone || '';
  $('cfg-terms').value = c.depositTerms || '';
  $('cfg-online').checked = !!c.onlinePayment;
  $('cfg-link').value = c.paymentLink || '';
  $('cfg-pixel').value = c.pixelId || '';
  $('cfg-pw').value = '';
  EDIT_EVENTS = JSON.parse(JSON.stringify(events()));
  renderEventsEditor();
}

const KEYS = [['natale', '🎄 Natale'], ['silvestro', '🥂 San Silvestro'], ['capodanno', '🎆 Capodanno'], ['stefano', '🍷 Santo Stefano'], ['altro', '✨ Altro']];
function renderEventsEditor() {
  $('events-list').innerHTML = EDIT_EVENTS.map((e, i) => `
    <div class="ev-edit" data-idx="${i}">
      <div class="ev-edit__head"><b>${esc(e.title || 'Nuova festa')}</b>
        <button class="act act--danger" data-action="removeevent" data-idx="${i}">🗑 Rimuovi</button></div>
      <div class="grid-3">
        <div class="field"><label>Nome della festa</label><input data-f="title" value="${esc(e.title)}"></div>
        <div class="field"><label>Data</label><input type="date" data-f="id" value="${esc(e.id)}"></div>
        <div class="field"><label>Tipo (icona)</label><select data-f="key">${KEYS.map(([k, l]) => `<option value="${k}" ${e.key === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      </div>
      <div class="grid-2">
        <div class="field"><label>Etichetta data (es. 25 DICEMBRE)</label><input data-f="label" value="${esc(e.label)}"></div>
        <div class="field"><label>Sottotitolo (giorno e orario)</label><input data-f="sub" value="${esc(e.sub)}"></div>
      </div>
      <div class="grid-5">
        <div class="field"><label>Prezzo adulto €</label><input type="number" step="0.5" min="0" data-f="priceAdult" data-money value="${(e.priceAdult || 0) / 100}"></div>
        <div class="field"><label>Prezzo bambino €</label><input type="number" step="0.5" min="0" data-f="priceChild" data-money value="${(e.priceChild || 0) / 100}"></div>
        <div class="field"><label>Acconto adulto €</label><input type="number" step="0.5" min="0" data-f="depositAdult" data-money value="${(e.depositAdult || 0) / 100}"></div>
        <div class="field"><label>Acconto bambino €</label><input type="number" step="0.5" min="0" data-f="depositChild" data-money value="${(e.depositChild || 0) / 100}"></div>
        <div class="field"><label>Capienza (persone)</label><input type="number" min="1" data-f="capacity" value="${e.capacity || 200}"></div>
      </div>
      <div class="field"><label>Menù</label><textarea data-f="menu">${esc(e.menu || '')}</textarea></div>
    </div>`).join('') || '<p class="note">Nessuna festa: aggiungine una.</p>';
}
function readEventsEditor() {
  document.querySelectorAll('.ev-edit').forEach(box => {
    const e = EDIT_EVENTS[+box.dataset.idx]; if (!e) return;
    box.querySelectorAll('[data-f]').forEach(inp => {
      const f = inp.dataset.f;
      if (inp.hasAttribute('data-money')) e[f] = cents(inp.value);
      else if (f === 'capacity') e[f] = Math.max(1, Math.floor(+inp.value || 200));
      else if (f === 'label') e[f] = inp.value.trim().toUpperCase();
      else e[f] = f === 'menu' ? inp.value : inp.value.trim();
    });
  });
}
async function saveEvents() {
  readEventsEditor();
  const ids = EDIT_EVENTS.map(e => e.id);
  if (EDIT_EVENTS.some(e => !e.id || !e.title)) { alert('Ogni festa deve avere nome e data.'); return; }
  if (new Set(ids).size !== ids.length) { alert('Due feste hanno la stessa data: ogni data può essere usata una volta sola.'); return; }
  if (EDIT_EVENTS.some(e => e.depositAdult > e.priceAdult || e.depositChild > e.priceChild)) { alert("L'acconto non può essere più alto del prezzo."); return; }
  EDIT_EVENTS.sort((a, b) => a.id.localeCompare(b.id));
  await MS.saveCfg({ events: EDIT_EVENTS });
  CFG = MS.cfg();
  fillDaySelects(); recalcManual(); refreshViews(); renderEventsEditor();
  flash('si-events'); toast('Feste e menù salvati: il sito si aggiorna subito');
}

async function saveSettings(group) {
  const data = {};
  if (group === 'general') {
    data.childAge = $('cfg-child-age').value.trim();
    data.freeAge = $('cfg-free-age').value.trim();
    data.contactPhone = $('cfg-phone').value.trim();
    data.depositTerms = $('cfg-terms').value.trim();
  }
  if (group === 'stripe') {
    data.onlinePayment = $('cfg-online').checked;
    data.paymentLink = $('cfg-link').value.trim();
  }
  if (group === 'pixel') data.pixelId = $('cfg-pixel').value.trim();
  if (group === 'auth') {
    const pw = $('cfg-pw').value;
    if (pw.length < 8) { alert('La password deve avere almeno 8 caratteri.'); return; }
    data.adminPwHash = await hashPw(pw);
    $('cfg-pw').value = '';
  }
  await MS.saveCfg(data);
  CFG = MS.cfg();
  flash('si-' + group);
}
function flash(id) { const ind = $(id); if (ind) { ind.classList.add('show'); setTimeout(() => ind.classList.remove('show'), 1600); } }

let toastT;
function toast(msg) {
  let el = $('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 2600);
}

/* ── EVENT LISTENERS ── */
document.addEventListener('DOMContentLoaded', () => {
  $('btn-logout').addEventListener('click', () => { sessionStorage.removeItem('ms_auth'); location.href = '/admin/login'; });

  [['tab-prenotazioni', 'prenotazioni'], ['tab-clienti', 'clienti'], ['tab-manuale', 'manuale'], ['tab-impostazioni', 'impostazioni']]
    .forEach(([id, name]) => $(id).addEventListener('click', function () { switchTab(name, this); }));

  ['f-day', 'f-payment', 'f-source'].forEach(id => $(id).addEventListener('change', applyFilters));
  $('f-search').addEventListener('input', applyFilters);
  $('btn-reset').addEventListener('click', clearFilters);
  $('btn-csv').addEventListener('click', exportCSV);

  $('f2-day').addEventListener('change', applyClientFilters);
  $('f2-search').addEventListener('input', applyClientFilters);
  $('btn-reset2').addEventListener('click', clearClientFilters);
  $('btn-csv2').addEventListener('click', exportClientiCSV);

  $('tbody').addEventListener('click', async e => {
    const btn = e.target.closest('[data-action]'); if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === 'markpaid') await markPaid(id);
    if (action === 'marksettled') await markSettled(id);
    if (action === 'edit') openEdit(id);
    if (action === 'delete') await delBooking(id);
  });

  $('btn-add-manual').addEventListener('click', addManual);
  $('m-day').addEventListener('change', recalcManual);
  document.querySelectorAll('.mstep').forEach(wrap => {
    const input = wrap.querySelector('input');
    const key = input.id.replace('m-', '');
    wrap.querySelectorAll('button').forEach(btn => btn.addEventListener('click', () => mstep(key, btn.textContent.trim() === '+' ? 1 : -1)));
    input.addEventListener('input', recalcManual);
  });

  $('btn-save-general').addEventListener('click', () => saveSettings('general'));
  $('btn-save-stripe').addEventListener('click', () => saveSettings('stripe'));
  $('btn-save-pixel').addEventListener('click', () => saveSettings('pixel'));
  $('btn-save-auth').addEventListener('click', () => saveSettings('auth'));

  $('btn-add-event').addEventListener('click', () => {
    readEventsEditor();
    EDIT_EVENTS.push({ id: '', key: 'altro', title: '', label: '', sub: '', priceAdult: 0, priceChild: 0, depositAdult: 0, depositChild: 0, capacity: 200, menu: '' });
    renderEventsEditor();
  });
  $('events-list').addEventListener('click', e => {
    const btn = e.target.closest('[data-action="removeevent"]'); if (!btn) return;
    readEventsEditor();
    const ev = EDIT_EVENTS[+btn.dataset.idx];
    if (!confirm(`Rimuovere "${ev.title || 'questa festa'}" dal sito? Le sue prenotazioni finiranno nello storico Clienti (dopo "Salva").`)) return;
    EDIT_EVENTS.splice(+btn.dataset.idx, 1);
    renderEventsEditor();
  });
  $('btn-save-events').addEventListener('click', saveEvents);

  $('btn-delete-all').addEventListener('click', async () => {
    const list = events().map((e, i) => `${i + 1} = ${e.title}`).join('\n');
    const choice = prompt(`Elimina le prenotazioni di quale festa?\n${list}\nScrivi il numero, oppure "tutto"`);
    if (!choice) return;
    const val = choice.trim().toLowerCase();
    let toDelete;
    if (val === 'tutto') toDelete = getActiveBookings();
    else {
      const ev = events()[+val - 1];
      if (!ev) { alert('Scelta non valida.'); return; }
      toDelete = getActiveBookings().filter(b => b.day === ev.id);
    }
    if (!toDelete.length) { alert('Nessuna prenotazione trovata.'); return; }
    if (!confirm(`Eliminare ${toDelete.length} prenotazioni? L'azione è irreversibile.`)) return;
    for (const b of toDelete) await MS.deleteBooking(b.id);
    await renderAll();
    toast(`${toDelete.length} prenotazioni eliminate`);
  });
  $('btn-save-edit').addEventListener('click', saveEdit);
  $('btn-close-modal').addEventListener('click', closeModal);
});

/* ── INIT ── */
(async () => {
  CFG = await MS.loadCfg();
  if (MS.backend === 'local') $('localbanner').classList.remove('hidden');
  // Primo accesso: salva la configurazione di partenza nel cloud,
  // così il server (pagamenti) legge gli stessi prezzi e acconti del sito.
  if (MS.backend === 'cloud' && !MS.cfgFound) { await MS.saveCfg({ ...DEFAULT_CFG, ...CFG }); CFG = MS.cfg(); }
  fillDaySelects();
  recalcManual();
  await renderAll();
  MS.onBookingsChange(bks => { ALL = bks; refreshViews(); });
})();
