/* ═══════════════════════════════════════════════
   storage.js — Dati: Firebase Firestore + fallback localStorage
   Masseria Sacramento · Natale e Capodanno
   ───────────────────────────────────────────────
   Senza Firebase il sito funziona lo stesso, ma i dati restano
   solo nel browser in uso (utile per prova/demo).
═══════════════════════════════════════════════ */

// ── CONFIG FIREBASE ──────────────────────────────
// Stesso progetto della Festa della Birra: le prenotazioni dell'estate
// restano nello storico "Clienti" della dashboard.
const firebaseConfig = {
  apiKey:            "AIzaSyCMnr5Ptx1a41R2sGH73lI3EtrUN41lmU8",
  authDomain:        "festa-della-birra-sacramento.firebaseapp.com",
  projectId:         "festa-della-birra-sacramento",
  storageBucket:     "festa-della-birra-sacramento.firebasestorage.app",
  messagingSenderId: "95344877116",
  appId:             "1:95344877116:web:68e8656345697fae1b6d39"
};
// ──────────────────────────────────────────────────

// Documento di configurazione dedicato alle feste (non tocca quello della birra).
// Deve coincidere con CONFIG_DOC in api/_config.js.
export const CONFIG_DOC = 'natale2026';

const CONFIGURED = !firebaseConfig.projectId.startsWith("INSERISCI");
const LS = { bookings: 'ms_bookings', cfg: 'ms_cfg_natale' };

/* ── MENÙ DI ESEMPIO ──
   Formato: "# Titolo portata", poi un piatto per riga.
   Le righe che iniziano con ">" sono note (es. bevande incluse).
   Si modificano da Dashboard → Impostazioni → Feste e menù. */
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
    priceAdult: 6000, priceChild: 3000, depositAdult: 2000, depositChild: 1000, capacity: 200, menu: MENU_CAPODANNO },
];

// SHA-256 di "sacramento2026" (password predefinita: cambiala dalla dashboard)
const DEFAULT_PW_HASH = 'cc3389cf4e531b8b9e94caa58a6a0076750552a5fb11923fb7c001245bc373c1';

export const DEFAULT_CFG = {
  events:        DEFAULT_EVENTS,
  childAge:      'dai 4 ai 12 anni',
  freeAge:       'sotto i 4 anni',
  onlinePayment: false,     // true quando STRIPE_SECRET_KEY è impostata su Vercel
  paymentLink:   '',
  pixelId:       '',
  adminPwHash:   DEFAULT_PW_HASH,
  contactPhone:  '328 143 3143',
  address:       'C.da Sacramento S.S. 7 — Palagianello (TA)',
  depositTerms:  "L'acconto conferma il tuo posto e viene scalato dal totale: il resto si salda in masseria il giorno della festa. Per modifiche o disdette chiama la masseria.",
};

let fb = null; // null = non inizializzato, false = non disponibile, oggetto = pronto

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout: ' + label)), ms))
  ]);
}

async function ensureFirebase() {
  if (fb !== null || !CONFIGURED) return fb;
  try {
    const appMod = await withTimeout(import("https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js"), 15000, 'firebase-app');
    const fs = await withTimeout(import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js"), 15000, 'firebase-firestore');
    const app = appMod.initializeApp(firebaseConfig);
    let _db;
    try { _db = fs.initializeFirestore(app, { experimentalAutoDetectLongPolling: true }); }
    catch (e) { _db = fs.getFirestore(app); }
    fb = { db: _db, fns: fs };
    MS.backend = 'cloud';
  } catch (e) {
    fb = false;
    MS.backend = 'local';
  }
  return fb;
}

const lsGet = () => { try { return JSON.parse(localStorage.getItem(LS.bookings) || '[]'); } catch (e) { return []; } };
const lsSet = (a) => localStorage.setItem(LS.bookings, JSON.stringify(a));

/* Hash della password (così non è salvata in chiaro nella configurazione) */
export async function hashPw(pw) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(pw)));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/* Totale e acconto di una prenotazione, in centesimi */
export function calcBooking(ev, adults, kids) {
  if (!ev) return { total: 0, deposit: 0, balance: 0 };
  const total = adults * (Number(ev.priceAdult) || 0) + kids * (Number(ev.priceChild) || 0);
  const deposit = adults * (Number(ev.depositAdult) || 0) + kids * (Number(ev.depositChild) || 0);
  return { total, deposit, balance: Math.max(0, total - deposit) };
}

export const MS = {
  backend: 'local',
  cfgFound: false,          // true se la configurazione esiste già nel cloud
  _cfg: { ...DEFAULT_CFG },

  /* ── CONFIG ── */
  async loadCfg() {
    const f = await ensureFirebase();
    try {
      if (!f) throw new Error('local');
      const { doc, getDoc } = f.fns;
      const snap = await withTimeout(getDoc(doc(f.db, 'config', CONFIG_DOC)), 12000, 'loadCfg');
      MS.cfgFound = snap.exists();
      MS._cfg = { ...DEFAULT_CFG, ...(snap.exists() ? snap.data() : {}) };
      MS.backend = 'cloud';
    } catch (e) {
      MS.backend = 'local';
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem(LS.cfg) || '{}'); } catch (_) {}
      MS._cfg = { ...DEFAULT_CFG, ...saved };
    }
    return MS._cfg;
  },
  cfg() { return MS._cfg; },
  async saveCfg(data) {
    MS._cfg = { ...MS._cfg, ...data };
    const f = await ensureFirebase();
    try {
      if (!f) throw new Error('local');
      const { doc, setDoc } = f.fns;
      await setDoc(doc(f.db, 'config', CONFIG_DOC), MS._cfg, { merge: true });
      MS.cfgFound = true;
    } catch (e) {
      localStorage.setItem(LS.cfg, JSON.stringify(MS._cfg));
    }
  },
  events() { return MS._cfg.events || []; },
  event(id) { return MS.events().find(e => e.id === id) || null; },

  /* ── PRENOTAZIONI ── */
  async getBookings() {
    const f = await ensureFirebase();
    try {
      if (!f) throw new Error('local');
      const { collection, getDocs, query, orderBy } = f.fns;
      const snap = await withTimeout(getDocs(query(collection(f.db, 'bookings'), orderBy('createdAt', 'desc'))), 12000, 'getBookings');
      return snap.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) {
      return lsGet().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    }
  },
  async addBooking(b) {
    const f = await ensureFirebase();
    try {
      if (!f) throw new Error('local');
      const { collection, addDoc } = f.fns;
      const ref = await addDoc(collection(f.db, 'bookings'), b);
      return ref.id;
    } catch (e) {
      const id = b.id || ('loc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7));
      const a = lsGet(); a.push({ ...b, id }); lsSet(a);
      return id;
    }
  },
  async updateBooking(id, data) {
    const f = await ensureFirebase();
    try {
      if (!f) throw new Error('local');
      const { doc, updateDoc } = f.fns;
      await updateDoc(doc(f.db, 'bookings', id), data);
    } catch (e) {
      const a = lsGet(); const i = a.findIndex(x => x.id === id);
      if (i > -1) { a[i] = { ...a[i], ...data }; lsSet(a); }
    }
  },
  async deleteBooking(id) {
    const f = await ensureFirebase();
    try {
      if (!f) throw new Error('local');
      const { doc, deleteDoc } = f.fns;
      await deleteDoc(doc(f.db, 'bookings', id));
    } catch (e) {
      lsSet(lsGet().filter(x => x.id !== id));
    }
  },

  /* ── CAPIENZA (per singola festa) ──
     Occupano un posto: acconto versato, acconto da versare, saldato.
     Le 'pending' (pagamento online non completato) NON contano. */
  occupies(b) { return b.payment === 'paid' || b.payment === 'da_saldare' || b.payment === 'saldato'; },
  countPeople(bks, eventId) {
    return bks
      .filter(b => MS.occupies(b) && (!eventId || b.day === eventId))
      .reduce((sum, b) => sum + (Number(b.people) || 0), 0);
  },
  capacity(eventId) {
    const ev = MS.event(eventId);
    return Number(ev && ev.capacity) || 200;
  },

  /* ── REAL-TIME (dashboard) ── */
  onBookingsChange(callback) {
    if (!fb) return () => {};
    try {
      const { collection, onSnapshot, query, orderBy } = fb.fns;
      return onSnapshot(
        query(collection(fb.db, 'bookings'), orderBy('createdAt', 'desc')),
        snap => callback(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      );
    } catch (e) { return () => {}; }
  },
};
