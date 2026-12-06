'use strict';
/*
 * Versione Pro comprata con carta o PayPal su Lemon Squeezy, senza Telegram:
 * l'acquirente riceve per email una chiave di licenza (un UUID) e la incolla nel
 * Preventivo, nello stesso campo del codice Pro. L'app usa l'API pubblica delle
 * licenze di Lemon Squeezy, che non vuole chiavi API (nessun segreto nell'app):
 *
 *   validate  controlla che la chiave sia del negozio e del prodotto dell'autore
 *             (Author.lemonStoreId / lemonProductId): chiavi di altri negozi no
 *   activate  la lega a questo computer (instance); il limite di computer per
 *             chiave si imposta sul prodotto in Lemon Squeezy
 *
 * All'avvio, con la Pro da chiave, l'app la ricontrolla (validate con l'instance):
 * se Lemon Squeezy risponde che non vale più (rimborso, chiave disattivata o
 * inventata) la Pro si toglie; senza rete resta com'è. È l'unico momento in cui
 * l'app contatta un server per la Pro, e solo se l'utente ha incollato una chiave.
 */
const { Author } = require('./store');

const API = 'https://api.lemonsqueezy.com/v1/licenses/';
const KEY_RE = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;

const isKey = (s) => KEY_RE.test(String(s || '').trim());
const configured = () => !!(Author.lemonStoreId && Author.lemonProductId);

/** risposta di Lemon Squeezy; lancia 'net' se non arriva una risposta definitiva */
async function call(action, fields, fetchImpl = fetch) {
  let r;
  try {
    r = await fetchImpl(API + action, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(fields).toString(),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error('net');
  }
  // 4xx con JSON = chiave sbagliata o limite raggiunto: è una risposta valida
  if (r.status >= 500 || r.status === 429) throw new Error('net');
  try {
    return await r.json();
  } catch {
    throw new Error('net');
  }
}

function ours(j) {
  const m = (j && j.meta) || {};
  return String(m.store_id) === String(Author.lemonStoreId) && String(m.product_id) === String(Author.lemonProductId);
}

/**
 * Attiva la chiave su questo computer.
 * → { ok: true, proKey: { key, instance } }  oppure  { ok: false, reason: 'bad'|'limit'|'net'|'off' }
 */
async function activate(input, instanceName, fetchImpl = fetch) {
  const key = String(input || '').trim();
  if (!isKey(key)) return { ok: false, reason: 'bad' };
  if (!configured()) return { ok: false, reason: 'off' };
  try {
    const v = await call('validate', { license_key: key }, fetchImpl);
    const status = v && v.license_key && v.license_key.status;
    if (!ours(v) || !status || status === 'disabled' || status === 'expired') return { ok: false, reason: 'bad' };
    const a = await call('activate', { license_key: key, instance_name: instanceName }, fetchImpl);
    if (!a || !a.activated || !ours(a) || !a.instance || !a.instance.id) {
      return { ok: false, reason: /limit/i.test(String((a && a.error) || '')) ? 'limit' : 'bad' };
    }
    return { ok: true, proKey: { key, instance: String(a.instance.id) } };
  } catch {
    return { ok: false, reason: 'net' };
  }
}

/** true = vale, false = non vale più (Lemon Squeezy lo dice), null = non si sa (rete) */
async function check(proKey, fetchImpl = fetch) {
  if (!proKey || !isKey(proKey.key) || !proKey.instance) return false;
  if (!configured()) return null;
  try {
    const j = await call('validate', { license_key: proKey.key, instance_id: proKey.instance }, fetchImpl);
    if (j && j.valid === true && ours(j)) return true;
    return false;
  } catch {
    return null;
  }
}

/** Pro da chiave già attivata (fra un controllo e l'altro si fida di quanto salvato) */
const hasKey = (proKey) => !!(proKey && isKey(proKey.key) && proKey.instance);

module.exports = { isKey, activate, check, hasKey };
