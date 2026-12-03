/* Lettura e scrittura delle prenotazioni su Firestore (API REST), lato server. */
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'festa-della-birra-sacramento';
const API_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyCMnr5Ptx1a41R2sGH73lI3EtrUN41lmU8';
const COLL = 'feste2026'; // deve coincidere con COLL in assets/js/db.js
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

const ID_RE = /^[A-Za-z0-9]{10,40}$/;

function fromFs(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFs);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromFs(x)]));
  return null;
}
function toFs(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  return { stringValue: String(v) };
}

async function getBooking(id) {
  if (!ID_RE.test(String(id || ''))) return null;
  const r = await fetch(`${BASE}/${COLL}/${id}?key=${API_KEY}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('Firestore ' + r.status);
  const d = await r.json();
  return Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, fromFs(v)]));
}

async function updateBooking(id, fields) {
  if (!ID_RE.test(String(id || ''))) throw new Error('id non valido');
  const mask = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const body = JSON.stringify({ fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toFs(v)])) });
  const r = await fetch(`${BASE}/${COLL}/${id}?key=${API_KEY}&${mask}&currentDocument.exists=true`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
  if (!r.ok) throw new Error('Firestore ' + r.status);
}

function siteUrl(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, '');
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `https://${host}`;
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch (e) { return {}; } }
  return {};
}

module.exports = { getBooking, updateBooking, siteUrl, readBody, ID_RE };
