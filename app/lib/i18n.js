'use strict';
/*
 * Lingue e testi dell'interfaccia: un file per lingua in data/i18n/ (vedi
 * CONTRIBUTING.md), gli stessi letti dall'app macOS.
 *   "_language"  = nome, bandiera, valuta predefinita e locale della lingua
 *   "chiave"     = testo; i segnaposto %@ si riempiono in ordine
 *   "chiave.mac" = variante usata solo dall'app macOS (qui ignorata)
 *   "pose.*", "menu.*" = nomi delle pose e voci del menu dell'app
 * Ordine delle lingue: data/language-order.json, poi le altre per codice.
 * Un testo che manca in una lingua ripiega sull'inglese.
 */
const data = require('./data');

function load(dir = data.dataDir()) {
  const languages = [];
  const strings = {};
  for (const { id, data: d } of data.orderedFiles(dir, 'i18n', 'language-order.json')) {
    const meta = d._language || {};
    languages.push({
      id,
      flag: String(meta.flag || id.toUpperCase()),
      label: String(meta.label || id),
      currency: String(meta.currency || 'eur'),
      locale: String(meta.locale || id),
    });
    const s = {};
    for (const [k, v] of Object.entries(d)) {
      if (k === '_language' || k.endsWith('.mac') || typeof v !== 'string') continue;
      s[k] = v;
    }
    strings[id] = s;
  }
  return { languages, strings };
}

let cache = null;
function get() {
  if (!cache) cache = load();
  return cache;
}

/** testi con un prefisso (es. "menu.") nella lingua data, ripiego inglese, senza prefisso */
function section(prefix, lang) {
  const { strings } = get();
  const out = {};
  for (const l of ['en', lang]) {
    for (const [k, v] of Object.entries(strings[l] || {})) {
      if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
    }
  }
  return out;
}

module.exports = { load, get, section };
