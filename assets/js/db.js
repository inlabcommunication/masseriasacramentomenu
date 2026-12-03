/* Accesso a Firestore tramite API REST (stesso progetto Firebase della masseria). */
export const PROJECT = 'festa-della-birra-sacramento';
export const API_KEY = 'AIzaSyCMnr5Ptx1a41R2sGH73lI3EtrUN41lmU8';
export const CONFIG_PATH = 'config/natale2026';   // feste, menù, prezzi, password
export const COLL = 'feste2026';                  // prenotazioni create dalla dashboard

const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;

export function toFs(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toFs) } };
  if (typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
  return { stringValue: String(v) };
}

export function fromFs(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromFs);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromFs(x)]));
  return null;
}

const docToObj = d => ({ ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, fromFs(v)])), id: d.name.split('/').pop() });

async function req(url, opts = {}) {
  const r = await fetch(url, opts);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('Database non raggiungibile (' + r.status + ')');
  return r.status === 204 ? {} : r.json();
}

/** Legge un documento ("collezione/id"). Restituisce null se non esiste. */
export async function getDoc(path) {
  const d = await req(`${BASE}/${path}?key=${API_KEY}`);
  return d ? docToObj(d) : null;
}

/** Scrive solo i campi indicati (gli altri restano com'erano). */
export async function setFields(path, obj, { mustExist = false } = {}) {
  const mask = Object.keys(obj).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
  const cond = mustExist ? '&currentDocument.exists=true' : '';
  const body = JSON.stringify({ fields: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, toFs(v)])) });
  const d = await req(`${BASE}/${path}?key=${API_KEY}&${mask}${cond}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
  if (!d) throw new Error('Documento non trovato');
  return docToObj(d);
}

/** Tutti i documenti di una collezione. */
export async function listDocs(coll) {
  const out = []; let token = '';
  do {
    const d = await req(`${BASE}/${coll}?key=${API_KEY}&pageSize=300${token ? '&pageToken=' + encodeURIComponent(token) : ''}`);
    if (!d) break;
    (d.documents || []).forEach(x => out.push(docToObj(x)));
    token = d.nextPageToken || '';
  } while (token);
  return out;
}

export async function deleteDoc(path) {
  await req(`${BASE}/${path}?key=${API_KEY}`, { method: 'DELETE' });
}
