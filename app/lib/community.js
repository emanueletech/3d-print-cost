'use strict';
/*
 * Chi ha contribuito ai dati (cartella data/, vedi CONTRIBUTING.md) e quanto
 * sono affidabili i watt delle stampanti. Serve ai ringraziamenti e agli inviti
 * a contribuire; non entra nello store dell'utente.
 *   printers:  { "Bambu Lab A1": { measured: false, contributors: [] }, ... }
 *   filaments: { "Bambu Lab": [] , ... }      (marca → contributori)
 *   languages: { it: [], ... }                (lingua → contributori)
 */
const data = require('./data');

const users = (v) => (Array.isArray(v) ? v.filter((u) => typeof u === 'string' && u.trim()) : []);

function load(dir = data.dataDir()) {
  const out = { printers: {}, filaments: {}, languages: {} };
  if (!dir) return out;
  for (const { data: d } of data.orderedFiles(dir, 'printers', 'printer-order.json')) {
    if (typeof d.name !== 'string') continue;
    out.printers[d.name] = { measured: d.measured === true, contributors: users(d.contributors) };
  }
  for (const { data: d } of data.orderedFiles(dir, 'filaments', 'filament-order.json')) {
    if (typeof d.brand === 'string') out.filaments[d.brand] = users(d.contributors);
  }
  for (const { id, data: d } of data.orderedFiles(dir, 'i18n', 'language-order.json')) {
    out.languages[id] = users(d._language && d._language.contributors);
  }
  return out;
}

let cache = null;
const get = () => cache || (cache = load());

module.exports = { load, get };
