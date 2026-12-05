/* Testi dell'interfaccia: arrivano da data/i18n (un file per lingua, gli stessi
   dell'app macOS) attraverso preload.js, già letti da lib/i18n.js. */
'use strict';

// tutto racchiuso: nel renderer gli script condividono lo scope globale
(() => {

  const DATA = (window.api && window.api.i18n) || { languages: [], strings: {} };

  // [{ id, flag, label, currency, locale }] nell'ordine di data/language-order.json
  const LANGS = DATA.languages.map((l) => ({ ...l }));

  // LOC[chiave][lingua] = testo
  const LOC = {};
  for (const [lang, strings] of Object.entries(DATA.strings)) {
    for (const [key, text] of Object.entries(strings)) (LOC[key] = LOC[key] || {})[lang] = text;
  }

  /** traduzione con fallback su inglese e poi sulla chiave stessa */
  function tr(key, lang) {
    const e = LOC[key];
    if (!e) return key;
    return e[lang] || e.en || key;
  }

  /** sostituisce i segnaposto %@ in sequenza (stesso formato delle stringhe macOS) */
  function fmt(template, ...values) {
    let i = 0;
    return String(template).replace(/%@/g, (m) => (i < values.length ? values[i++] : m));
  }

  window.I18N = { LANGS, LOC, tr, fmt };
})();
