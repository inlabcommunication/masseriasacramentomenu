/* Legge la configurazione delle feste da Firestore (API REST), lato server.
   Così prezzi e acconti li decide il server e non il browser del cliente. */

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'festa-della-birra-sacramento';
const API_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyCMnr5Ptx1a41R2sGH73lI3EtrUN41lmU8';
const CONFIG_DOC = 'natale2026'; // deve coincidere con CONFIG_DOC in assets/js/storage.js

function fromFs(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFs);
  if ('mapValue' in v) {
    const o = {};
    for (const [k, x] of Object.entries(v.mapValue.fields || {})) o[k] = fromFs(x);
    return o;
  }
  return null;
}

async function loadConfig() {
  const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/config/${CONFIG_DOC}?key=${API_KEY}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('Configurazione non disponibile (' + r.status + ')');
  const data = await r.json();
  const cfg = {};
  for (const [k, v] of Object.entries(data.fields || {})) cfg[k] = fromFs(v);
  return cfg;
}

function toInt(v, min, max) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

module.exports = { loadConfig, toInt };
