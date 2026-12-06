'use strict';
/*
 * Versione Pro per chi ha contribuito ai dati (stampanti, filamenti, traduzioni):
 * accesso con GitHub, senza server e senza segreti nell'app.
 *
 *   1. device flow di GitHub (Author.githubClientId, pubblico): l'app mostra un
 *      codice, l'utente lo inserisce su github.com/login/device e autorizza.
 *      Nessun permesso (scope vuoto): il token legge solo il profilo pubblico.
 *   2. GET api.github.com/user → nome utente.
 *   3. pro/contributors.json su main (generato da scripts/contributors.js dai
 *      crediti di data/): se il nome c'è, la Pro si attiva.
 *
 * All'avvio l'app ripete 2 e 3: se GitHub non riconosce più il token (accesso
 * revocato) o il nome non è più nell'elenco (contributo tolto da data/) la Pro si
 * toglie; senza rete, o con risposte inattese, resta com'è.
 */
const { Author } = require('./store');

const DEVICE = 'https://github.com/login/device/code';
const TOKEN = 'https://github.com/login/oauth/access_token';
const USER = 'https://api.github.com/user';
const LIST = 'https://raw.githubusercontent.com/emanueletech/3d-print-cost/main/pro/contributors.json';

const configured = () => !!Author.githubClientId;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function req(url, { body, token } = {}, fetchImpl = fetch) {
  let r;
  try {
    r = await fetchImpl(url, {
      method: body ? 'POST' : 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': '3D-Print-Cost',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
      cache: 'no-store',
    });
  } catch {
    throw new Error('net');
  }
  let json = null;
  try {
    json = await r.json();
  } catch {
    json = null;
  }
  return { status: r.status, json };
}

/** inizio del device flow → { device, code, url, interval, expires } oppure { error } */
async function start(fetchImpl = fetch) {
  if (!configured()) return { error: 'off' };
  try {
    const { status, json } = await req(DEVICE, { body: { client_id: Author.githubClientId, scope: '' } }, fetchImpl);
    if (status !== 200 || !json || !json.device_code || !json.user_code) return { error: 'net' };
    return {
      device: json.device_code,
      code: json.user_code,
      url: json.verification_uri || 'https://github.com/login/device',
      interval: Math.max(5, Number(json.interval) || 5),
      expires: Date.now() + (Number(json.expires_in) || 900) * 1000,
    };
  } catch {
    return { error: 'net' };
  }
}

/** aspetta che l'utente autorizzi → { token } oppure { error: 'denied'|'expired'|'net' } */
async function wait(flow, fetchImpl = fetch, nap = sleep, cancelled = () => false) {
  let interval = flow.interval;
  while (Date.now() < flow.expires && !cancelled()) {
    await nap(interval * 1000);
    let res;
    try {
      res = await req(TOKEN, {
        body: { client_id: Author.githubClientId, device_code: flow.device, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' },
      }, fetchImpl);
    } catch {
      continue; // un errore di rete passeggero non ferma l'attesa
    }
    const j = res.json || {};
    if (j.access_token) return { token: j.access_token };
    if (j.error === 'authorization_pending') continue;
    if (j.error === 'slow_down') { interval = Number(j.interval) || interval + 5; continue; }
    if (j.error === 'access_denied') return { error: 'denied' };
    if (j.error === 'expired_token') return { error: 'expired' };
    return { error: 'net' };
  }
  return { error: 'expired' };
}

/** nome utente del token: stringa, false (token non più valido) o null (non si sa) */
async function login(token, fetchImpl = fetch) {
  try {
    const { status, json } = await req(USER, { token }, fetchImpl);
    if (status === 401) return false;
    if (status === 200 && json && typeof json.login === 'string') return json.login;
    return null;
  } catch {
    return null;
  }
}

/** elenco dei contributori (minuscolo) oppure null se non si legge */
async function contributors(fetchImpl = fetch) {
  try {
    const { status, json } = await req(`${LIST}?t=${Date.now()}`, {}, fetchImpl);
    if (status !== 200 || !json || !Array.isArray(json.contributors)) return null;
    return json.contributors.filter((u) => typeof u === 'string').map((u) => u.toLowerCase());
  } catch {
    return null;
  }
}

/** dopo l'autorizzazione → { ok: true, proGitHub: { token, login } } oppure { ok: false, reason, login? } */
async function claim(token, fetchImpl = fetch) {
  const user = await login(token, fetchImpl);
  if (!user) return { ok: false, reason: 'net' };
  const list = await contributors(fetchImpl);
  if (!list) return { ok: false, reason: 'net' };
  if (!list.includes(user.toLowerCase())) return { ok: false, reason: 'notContributor', login: user };
  return { ok: true, proGitHub: { token, login: user } };
}

/** controllo all'avvio: true, false (non vale più) o null (non si sa) */
async function check(proGitHub, fetchImpl = fetch) {
  if (!has(proGitHub)) return false;
  const user = await login(proGitHub.token, fetchImpl);
  if (user === false) return false;
  if (!user) return null;
  const list = await contributors(fetchImpl);
  if (!list) return null;
  return list.includes(user.toLowerCase());
}

function has(proGitHub) {
  return !!(proGitHub && typeof proGitHub.token === 'string' && proGitHub.token && typeof proGitHub.login === 'string');
}

module.exports = { start, wait, claim, check, has, contributors };
