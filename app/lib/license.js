'use strict';
/*
 * Versione Pro comprata con carta o PayPal su Polar (polar.sh), senza Telegram:
 * l'acquirente riceve una chiave di licenza (PRINTCOST-<UUID>) e la incolla nel
 * Preventivo, nello stesso campo del codice Pro. L'app usa l'API pubblica delle
 * licenze di Polar (customer-portal), che non vuole token: nell'app non c'è
 * alcun segreto.
 *
 *   validate  la chiave deve essere dell'organizzazione dell'autore
 *             (Author.polarOrgId, controllato da Polar) e, se impostato, del
 *             benefit della Pro (Author.polarBenefitId)
 *   activate  la lega a questo computer; il limite di computer per chiave si
 *             imposta sul benefit «License Keys» in Polar
 *
 * All'avvio, con la Pro da chiave, l'app la ricontrolla (validate con l'activation):
 * se Polar risponde 404 (rimborso, chiave revocata o disattivata, activation tolta
 * o chiave inventata) la Pro si toglie; senza rete, o con risposte inattese, resta
 * com'è. È l'unico momento in cui l'app contatta un server per la Pro, e solo se
 * l'utente ha incollato una chiave.
 */
const { Author } = require('./store');

const API = 'https://api.polar.sh/v1/customer-portal/license-keys/';
const UUID = '[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}';
// prefisso scelto sul benefit (PRINTCOST) + UUID; prefisso facoltativo per sicurezza
const KEY_RE = new RegExp(`^(?:[A-Za-z0-9_]{1,20}-)?${UUID}$`);

const isKey = (s) => KEY_RE.test(String(s || '').trim());
const configured = () => !!Author.polarOrgId;

/** { status, json } di Polar; lancia 'net' se la risposta non arriva */
async function call(action, body, fetchImpl = fetch) {
  let r;
  try {
    r = await fetchImpl(API + action, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ organization_id: Author.polarOrgId, ...body }),
      signal: AbortSignal.timeout(15000),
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

const benefitOk = (lk) => !Author.polarBenefitId || (lk && lk.benefit_id === Author.polarBenefitId);

/**
 * Attiva la chiave su questo computer.
 * → { ok: true, proKey: { key, activation } }  oppure  { ok: false, reason: 'bad'|'limit'|'net'|'off' }
 */
async function activate(input, label, fetchImpl = fetch) {
  // Polar distingue maiuscole e minuscole e le sue chiavi sono tutte maiuscole
  const key = String(input || '').trim().toUpperCase();
  if (!isKey(key)) return { ok: false, reason: 'bad' };
  if (!configured()) return { ok: false, reason: 'off' };
  try {
    // prima validate (non consuma attivazioni): chiave inesistente, revocata o di un
    // altro prodotto si ferma qui
    const v = await call('validate', { key }, fetchImpl);
    if (v.status === 404) return { ok: false, reason: 'bad' };
    if (v.status !== 200 || !v.json) return { ok: false, reason: 'net' };
    if (v.json.status !== 'granted' || !benefitOk(v.json)) return { ok: false, reason: 'bad' };
    const a = await call('activate', { key, label }, fetchImpl);
    // la chiave è appena risultata valida: un 403 qui è il limite di computer
    if (a.status === 403) return { ok: false, reason: 'limit' };
    if (a.status === 404) return { ok: false, reason: 'bad' };
    if (a.status !== 200 || !a.json || !a.json.id) return { ok: false, reason: 'net' };
    return { ok: true, proKey: { key, activation: String(a.json.id) } };
  } catch {
    return { ok: false, reason: 'net' };
  }
}

/** true = vale, false = Polar dice che non vale più, null = non si sa (rete, risposte strane) */
async function check(proKey, fetchImpl = fetch) {
  if (!hasKey(proKey)) return false;
  if (!configured()) return null;
  try {
    const { status, json } = await call('validate', { key: proKey.key, activation_id: proKey.activation }, fetchImpl);
    if (status === 404) return false;
    if (status === 200 && json) return json.status === 'granted' && benefitOk(json);
    return null;
  } catch {
    return null;
  }
}

/** Pro da chiave già attivata (fra un controllo e l'altro si fida di quanto salvato) */
function hasKey(proKey) {
  return !!(proKey && isKey(proKey.key) && proKey.activation);
}

module.exports = { isKey, activate, check, hasKey };
