/* Prenotazione a voce: dalla frase detta ("Natale a nome di Mario Rossi, 4 adulti e 2 bambini")
   ricava festa, nome, persone, telefono e anticipo. Tutto nel browser, nessun server. */

const NUM = {
  un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10,
  undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17, diciotto: 18,
  diciannove: 19, venti: 20, ventuno: 21, ventidue: 22, ventitre: 23, ventitré: 23, ventiquattro: 24, venticinque: 25,
  trenta: 30, quaranta: 40, cinquanta: 50, sessanta: 60, settanta: 70, ottanta: 80, novanta: 90, cento: 100,
};
const N = `(?<![a-zà-ù\\d])(\\d+(?:[.,]\\d+)?|${Object.keys(NUM).sort((a, b) => b.length - a.length).join('|')})`;
const toNum = s => (s in NUM ? NUM[s] : parseFloat(String(s).replace(',', '.')));

// parole che chiudono il nome
const STOP = /\s*(?:,|\.|;|\bper\b|\bcon\b|\bsiamo\b|\bsono\b|\bin\b|\bdi cui\b|\btelefono\b|\btel\b|\bcellulare\b|\bnumero\b|\bacconto\b|\banticipo\b|\bha\b|\bpaga\b|\bpagato\b|\be\s+(?=\d|un|uno|una|due|tre|quattro|cinque|sei|sette|otto|nove|dieci)|\d|\b(?:un|uno|una|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici)\b\s+(?:adult|person|bambin|bimb|baby|ragazz|piccol|grand)|\bnatale\b|\bcapodanno\b|\bsilvestro\b|\bcenone\b)/i;

const cap = s => s.replace(/(^|[\s'-])(\S)/g, (a, b, c) => b + c.toUpperCase());

export function parseVoice(text, events = []) {
  const raw = String(text || '').trim();
  const t = ' ' + raw.toLowerCase().replace(/[’']/g, "'") + ' ';
  const out = {};

  // festa
  const evKey = /silvestro|cenone|\b31\b|trentuno/.test(t) ? 'silvestro'
    : /capodanno|primo (?:dell'|del)?\s*anno|primo gennaio|\b1 gennaio\b|\bgennaio\b/.test(t) ? 'capodanno'
    : /natale|\b25\b|venticinque dicembre/.test(t) ? 'natale' : '';
  if (evKey) {
    const words = { natale: /natale/i, silvestro: /silvestro|cenone/i, capodanno: /capodanno|gennaio/i }[evKey];
    const ev = events.find(e => e.key === evKey) || events.find(e => words.test(`${e.title} ${e.label || ''}`));
    if (ev) out.eventId = ev.id;
  }

  // nome: "a nome di Mario Rossi", "nome Mario Rossi", "per Mario Rossi", "prenotazione di Mario Rossi"
  const pats = [/a\s+nome\s+(?:di\s+|del(?:la)?\s+)?(.+)/i, /\bnome\s+(?:di\s+)?(.+)/i, /prenotazione\s+(?:di|per)\s+(.+)/i, /\bper\s+(?:il\s+|la\s+)?(?:signor[ae]?\s+)?([a-zà-ù].+)/i];
  for (const re of pats) {
    const m = raw.match(re); if (!m) continue;
    let name = m[1].split(STOP)[0].replace(/\s+/g, ' ').trim().replace(/^(?:(?:di|del|della|il|la|signor[ae]?|sig\.?(?:ra)?)\s+)+/i, '');
    name = name.split(' ').slice(0, 4).join(' ');
    if (name && !/^\d/.test(name)) { out.nome = cap(name); break; }
  }

  // persone
  const grab = re => { const r = t.match(re); return r ? Math.round(toNum(r[1])) : null; };
  const kids = grab(new RegExp(`${N}\\s+(?:menù\\s+|menu\\s+)?(?:bambin[oaie]|bimb[oaie]|baby|piccol[oaie]|ragazzin[oaie]|neonat[oaie])`));
  const adults = grab(new RegExp(`${N}\\s+(?:adult[oie]|grand[ie])`));
  const persone = grab(new RegExp(`${N}\\s+person[ae]`)) ?? grab(new RegExp(`(?:siamo|saremo|sono|in)\\s+${N}\\b(?!\\s*(?:euro|€))`));
  if (adults != null) out.adults = adults;
  else if (persone != null) out.adults = Math.max(0, persone - (kids || 0));
  if (kids != null) out.kids = kids;

  // telefono: 9-11 cifre, anche dette a gruppi
  const digits = t.match(/(?:\+?39\s*)?(?<!\d)[03](?:[\s.-]?\d){8,10}(?!\d)/);
  if (digits) { const d = digits[0].replace(/\D/g, '').replace(/^39(?=\d{9,10}$)/, ''); if (d.length >= 9 && d.length <= 11) out.tel = d.replace(/^(\d{3})(\d{3})(\d+)$/, '$1 $2 $3'); }

  // anticipo / acconto
  const dep = t.match(new RegExp(`(?:acconto|anticipo|anticipato|lasciato|versato|pagato|caparra)\\s+(?:di\\s+|da\\s+)?${N}\\s*(?:euro|€)?`)) || t.match(new RegExp(`${N}\\s*(?:euro|€)\\s+(?:di\\s+)?(?:acconto|anticipo|caparra)`));
  if (dep) out.deposit = Math.round(toNum(dep[1]) * 100);

  // un numero da solo ("Natale Rossi 4") = numero di persone
  if (out.adults == null && out.kids == null) {
    const t2 = t.replace(/(?:\+?39\s*)?(?<!\d)[03](?:[\s.-]?\d){8,10}(?!\d)/g, ' ')
      .replace(new RegExp(`${N}\\s*(?:euro|€)`, 'g'), ' ')
      .replace(new RegExp(`(?:acconto|anticipo|anticipato|lasciato|versato|pagato|caparra)\\s+(?:di\\s+|da\\s+)?${N}`, 'g'), ' ')
      .replace(/\b(?:\d{1,2}|primo|venticinque|trentuno)\s+(?:dicembre|gennaio)\b/g, ' ').replace(/\b(?:25|31)\b/g, ' ');
    const nums = [...t2.matchAll(new RegExp(`${N}(?![a-zà-ù\\d])`, 'g'))].map(x => Math.round(toNum(x[1]))).filter(n => n >= 1 && n <= 150);
    if (nums.length === 1) out.adults = nums[0];
  }

  // nome senza "a nome di": tolgo festa, numeri, telefono, soldi e parole di servizio; quello che resta è il nome
  if (!out.nome) {
    const U = '(?:menù\\s+|menu\\s+)?(?:adult[oie]|grand[ie]|person[ae]|bambin[oaie]|bimb[oaie]|baby|piccol[oaie]|ragazzin[oaie]|neonat[oaie]|ospit[ie]|coperti|post[oi])';
    let r = t;
    const drop = [
      /(?:telefono|tel|cellulare|cell|numero)?\s*(?:\+?39\s*)?(?<!\d)[03](?:[\s.-]?\d){8,10}(?!\d)/g,
      new RegExp(`(?:ha\\s+)?(?:lasciato|versato|pagato|anticipato|acconto|anticipo|caparra)\\s+(?:di\\s+|da\\s+)?${N}\\s*(?:euro|€)?`, 'g'),
      new RegExp(`${N}\\s*(?:euro|€)`, 'g'),
      new RegExp(`${N}\\s+${U}`, 'g'),
      new RegExp(`(?:siamo|saremo|sono|in)\\s+(?:in\\s+)?${N}(?![a-zà-ù])`, 'g'),
      /(?:pranzo|cenone|cena)?\s*(?:di|del|della|per)?\s*(?:natale|san\s+silvestro|silvestro|capodanno|primo\s+(?:dell'\s*|del\s+)?anno)/g,
      /\b(?:\d{1,2}|primo|venticinque|trentuno)\s+(?:dicembre|gennaio)\b/g,
      /\b(?:in\s+sede|in\s+masseria|di\s+cui)\b/g,
      /\d+/g,
    ];
    drop.forEach(re => { r = r.replace(re, ' '); });
    const FILL = new Set(('a al alla nome di del della dei delle per prenotazione prenota prenotare prenotato prenotata vorrei voglio vuole '
      + 'il la lo i gli le l e ed o con cui che sono siamo saremo sarà signor signore signora sig sigra ha hanno '
      + 'contanti pos tavolo posti posto totale ok okay allora poi ciao tipo euro note nota numero telefono cellulare mi ci '
      + 'pranzo cena cenone dicembre gennaio anche tutti tutto paga pagato pagare lasciato versato acconto anticipo caparra '
      + 'adulti adulto bambini bambino persone persona menù menu baby più').split(' ').concat(Object.keys(NUM)));
    const words = r.split(/[\s,.;:!?]+/).filter(w => w && /^[a-zà-ù'-]{2,}$/.test(w) && !FILL.has(w));
    if (words.length) out.nome = cap(words.slice(0, 3).join(' '));
  }

  // in sede
  if (/in sede|in masseria|paga qui|pagato qui|ha lasciato|ha anticipato|contanti|\bpos\b/.test(t)) out.sede = true;
  return out;
}
