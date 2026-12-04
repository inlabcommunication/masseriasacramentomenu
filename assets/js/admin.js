/* Area staff: crea i link di pagamento, segue le prenotazioni, gestisce feste e menù. */
import { setFields, listDocs, deleteDoc, COLL, CONFIG_PATH } from './db.js';
import { parseVoice } from './voce.js';
import { loadCfg, DEFAULT_CFG, eur, esc, calc, people, sha256, newId, linkFor, telHref } from './feste.js';

const $ = id => document.getElementById(id);
const AUTH_KEY = 'ms_staff';
let cfg = null;
let bookings = [];
let editingId = null;
let depTouched = false;
const form = { eventId: null, mode: 'link' };
const isSede = b => b && b.metodo === 'sede';

const STATUS = {
  da_pagare: 'In attesa di pagamento',
  pagato: 'Acconto pagato',
  saldato: 'Saldato',
  annullato: 'Annullato',
};

/* ── utilità ── */
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}
function msg(el, text, kind) {
  el.textContent = text; el.className = 'msg msg--' + kind; el.classList.toggle('hidden', !text);
}
const toCents = v => Math.round((parseFloat(String(v).replace(',', '.')) || 0) * 100);
const fromCents = c => ((Number(c) || 0) / 100).toFixed((Number(c) || 0) % 100 ? 2 : 0);
const evById = id => cfg.events.find(e => e.id === id);
const childLabel = () => cfg.childLabel || 'Menù baby';
const dayNum = ev => (String(ev.label || '').match(/\d+/) || [''])[0];
const whenOf = ev => {
  const [day, ...rest] = String(ev.sub || '').split('·').map(s => s.trim());
  const label = String(ev.label || '').toLowerCase();
  return [day && label ? `${day} ${label}` : (day || label), ...rest].filter(Boolean).join(' · ');
};

function waNumber(tel) {
  let d = String(tel || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 10 && d.startsWith('3')) d = '39' + d;
  return d.length >= 8 ? d : '';
}
function waLink(b) {
  const first = String(b.nome || '').trim().split(/\s+/)[0];
  const ev = evById(b.eventId) || {};
  const when = whenOf({ sub: b.eventSub || ev.sub, label: b.eventLabel || ev.label });
  const text = `Ciao ${first}! 🎄\nEcco il riepilogo della tua prenotazione per il *${b.eventTitle}* alla Masseria Sacramento${when ? ` (${when})` : ''}:\n`
    + `👥 ${people(b, childLabel())}\n💶 Totale ${eur(b.total)}\n\n`
    + `Per confermare il tavolo versa l'acconto di *${eur(b.deposit)}* da qui, dove trovi anche il menù:\n${linkFor(b.id)}`;
  const n = waNumber(b.tel);
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Link copiato'); }
  catch (e) { prompt('Copia il link:', text); }
}

/* ── controllo versione: una dashboard rimasta aperta non deve salvare con il codice vecchio ── */
const CODE_FILES = ['/assets/js/db.js', '/assets/js/feste.js', '/assets/js/admin.js', '/assets/js/voce.js'];
let codeSig = null, outdated = false;
async function readCodeSig() {
  const texts = await Promise.all(CODE_FILES.map(f => fetch(f, { cache: 'no-store' }).then(r => r.ok ? r.text() : '')));
  return sha256(texts.join('\n'));
}
readCodeSig().then(s => { codeSig = s; }).catch(() => {});
async function checkVersion() {
  if (outdated) return true;
  try {
    const now = await readCodeSig();
    if (codeSig && now !== codeSig) { outdated = true; $('update').classList.remove('hidden'); }
  } catch (e) { /* offline: si riprova al prossimo controllo */ }
  return outdated;
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });

/* ── occhio: mostra/nascondi password ── */
document.querySelectorAll('[data-eye]').forEach(btn => btn.addEventListener('click', () => {
  const input = btn.parentElement.querySelector('input');
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.setAttribute('aria-pressed', String(show));
  btn.setAttribute('aria-label', show ? 'Nascondi la password' : 'Mostra la password');
  input.focus();
}));

/* ── accesso ── */
init();
async function init() {
  cfg = await loadCfg();
  if (sessionStorage.getItem(AUTH_KEY) === cfg.adminPwHash) return enter();
  $('login').classList.remove('hidden');
  $('login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const h = await sha256($('pw').value);
    if (h !== cfg.adminPwHash) { msg($('login-err'), 'Password non corretta', 'err'); $('pw').select(); return; }
    sessionStorage.setItem(AUTH_KEY, h);
    enter();
  });
}

function enter() {
  $('login').classList.add('hidden');
  $('dash').classList.remove('hidden');
  if (!cfg._exists) saveCfg({ ...DEFAULT_CFG }).catch(console.warn);
  bindTabs(); bindForm(); bindList(); bindSettings();
  renderEvPick(); resetForm();
  refresh();
  setInterval(() => { if (document.hidden) return; checkVersion(); if (!$('pane-lista').classList.contains('hidden')) refresh(); }, 60000);
}
$('logout').addEventListener('click', () => { sessionStorage.removeItem(AUTH_KEY); location.reload(); });

async function saveCfg(fields) {
  const clean = { ...fields }; delete clean._exists;
  await setFields(CONFIG_PATH, clean);
  Object.assign(cfg, clean);
}

/* ── schede ── */
function bindTabs() {
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => showTab(t.dataset.tab)));
}
function showTab(name) {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('hidden', p.id !== 'pane-' + name));
  if (name === 'lista') refresh();
  if (name === 'feste') renderEvEditor();
  if (name === 'impost') fillSettings();
  window.scrollTo({ top: 0 });
}

/* ═══ NUOVO LINK ═══ */
function renderEvPick() {
  $('evpick').innerHTML = cfg.events.map(ev => `
    <button type="button" class="evopt${ev.id === form.eventId ? ' active' : ''}" data-ev="${esc(ev.id)}">
      <span class="evopt__d">${esc(dayNum(ev) || '•')}</span>
      <span><span class="evopt__t">${esc(ev.title)}</span><br><span class="evopt__s">${esc(ev.label)} · ${eur(ev.priceAdult)} adulti</span></span>
    </button>`).join('');
  $('evpick').querySelectorAll('[data-ev]').forEach(b => b.addEventListener('click', () => {
    form.eventId = b.dataset.ev; renderEvPick(); if (!editingId) depTouched = false; updatePreview();
  }));
}

function bindForm() {
  document.querySelectorAll('#new-form .stepper').forEach(st => {
    const input = st.querySelector('input');
    st.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      input.value = Math.max(0, Math.min(200, (parseInt(input.value, 10) || 0) + Number(b.dataset.d)));
      updatePreview();
    }));
    input.addEventListener('input', updatePreview);
  });
  ['f-nome', 'f-tel'].forEach(id => $(id).addEventListener('input', updatePreview));
  $('f-dep').addEventListener('input', () => { depTouched = true; updatePreview(); });
  $('dep-reset').addEventListener('click', () => { depTouched = false; updatePreview(); });
  $('paymode').querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('new-form').addEventListener('submit', submitForm);
  bindVoice();
  $('edit-cancel').addEventListener('click', () => { resetForm(); showTab('lista'); });
  $('c-new').addEventListener('click', () => { resetForm(); $('created').classList.add('hidden'); $('new-form-wrap').classList.remove('hidden'); $('f-nome').focus(); });
  $('c-copy').addEventListener('click', () => copy($('c-link').value));
}

/* ── prenotazione a voce ── */
let rec = null;
function bindVoice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = $('v-mic');
  if (!SR) {
    mic.classList.add('hidden');
    $('v-hint').innerHTML = 'Tocca il campo qui sotto e usa il <b>microfono della tastiera</b> per dettare, per esempio: <i>"Natale a nome di Mario Rossi, 4 adulti e 2 bambini"</i>';
  } else mic.addEventListener('click', () => {
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = 'it-IT'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    let text = '', failed = false;
    rec.onresult = e => { text = Array.from(e.results).map(r => r[0].transcript).join(' '); $('v-text').value = text; };
    rec.onerror = e => { failed = true; voiceMsg({ 'not-allowed': 'Il browser non ha il permesso di usare il microfono: consentilo dalle impostazioni del sito e riprova.', 'service-not-allowed': 'Il browser non ha il permesso di usare il microfono: consentilo dalle impostazioni del sito e riprova.', 'no-speech': 'Non ho sentito niente: premi il microfono e riprova.', 'network': 'Il riconoscimento vocale ha bisogno di internet: controlla la connessione.' }[e.error] || 'Il microfono non ha funzionato: riprova, oppure scrivi nel campo.', 'err'); };
    rec.onend = () => { rec = null; mic.classList.remove('on'); $('v-title').textContent = 'Detta la prenotazione'; if (text.trim()) applyVoice(text); else if (!failed) voiceMsg('Non ho sentito niente: premi il microfono e riprova.', 'err'); };
    try { rec.start(); mic.classList.add('on'); $('v-title').textContent = 'Ti ascolto… parla pure'; $('v-res').classList.add('hidden'); }
    catch (ex) { rec = null; voiceMsg('Il microfono non è disponibile: scrivi nel campo qui sotto.', 'err'); }
  });
  $('v-go').addEventListener('click', () => applyVoice($('v-text').value));
  $('v-text').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); applyVoice($('v-text').value); } });
}

function voiceMsg(text, kind) { const el = $('v-res'); el.textContent = text; el.className = `voice__res ${kind}`; }

function applyVoice(text) {
  const r = parseVoice(text, cfg.events);
  if (!Object.keys(r).length) return voiceMsg('Non ho capito. Prova così: "Natale a nome di Mario Rossi, 4 adulti e 2 bambini".', 'err');
  if (r.sede && !editingId && form.mode !== 'sede') setMode('sede');
  if (r.eventId && r.eventId !== form.eventId) { form.eventId = r.eventId; if (!editingId) depTouched = false; renderEvPick(); }
  if (r.nome) $('f-nome').value = r.nome;
  if (r.tel) $('f-tel').value = r.tel;
  else if (r.nome && !editingId) $('f-tel').value = '';
  if (r.adults != null) $('f-adults').value = Math.min(200, r.adults);
  if (r.kids != null) $('f-kids').value = Math.min(200, r.kids);
  else if (r.adults != null) $('f-kids').value = 0;
  if (r.deposit != null) { $('f-dep').value = fromCents(r.deposit); if (form.mode !== 'sede') depTouched = true; }
  updatePreview();
  const ev = evById(form.eventId), f = readForm();
  const parts = [r.eventId && ev ? ev.title : null, r.nome || null, (r.adults != null || r.kids != null) ? people({ adults: f.adults, kids: f.kids }, childLabel()) : null, r.tel ? `tel. ${r.tel}` : null, r.deposit != null ? `${form.mode === 'sede' ? 'anticipo' : 'acconto'} ${eur(r.deposit)}` : null, r.sede ? 'in sede' : null].filter(Boolean);
  const miss = [!r.eventId && 'la festa', !r.nome && 'il nome', r.adults == null && r.kids == null && 'le persone'].filter(Boolean);
  voiceMsg(`Ho capito: ${parts.join(' · ')}.${miss.length ? ` Non ho capito ${miss.join(', ')}: completa a mano.` : ' Controlla e premi il pulsante in fondo.'}`, miss.length ? 'err' : 'ok');
}

function setMode(mode) {
  form.mode = mode === 'sede' ? 'sede' : 'link';
  $('paymode').querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.mode === form.mode)));
  if (!editingId) { depTouched = false; if (form.mode === 'sede') $('f-dep').value = ''; }
  if (!editingId) {
    const sede = form.mode === 'sede';
    $('create-btn').textContent = sede ? 'Salva prenotazione' : 'Crea link di pagamento';
    $('form-title').innerHTML = sede ? 'Nuova prenotazione <em>in sede</em>' : 'Crea un <em>link di pagamento</em>';
    $('form-sub').textContent = sede ? 'Per chi prenota o paga in masseria: nessun link da mandare, la prenotazione va subito nell\'elenco.' : 'Compila i dati: il cliente riceverà una pagina con il riepilogo, il menù e il pulsante per pagare l\'acconto.';
  }
  updatePreview();
}

function resetForm() {
  editingId = null; depTouched = false;
  $('paymode').classList.remove('locked');
  $('v-text').value = ''; $('v-res').classList.add('hidden');
  form.eventId = form.eventId || (cfg.events[0] && cfg.events[0].id);
  $('new-form').reset();
  $('f-adults').value = 2; $('f-kids').value = 0;
  $('form-title').innerHTML = 'Crea un <em>link di pagamento</em>';
  $('form-sub').textContent = 'Compila i dati: il cliente riceverà una pagina con il riepilogo, il menù e il pulsante per pagare l\'acconto.';
  $('create-btn').textContent = 'Crea link di pagamento';
  $('edit-cancel').classList.add('hidden');
  msg($('form-err'), '', 'err');
  renderEvPick(); setMode(form.mode);
}

function readForm() {
  const ev = evById(form.eventId);
  const adults = Math.max(0, parseInt($('f-adults').value, 10) || 0);
  const kids = Math.max(0, parseInt($('f-kids').value, 10) || 0);
  const c = ev ? calc(ev, adults, kids) : { total: 0, deposit: 0 };
  const deposit = form.mode === 'sede' || depTouched ? toCents($('f-dep').value) : c.deposit;
  return { ev, adults, kids, total: c.total, calcDeposit: c.deposit, deposit };
}

function updatePreview() {
  const f = readForm(); const ev = f.ev; if (!ev) return;
  $('q-adult-p').textContent = `${eur(ev.priceAdult)} · acconto ${eur(ev.depositAdult)}`;
  $('q-kid-lbl').textContent = childLabel();
  $('q-kid-p').textContent = `${eur(ev.priceChild)} · ${Number(ev.depositChild) ? `acconto ${eur(ev.depositChild)}` : 'senza acconto'}`;
  const sede = form.mode === 'sede';
  if (!depTouched && !sede) $('f-dep').value = fromCents(f.calcDeposit);
  const dA = Number(ev.depositAdult) || 0, dC = Number(ev.depositChild) || 0;
  const rule = dA === dC ? `${eur(dA)} a persona` : !dC ? `${eur(dA)} × adulto, ${childLabel().toLowerCase()} senza acconto` : `${eur(dA)} × adulto, ${eur(dC)} × ${childLabel().toLowerCase()}`;
  $('dep-calc').textContent = sede ? `Lascia vuoto se non ha anticipato niente. Acconto previsto: ${eur(f.calcDeposit)} (${rule})` : `Calcolato: ${eur(f.calcDeposit)} (${rule})`;
  $('dep-reset').classList.toggle('hidden', sede || !depTouched || f.deposit === f.calcDeposit);

  const name = $('f-nome').value.trim().split(/\s+/)[0];
  $('p-name').textContent = name || '…';
  $('p-title').textContent = ev.title;
  $('p-when').textContent = whenOf(ev);
  let rows = '';
  if (f.adults) rows += `<div class="row"><span>${f.adults} × Adulti</span><b>${eur(f.adults * ev.priceAdult)}</b></div>`;
  if (f.kids) rows += `<div class="row"><span>${f.kids} × ${esc(childLabel())}</span><b>${eur(f.kids * ev.priceChild)}</b></div>`;
  rows += `<div class="row row--tot"><span>Totale</span><b>${eur(f.total)}</b></div>`;
  $('p-rows').innerHTML = rows;
  $('p-dep').textContent = eur(f.deposit);
  $('f-dep-lbl').textContent = sede ? 'Quanto ha anticipato (€)' : 'Acconto (€)';
  $('f-dep').placeholder = sede ? '0' : '';
  document.querySelector('.preview__dep > span').textContent = !sede ? 'Per confermare versa l\'acconto' : f.deposit ? 'Anticipo pagato in sede' : 'Nessun anticipo: paga in masseria';
  $('p-rest').textContent = `Il resto (${eur(Math.max(0, f.total - f.deposit))}) in masseria`;

  // capienza
  const used = bookings.filter(b => b.eventId === ev.id && b.status !== 'annullato' && b.id !== editingId)
    .reduce((s, b) => s + (Number(b.adults) || 0) + (Number(b.kids) || 0), 0);
  const cap = Number(ev.capacity) || 0;
  const tot = used + f.adults + f.kids;
  msg($('cap-warn'), cap && tot > cap ? `Attenzione: con questa prenotazione il ${ev.title} arriva a ${tot} persone su ${cap} posti (contando anche i link non ancora pagati).` : '', 'warn');
}

async function submitForm(e) {
  e.preventDefault();
  if (await checkVersion()) return msg($('form-err'), 'È uscita una nuova versione della dashboard: premi "Ricarica" in alto e poi crea il link.', 'err');
  const f = readForm(); const err = $('form-err');
  const nome = $('f-nome').value.trim(), tel = $('f-tel').value.trim();
  if (!f.ev) return msg(err, 'Scegli la festa.', 'err');
  if (!nome) { $('f-nome').focus(); return msg(err, 'Scrivi il nome del cliente.', 'err'); }
  if (f.adults + f.kids < 1) return msg(err, 'Indica almeno una persona.', 'err');
  const sede = form.mode === 'sede';
  if (!sede && f.deposit < 50) return msg(err, !f.adults && !depTouched ? `Con solo ${childLabel().toLowerCase()} non c'è acconto da pagare: aggiungi almeno un adulto oppure scrivi l'acconto a mano.` : 'L\'acconto deve essere di almeno € 0,50.', 'err');
  if (sede && f.deposit < 0) return msg(err, 'L\'acconto non può essere negativo.', 'err');
  if (f.deposit > f.total) return msg(err, 'L\'acconto non può essere più alto del totale.', 'err');
  msg(err, '', 'err');

  const data = {
    eventId: f.ev.id, eventTitle: f.ev.title, eventSub: f.ev.sub || '', eventLabel: f.ev.label || '',
    nome, tel, adults: f.adults, kids: f.kids,
    priceAdult: Number(f.ev.priceAdult) || 0, priceChild: Number(f.ev.priceChild) || 0,
    total: f.total, deposit: f.deposit,
    noteCliente: $('f-note-c').value.trim(), noteInterne: $('f-note-i').value.trim(),
    updatedAt: new Date().toISOString(),
  };
  if (sede) {
    const prev = bookings.find(b => b.id === editingId) || {};
    const st = prev.status === 'saldato' ? 'saldato' : f.deposit > 0 ? 'pagato' : 'da_pagare';
    Object.assign(data, { metodo: 'sede', status: st, paidOnline: false,
      paidAt: st === 'da_pagare' ? '' : (prev.paidAt || data.updatedAt),
      paidAmount: f.deposit });
  }
  const btn = $('create-btn'); btn.disabled = true; const txt = btn.textContent; btn.innerHTML = '<span class="spinner"></span> Salvo…';
  try {
    let id = editingId;
    if (id) await setFields(`${COLL}/${id}`, data, { mustExist: true });
    else { id = newId(); await setFields(`${COLL}/${id}`, { status: 'da_pagare', ...data, createdAt: data.updatedAt }); }
    const saved = { ...(bookings.find(b => b.id === id) || { status: 'da_pagare' }), ...data, id };
    bookings = [saved, ...bookings.filter(b => b.id !== id)];
    if (sede) {
      toast(`${editingId ? 'Modifiche salvate' : 'Prenotazione salvata'}: ${saved.nome}`);
      resetForm(); showTab('lista'); renderList(); renderStats();
    } else showCreated(saved, !!editingId);
    editingId = null;
    refresh();
  } catch (ex) {
    msg(err, 'Non sono riuscito a salvare: ' + ex.message + '. Riprova.', 'err');
  } finally { btn.disabled = false; btn.textContent = txt; }
}

function showCreated(b, edited) {
  $('new-form-wrap').classList.add('hidden');
  $('created').classList.remove('hidden');
  $('c-title').innerHTML = `${edited ? 'Link aggiornato per' : 'Link per'} <em>${esc(b.nome)}</em>`;
  $('c-sum').textContent = `${b.eventTitle} · ${people(b, childLabel())} · totale ${eur(b.total)} · acconto ${eur(b.deposit)}`;
  $('c-link').value = linkFor(b.id);
  $('c-wa').href = waLink(b);
  $('c-wa').textContent = waNumber(b.tel) ? 'Invia su WhatsApp' : 'Condividi su WhatsApp';
  $('c-open').href = linkFor(b.id);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function startEdit(b) {
  showTab('nuovo');
  $('created').classList.add('hidden'); $('new-form-wrap').classList.remove('hidden');
  editingId = b.id; form.eventId = b.eventId;
  $('f-nome').value = b.nome || ''; $('f-tel').value = b.tel || '';
  $('f-adults').value = b.adults || 0; $('f-kids').value = b.kids || 0;
  $('f-note-c').value = b.noteCliente || ''; $('f-note-i').value = b.noteInterne || '';
  const ev = evById(b.eventId);
  depTouched = !ev || calc(ev, b.adults, b.kids).deposit !== b.deposit;
  $('f-dep').value = fromCents(b.deposit);
  $('form-title').innerHTML = `Modifica <em>${esc(b.nome)}</em>`;
  $('form-sub').textContent = 'Il link resta lo stesso: il cliente vedrà subito i dati aggiornati.';
  $('create-btn').textContent = 'Salva modifiche';
  $('edit-cancel').classList.remove('hidden');
  if (isSede(b)) {
    depTouched = true; $('f-dep').value = Number(b.paidAmount || b.deposit) ? fromCents(b.paidAmount || b.deposit) : '';
    $('form-sub').textContent = 'Prenotazione in sede: puoi cambiare i dati e quanto ha anticipato.';
  }
  $('paymode').classList.add('locked');
  renderEvPick(); setMode(isSede(b) ? 'sede' : 'link');
}

/* ═══ PRENOTAZIONI ═══ */
function bindList() {
  ['flt-ev', 'flt-st'].forEach(id => $(id).addEventListener('change', renderList));
  $('flt-q').addEventListener('input', renderList);
  $('btn-refresh').addEventListener('click', () => refresh(true));
  $('btn-add-sede').addEventListener('click', () => {
    resetForm(); setMode('sede'); showTab('nuovo');
    $('created').classList.add('hidden'); $('new-form-wrap').classList.remove('hidden');
    window.scrollTo(0, 0); $('f-nome').focus({ preventScroll: true });
  });
  $('btn-csv').addEventListener('click', exportCsv);
  $('btn-del-cancelled').addEventListener('click', deleteCancelled);
  $('flt-ev').innerHTML = '<option value="">Tutte le feste</option>' + cfg.events.map(e => `<option value="${esc(e.id)}">${esc(e.title)}</option>`).join('');
  document.addEventListener('click', e => { document.querySelectorAll('details.more[open]').forEach(d => { if (!d.contains(e.target)) d.removeAttribute('open'); }); });
}

async function refresh(manual) {
  checkVersion();
  try {
    const all = await listDocs(COLL);
    bookings = all.filter(b => b.eventId).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    renderStats(); renderList(); updatePreview();
    if (manual) toast('Elenco aggiornato');
  } catch (e) {
    if (manual || !bookings.length) $('list').innerHTML = `<div class="empty">Non riesco a leggere le prenotazioni: ${esc(e.message)}. Riprova.</div>`;
  }
  const waiting = bookings.filter(b => b.status === 'da_pagare').length;
  $('tab-n').textContent = waiting ? waiting : '';
}

function renderStats() {
  $('stats').innerHTML = cfg.events.map(ev => {
    const list = bookings.filter(b => b.eventId === ev.id);
    const sum = (arr, f) => arr.reduce((s, b) => s + f(b), 0);
    const ppl = b => (Number(b.adults) || 0) + (Number(b.kids) || 0);
    const conf = list.filter(b => b.status === 'pagato' || b.status === 'saldato');
    const wait = list.filter(b => b.status === 'da_pagare');
    const confP = sum(conf, ppl), waitP = sum(wait, ppl), cap = Number(ev.capacity) || 0;
    const incassati = sum(conf, b => Number(b.paidAmount || b.deposit) || 0);
    const daSaldare = sum(list.filter(b => b.status === 'pagato'), b => Math.max(0, (Number(b.total) || 0) - (Number(b.paidAmount || b.deposit) || 0)));
    const pct = x => cap ? Math.min(100, x / cap * 100) : 0;
    return `<article class="stat">
      <h3>${esc(ev.title)}</h3>
      <div class="stat__cap"><b>${confP}</b><span>confermati${cap ? ` su ${cap} posti` : ''}</span></div>
      <div class="stat__bar"><i style="width:${pct(confP)}%"></i><i style="width:${pct(waitP)}%"></i></div>
      <div class="stat__rows">
        <div><span>In attesa di pagamento</span><b>${wait.length} link · ${waitP} pers.</b></div>
        <div><span>Acconti incassati</span><b>${eur(incassati)}</b></div>
        <div><span>Da incassare in masseria</span><b>${eur(daSaldare)}</b></div>
      </div>
    </article>`;
  }).join('');
}

function filtered() {
  const ev = $('flt-ev').value, st = $('flt-st').value, q = $('flt-q').value.trim().toLowerCase();
  return bookings.filter(b => (!ev || b.eventId === ev) && (st === 'tutte' || (st ? b.status === st : b.status !== 'annullato'))
    && (!q || String(b.nome || '').toLowerCase().includes(q) || String(b.tel || '').replace(/\s/g, '').includes(q.replace(/\s/g, ''))));
}

function renderList() {
  const nCanc = bookings.filter(b => b.status === 'annullato').length;
  $('btn-del-cancelled').classList.toggle('hidden', !nCanc);
  $('btn-del-cancelled').textContent = `Elimina le annullate (${nCanc})`;
  const list = filtered();
  if (!list.length) {
    $('list').innerHTML = `<div class="empty">${bookings.length ? (bookings.every(b => b.status === 'annullato') && !$('flt-st').value ? 'Nessuna prenotazione attiva. Le annullate le trovi scegliendo "Tutte, anche annullate" nel filtro.' : 'Nessuna prenotazione con questi filtri.') : 'Ancora nessuna prenotazione. Creala dalla scheda <b>＋ Nuova prenotazione</b> o con <b>＋ Prenotazione in sede</b>.'}</div>`;
    return;
  }
  $('list').innerHTML = list.map(b => {
    const st = STATUS[b.status] ? b.status : 'da_pagare';
    const created = b.createdAt ? new Date(b.createdAt).toLocaleDateString('it-IT', { day: '2-digit', month: 'short' }) : '';
    const paid = b.paidAt ? ` · ${new Date(b.paidAt).toLocaleDateString('it-IT', { day: '2-digit', month: 'short' })}` : '';
    const sede = isSede(b);
    const more = [];
    if (st === 'da_pagare' || (sede && st !== 'annullato')) more.push(['edit', 'Modifica']);
    if (st === 'da_pagare' && !sede) more.push(['paid', 'Segna acconto pagato (es. bonifico)']);
    if (st === 'pagato') more.push(['saldato', 'Segna saldato']);
    if (st === 'pagato' && !sede) more.push(['unpaid', 'Riporta "in attesa di pagamento"']);
    if (st === 'saldato') more.push(['paid', 'Riporta "acconto pagato"']);
    if (st !== 'annullato') more.push(['cancel', 'Annulla prenotazione']);
    if (st === 'annullato') more.push(['restore', 'Riattiva'], ['delete', 'Elimina definitivamente']);
    if (st === 'da_pagare') more.push(['delete', 'Elimina definitivamente']);
    return `<article class="bk bk--${st}" data-id="${esc(b.id)}">
      <div>
        <div class="bk__name">${esc(b.nome)}</div>
        <div class="bk__tel">${b.tel ? `<a href="${telHref(b.tel)}">${esc(b.tel)}</a>` : 'nessun telefono'}${created ? ` · creato il ${created}` : ''}</div>
      </div>
      <div>
        <div class="bk__ev">${esc(b.eventTitle)}</div>
        <div class="bk__pp">${esc(people(b, childLabel()))}</div>
      </div>
      <div class="bk__money">
        <div>Acconto <b>${eur(b.paidAmount || b.deposit)}</b> / ${eur(b.total)}</div>
        <span class="badge badge--${st}">${sede && st === 'da_pagare' ? 'Da pagare in sede' : STATUS[st]}${paid}</span>${sede && st !== 'da_pagare' ? '<span class="badge badge--sede">In sede</span>' : ''}
      </div>
      <div class="bk__acts">
        ${st === 'da_pagare' && sede ? `<button class="ibtn ibtn--ok" data-act="edit">Segna anticipo</button>` : ''}
        ${st === 'da_pagare' && !sede ? `<button class="ibtn" data-act="copy">Copia link</button><a class="ibtn ibtn--wa" href="${esc(waLink(b))}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
        ${st === 'pagato' ? `<button class="ibtn ibtn--ok" data-act="saldato">€ Saldato</button>` : ''}
        ${st === 'annullato' ? `<button class="ibtn ibtn--del" data-act="delete">Elimina</button>` : ''}
        ${st !== 'da_pagare' && st !== 'annullato' ? `<a class="ibtn" href="${esc(linkFor(b.id))}" target="_blank" rel="noopener">Pagina</a>` : ''}
        <details class="more"><summary class="ibtn" aria-label="Altre azioni">⋯</summary><div class="more__menu">
          ${st === 'da_pagare' && !sede ? `<button data-act="open">Apri la pagina del cliente</button>` : ''}
          ${more.map(([a, l]) => `<button data-act="${a}"${a === 'delete' || a === 'cancel' ? ' class="danger"' : ''}>${l}</button>`).join('')}
        </div></details>
      </div>
      ${b.noteCliente || b.noteInterne ? `<div class="bk__notes">${b.noteInterne ? `📝 ${esc(b.noteInterne)}` : ''}${b.noteInterne && b.noteCliente ? ' · ' : ''}${b.noteCliente ? `Al cliente: ${esc(b.noteCliente)}` : ''}</div>` : ''}
    </article>`;
  }).join('');
  $('list').querySelectorAll('[data-act]').forEach(btn => btn.addEventListener('click', () => action(btn.closest('.bk').dataset.id, btn.dataset.act)));
}

async function action(id, act) {
  const b = bookings.find(x => x.id === id); if (!b) return;
  document.querySelectorAll('details.more[open]').forEach(d => d.removeAttribute('open'));
  if (act === 'copy') return copy(linkFor(id));
  if (act === 'open') return window.open(linkFor(id), '_blank', 'noopener');
  if (act === 'edit') return startEdit(b);
  const now = new Date().toISOString();
  const changes = {
    paid: { status: 'pagato', paidAt: b.paidAt || now },
    unpaid: { status: 'da_pagare', paidAt: '', paidAmount: 0 },
    saldato: { status: 'saldato', saldatoAt: now },
    cancel: { status: 'annullato', cancelledAt: now },
    restore: { status: 'da_pagare' },
  }[act];
  try {
    if (act === 'cancel' && !confirm(`Annullare la prenotazione di ${b.nome}? Il link non permetterà più di pagare.`)) return;
    if (act === 'unpaid' && !confirm(`Riportare ${b.nome} a "in attesa di pagamento"? Usalo solo se l'acconto non è stato davvero pagato.`)) return;
    if (act === 'delete') {
      if (!confirm(`Eliminare definitivamente la prenotazione di ${b.nome}?${b.status === 'da_pagare' ? ' Il link che le hai mandato non funzionerà più.' : ''}`)) return;
      await deleteDoc(`${COLL}/${id}`);
      bookings = bookings.filter(x => x.id !== id);
      toast('Prenotazione eliminata');
    } else if (changes) {
      await setFields(`${COLL}/${id}`, { ...changes, updatedAt: now }, { mustExist: true });
      Object.assign(b, changes);
      toast({ paid: 'Segnato come pagato', unpaid: 'Riportato in attesa', saldato: 'Segnato come saldato', cancel: 'Prenotazione annullata', restore: 'Prenotazione riattivata' }[act]);
    }
    renderStats(); renderList();
    $('tab-n').textContent = bookings.filter(x => x.status === 'da_pagare').length || '';
  } catch (e) { alert('Operazione non riuscita: ' + e.message); }
}

async function deleteCancelled() {
  const list = bookings.filter(b => b.status === 'annullato');
  if (!list.length) return;
  if (!confirm(`Eliminare definitivamente ${list.length === 1 ? 'la prenotazione annullata' : `le ${list.length} prenotazioni annullate`}? Non si possono recuperare.`)) return;
  const btn = $('btn-del-cancelled'); btn.disabled = true;
  let ok = 0;
  for (const b of list) {
    try { await deleteDoc(`${COLL}/${b.id}`); ok++; bookings = bookings.filter(x => x.id !== b.id); } catch (e) { console.warn(e); }
  }
  btn.disabled = false;
  renderStats(); renderList();
  toast(ok === list.length ? `${ok === 1 ? 'Prenotazione eliminata' : `${ok} prenotazioni eliminate`}` : `Eliminate ${ok} su ${list.length}: riprova per le altre`);
}

function exportCsv() {
  const cols = ['Creata', 'Festa', 'Nome', 'Telefono', 'Adulti', childLabel(), 'Totale €', 'Acconto €', 'Da saldare €', 'Stato', 'Pagamento', 'Pagato il', 'Nota cliente', 'Note interne', 'Link'];
  const d = s => s ? new Date(s).toLocaleString('it-IT') : '';
  const n = c => ((Number(c) || 0) / 100).toFixed(2).replace('.', ',');
  const rows = filtered().map(b => {
    const dep = Number(b.paidAmount || b.deposit) || 0;
    const rest = b.status === 'saldato' || b.status === 'annullato' ? 0 : Math.max(0, (Number(b.total) || 0) - (b.status === 'da_pagare' ? 0 : dep));
    return [d(b.createdAt), b.eventTitle, b.nome, b.tel, b.adults, b.kids, n(b.total), n(b.deposit), n(rest), STATUS[b.status] || b.status, isSede(b) ? 'In sede' : 'Online', d(b.paidAt), b.noteCliente, b.noteInterne, linkFor(b.id)];
  });
  const csv = [cols, ...rows].map(r => r.map(v => {
    let s = String(v ?? '');
    if (/^[=@\t\r]|^[+\-](?![\d\s])/.test(s)) s = "'" + s;
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `prenotazioni-feste-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ═══ FESTE E MENÙ ═══ */
function renderEvEditor() {
  $('ev-editor').innerHTML = cfg.events.map((ev, i) => `
    <div class="evbox" data-i="${i}">
      <h3>${esc(ev.title)}</h3>
      <div class="evbox__grid3">
        <div class="field"><label>Nome della festa</label><input data-f="title" value="${esc(ev.title)}"></div>
        <div class="field"><label>Data</label><input data-f="label" value="${esc(ev.label)}" placeholder="25 DICEMBRE"></div>
        <div class="field"><label>Giorno e orario</label><input data-f="sub" value="${esc(ev.sub)}" placeholder="Venerdì · pranzo dalle 13:00"></div>
      </div>
      <div class="evbox__grid">
        <div class="field"><label>Prezzo adulto €</label><input data-f="priceAdult" data-money type="number" min="0" step="0.01" value="${fromCents(ev.priceAdult)}"></div>
        <div class="field"><label>Prezzo ${esc(childLabel().toLowerCase())} €</label><input data-f="priceChild" data-money type="number" min="0" step="0.01" value="${fromCents(ev.priceChild)}"></div>
        <div class="field"><label>Acconto adulto €</label><input data-f="depositAdult" data-money type="number" min="0" step="0.01" value="${fromCents(ev.depositAdult)}"></div>
        <div class="field"><label>Acconto ${esc(childLabel().toLowerCase())} €</label><input data-f="depositChild" data-money type="number" min="0" step="0.01" value="${fromCents(ev.depositChild)}"></div>
        <div class="field"><label>Posti disponibili</label><input data-f="capacity" type="number" min="0" step="1" value="${Number(ev.capacity) || 0}"></div>
      </div>
      <div class="field" style="margin-top:.8rem"><label>Menù</label><textarea data-f="menu">${esc(ev.menu)}</textarea></div>
    </div>`).join('');
}

$('ev-save').addEventListener('click', async () => {
  const events = cfg.events.map((ev, i) => {
    const box = document.querySelector(`.evbox[data-i="${i}"]`); const out = { ...ev };
    box.querySelectorAll('[data-f]').forEach(inp => {
      const k = inp.dataset.f;
      out[k] = inp.hasAttribute('data-money') ? toCents(inp.value) : inp.type === 'number' ? Math.max(0, parseInt(inp.value, 10) || 0) : inp.value.trim();
    });
    return out;
  });
  const bad = events.find(e => e.depositAdult > e.priceAdult || e.depositChild > e.priceChild);
  if (bad) return msg($('ev-msg'), `${bad.title}: l'acconto non può essere più alto del prezzo.`, 'err');
  try {
    await saveCfg({ events });
    msg($('ev-msg'), 'Feste e menù salvati.', 'ok');
    renderEvPick(); updatePreview(); renderStats();
    $('flt-ev').innerHTML = '<option value="">Tutte le feste</option>' + cfg.events.map(e => `<option value="${esc(e.id)}">${esc(e.title)}</option>`).join('');
  } catch (e) { msg($('ev-msg'), 'Salvataggio non riuscito: ' + e.message, 'err'); }
});

/* ═══ IMPOSTAZIONI ═══ */
function fillSettings() {
  $('s-phone').value = cfg.contactPhone || '';
  $('s-child').value = cfg.childLabel || '';
  $('s-address').value = cfg.address || '';
  $('s-terms').value = cfg.depositTerms || '';
}
function bindSettings() {
  $('s-save').addEventListener('click', async () => {
    try {
      await saveCfg({ contactPhone: $('s-phone').value.trim(), childLabel: $('s-child').value.trim() || 'Menù baby', address: $('s-address').value.trim(), depositTerms: $('s-terms').value.trim() });
      msg($('s-msg'), 'Impostazioni salvate.', 'ok'); updatePreview();
    } catch (e) { msg($('s-msg'), 'Salvataggio non riuscito: ' + e.message, 'err'); }
  });
  $('pw-save').addEventListener('click', async () => {
    const a = $('pw1').value, b = $('pw2').value;
    if (a.length < 8) return msg($('pw-msg'), 'La password deve avere almeno 8 caratteri.', 'err');
    if (a !== b) return msg($('pw-msg'), 'Le due password non coincidono.', 'err');
    try {
      const h = await sha256(a);
      await saveCfg({ adminPwHash: h });
      sessionStorage.setItem(AUTH_KEY, h);
      $('pw1').value = $('pw2').value = '';
      msg($('pw-msg'), 'Password cambiata. Usa la nuova password dal prossimo accesso.', 'ok');
    } catch (e) { msg($('pw-msg'), 'Non riuscito: ' + e.message, 'err'); }
  });
}
