/* Feste, menù, prezzi e funzioni di calcolo condivise da dashboard e pagina cliente.
   Importi in CENTESIMI. I valori qui sono quelli di partenza: quelli veri stanno
   su Firestore e si modificano dalla dashboard (Feste e menù). */
import { getDoc, CONFIG_PATH } from './db.js';

const MENU_NATALE = `# Antipasti di terra
Crudo di Parma stagionato 24 mesi
Burratina croccante
Capocollo di Martina
Treccione
Fagottino di sfoglia con porcini, patate e scamorza affumicata
# Antipasti di mare
Ostriche gratinate
Polpette di polpo su vellutata allo zafferano
Mousse di baccalà con crostone di pane, fior di cappero e olive disidratate
Moscardini alla luciana in terracotta
# Primi
Cappelletti di brasciola saltati con bolognese di podolica e cialda di parmigiano al profumo di basilico
Risotto ai gamberi e salicornia
# Secondo
Ombrina all'acqua pazza, con patate al forno e insalata
> Frutta al piatto con dolce, caffè, amari e bevande inclusi`;

const MENU_SAN_SILVESTRO = `# Antipasti di terra
Crudo di Parma 24 mesi
Capocollo di Martina Franca
Burrata artigianale
Cestino di sfoglia con porcini, patate e scamorza affumicata
Involtino di melanzana con speck, rucola e scaglie di grana
# Antipasti di mare
Ostrica gratinata al profumo di limone
Insalata di mare
Cannolo di pane con baccalà mantecato, fior di cappero e olive disidratate
Tagliatella di seppia su vellutata di piselli
# Primi
Cappelletti di brasciola con ragù alla bolognese e cialda di parmigiano
Risotto con scampi, scorfano e salicornia
# Secondo
Turbante di branzino con gambero reale e contorno di giardiniera
# Per concludere
Cotechino con lenticchie
Frutta fresca di stagione
Dolce della casa
> Frutta al piatto con dolce, caffè, amari e bevande inclusi`;

const MENU_CAPODANNO = `# Antipasti
Tagliere di salumi e caciocavallo
Frittelle di verdure di stagione
Mozzarella fresca e capocollo di Martina Franca
# Primi
Cavatelli con funghi cardoncelli e salsiccia
Lasagnetta bianca alla zucca e provola
# Secondo
Arrosto misto di carne alla brace
Patate al forno e verdure grigliate
# Dolce
Tiramisù della casa e frutta secca
> Acqua, vino della casa, caffè e brindisi di buon anno inclusi`;

/* Prezzi e acconti in CENTESIMI. Valori di esempio: si cambiano in dashboard. */
const DEFAULT_EVENTS = [
  { id: '2026-12-25', key: 'natale',     title: 'Pranzo di Natale',       label: '25 DICEMBRE', sub: 'Venerdì · pranzo dalle 13:00',
    priceAdult: 7500, priceChild: 3500, depositAdult: 2000, depositChild: 1000, capacity: 200, menu: MENU_NATALE },
  { id: '2026-12-31', key: 'silvestro',  title: 'Cenone di San Silvestro', label: '31 DICEMBRE', sub: 'Giovedì · cena dalle 20:30',
    priceAdult: 10000, priceChild: 4000, depositAdult: 3000, depositChild: 1500, capacity: 200, menu: MENU_SAN_SILVESTRO },
  { id: '2027-01-01', key: 'capodanno',  title: 'Pranzo di Capodanno',     label: '1 GENNAIO',   sub: 'Venerdì · pranzo dalle 13:00',
    priceAdult: 7000, priceChild: 3500, depositAdult: 2000, depositChild: 1000, capacity: 200, menu: MENU_CAPODANNO },
];

// SHA-256 di "sacramento2026" (password predefinita: cambiala dalla dashboard)
const DEFAULT_PW_HASH = 'cc3389cf4e531b8b9e94caa58a6a0076750552a5fb11923fb7c001245bc373c1';

export const DEFAULT_CFG = {
  events: DEFAULT_EVENTS,
  adminPwHash: DEFAULT_PW_HASH,
  contactPhone: '328 143 3143',
  address: 'C.da Sacramento S.S. 7 — Palagianello (TA)',
  childLabel: 'Menù baby',
  depositTerms: "L'acconto conferma il tuo tavolo e viene scalato dal totale: il resto si salda in masseria il giorno della festa. Per modifiche o disdette chiama la masseria.",
};

/** Configurazione da Firestore, completata con i valori di partenza. */
export async function loadCfg() {
  let saved = null;
  try { saved = await getDoc(CONFIG_PATH); } catch (e) { console.warn(e); }
  const cfg = { ...DEFAULT_CFG };
  if (saved) for (const k of Object.keys(DEFAULT_CFG)) if (saved[k] !== undefined && saved[k] !== null && saved[k] !== '') cfg[k] = saved[k];
  if (!Array.isArray(cfg.events) || !cfg.events.length) cfg.events = DEFAULT_EVENTS;
  cfg._exists = !!saved;
  return cfg;
}

export const eur = c => '€ ' + ((Number(c) || 0) / 100).toLocaleString('it-IT', { minimumFractionDigits: (Number(c) || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function calc(ev, adults, kids) {
  const a = Math.max(0, Math.floor(adults) || 0), k = Math.max(0, Math.floor(kids) || 0);
  const total = a * (Number(ev.priceAdult) || 0) + k * (Number(ev.priceChild) || 0);
  const deposit = Math.min(total, a * (Number(ev.depositAdult) || 0) + k * (Number(ev.depositChild) || 0));
  return { total, deposit, balance: total - deposit };
}

/** "# Titolo" = portata, "> testo" = nota, ogni altra riga = piatto. */
export function parseMenu(text) {
  const sections = [], notes = []; let cur = null;
  String(text || '').split('\n').map(l => l.trim()).filter(Boolean).forEach(l => {
    if (l.startsWith('#')) { cur = { title: l.replace(/^#+\s*/, ''), items: [] }; sections.push(cur); }
    else if (l.startsWith('>')) notes.push(l.replace(/^>\s*/, ''));
    else { if (!cur) { cur = { title: '', items: [] }; sections.push(cur); } cur.items.push(l); }
  });
  return { sections, notes };
}

export function menuHtml(ev) {
  const { sections, notes } = parseMenu(ev.menu);
  return sections.map(s => `<div class="menu-sec">${s.title ? `<h4>${esc(s.title)}</h4>` : ''}<ul>${s.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>`).join('')
    + (notes.length ? `<div class="menu-notes">${notes.map(n => `<p>${esc(n)}</p>`).join('')}</div>` : '');
}

export const people = (b, childLabel = 'Menù baby') => {
  const p = [];
  if (b.adults) p.push(`${b.adults} ${b.adults === 1 ? 'adulto' : 'adulti'}`);
  if (b.kids) p.push(`${b.kids} ${childLabel.toLowerCase()}`);
  return p.join(' + ') || '—';
};

export async function sha256(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Codice casuale e non indovinabile per il link del cliente. */
export function newId() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const r = crypto.getRandomValues(new Uint8Array(22));
  return [...r].map(x => abc[x % abc.length]).join('');
}

export const linkFor = id => `${location.origin}/p/${id}`;
export const telHref = p => 'tel:+39' + String(p || '').replace(/\D/g, '').replace(/^39(?=\d{9,})/, '');
