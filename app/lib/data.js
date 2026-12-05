'use strict';
/*
 * Lettura dei dati modificabili senza toccare il codice (cartella data/ del
 * repository, vedi CONTRIBUTING.md): stampanti, marche di filamento, lingue.
 * Stessa disposizione e stesse regole di ordinamento dell'app macOS.
 */
const fs = require('fs');
const path = require('path');

/** cartella data/: fra le risorse nell'app impacchettata, alla radice del repository in sviluppo */
function dataDir() {
  const candidates = [
    process.resourcesPath && path.join(process.resourcesPath, 'data'),
    path.join(__dirname, '..', '..', 'data'),
  ].filter(Boolean);
  return candidates.find((d) => fs.existsSync(path.join(d, 'printers'))) || null;
}

/** JSON letto da file, oppure `fallback` se manca o non si legge */
function readJSON(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  } catch {
    return fallback;
  }
}

/**
 * I file .json di una sottocartella, ordinati: prima quelli elencati nel file
 * d'ordine (nomi senza .json), poi gli altri per nome di file.
 * Restituisce [{ id, data }]; i file illeggibili vengono saltati
 * (li segnala scripts/validate-data.js).
 */
function orderedFiles(dir, sub, orderFile) {
  if (!dir || !fs.existsSync(path.join(dir, sub))) return [];
  let order = readJSON(path.join(dir, orderFile), []);
  if (!Array.isArray(order)) order = [];
  const rank = (id) => (order.includes(id) ? order.indexOf(id) : order.length);
  return fs
    .readdirSync(path.join(dir, sub))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -'.json'.length))
    .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0))
    .map((id) => ({ id, data: readJSON(path.join(dir, sub, `${id}.json`)) }))
    .filter((f) => f.data && typeof f.data === 'object' && !Array.isArray(f.data));
}

module.exports = { dataDir, readJSON, orderedFiles };
