'use strict';
/*
 * Versione Pro: preventivi senza filigrana né marchio «Generato con 3D Print Cost».
 * Pagamento unico: Telegram Stars nel bot, oppure carta o PayPal su Polar con una
 * chiave di licenza da incollare nell'app (lib/license.js). Con le Stars, a pagamento
 * confermato il bot firma il codice con la sua chiave PRIVATA Ed25519. L'app incorpora la sola chiave PUBBLICA: nel
 * sorgente e nei binari non c'è alcun segreto, il repository può essere pubblico
 * senza regalare la Pro.
 *
 *   messaggio = "printcost:pro:<id>"            id = lettere, cifre, _ e -, max 40
 *   codice    = "PRO-<id>.<firma Ed25519 in hex (128 caratteri)>"   (non scade)
 *
 * Lo stesso codice vale per il deep-link (printcost://pro?t=…) e, incollato a
 * mano, per il campo nel Preventivo. Lato bot: native/BOT.md.
 */
const crypto = require('crypto');
const { Author } = require('./store');

// intestazione DER (SPKI) per una chiave pubblica Ed25519 grezza da 32 byte
const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');

let cached = { hex: null, key: null };

function publicKey() {
  const hex = String(Author.botPublicKey || '').toLowerCase();
  if (cached.hex === hex) return cached.key;
  let key = null;
  if (/^[0-9a-f]{64}$/.test(hex)) {
    try {
      key = crypto.createPublicKey({
        key: Buffer.concat([SPKI_PREFIX, Buffer.from(hex, 'hex')]),
        format: 'der',
        type: 'spki',
      });
    } catch {
      key = null;
    }
  }
  cached = { hex, key };
  return key;
}

const PRO_RE = /^PRO-([A-Za-z0-9_-]{1,40})\.([0-9a-fA-F]{128})$/;

/** Codice Pro "PRO-<id>.<sig hex>": vero se la firma del bot è valida. */
function validPro(code) {
  if (typeof code !== 'string') return false;
  const m = PRO_RE.exec(code.trim());
  const key = publicKey();
  if (!m || !key) return false;
  try {
    return crypto.verify(null, Buffer.from(`printcost:pro:${m[1]}`, 'utf8'), key, Buffer.from(m[2], 'hex'));
  } catch {
    return false;
  }
}

/** Estrae e verifica il codice Pro da un URL printcost://pro?t=… */
function proFromURL(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol.replace(':', '').toLowerCase() !== Author.urlScheme) return null;
    if (url.hostname !== 'pro' && !url.pathname.replace(/^\/+/, '').startsWith('pro')) return null;
    const t = (url.searchParams.get('t') || '').trim();
    return t && validPro(t) ? t : null;
  } catch {
    return null;
  }
}

module.exports = { validPro, proFromURL };
