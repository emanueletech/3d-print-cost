'use strict';
/*
 * Database persistente (materiali, stampanti, parametri di costo) e costanti
 * dell'autore. Stessi dati e stessi default dell'app macOS: chi usa entrambe
 * ritrova la stessa app.
 */
const fs = require('fs');
const path = require('path');

/* ---------- autore & social ---------- */

const Author = {
  name: 'Emanuele',
  instagram: 'https://www.instagram.com/emanuele_tech',
  telegram: 'https://t.me/emanueletech',
  makerworld: 'https://makerworld.com/en/@Emanuele_tech',
  youtube: 'https://youtube.com/@emanuele_tech',
  tiktok: 'https://www.tiktok.com/@emanuele_tech',
  linktree: 'https://linktr.ee/emanuele_tech',
  // bot che verifica l'iscrizione al canale e rimanda il token di sblocco
  telegramBot: 'https://t.me/emanueletech_bot?start=unlock',
  // chiave PUBBLICA Ed25519 (hex) che verifica i token firmati dal bot.
  // La chiave privata sta solo sul server del bot: vedi native/BOT_UNLOCK.md.
  unlockPublicKey: 'a40ab23d9a295c5809dc7cfd926dce85abeee3aa435cec04bd75871769abcaff',
  allowHonorUnlock: true,
  urlScheme: 'printcost',
};

/** tag affiliato incorporato e bloccato (app dell'autore) */
const DEFAULT_AMAZON_TAG = 'emanueleesp-21';

function amazonSearch(query, tag = DEFAULT_AMAZON_TAG) {
  const u = new URL('https://www.amazon.it/s');
  u.searchParams.set('k', query);
  if (tag && tag.trim()) u.searchParams.set('tag', tag.trim());
  return u.toString();
}

/* ---------- default ---------- */

const mat = (name, type, colorHex, costPerKg, densityGcm3 = 1.24) => ({
  name,
  type,
  colorHex,
  costPerKg,
  densityGcm3,
  stockKg: null,
  salePrice: null,
});

function defaultMaterials() {
  return [
    mat('Latte Brown', 'PLA Matte', '#D3B7A7', 22.99),
    mat('Nardo Gray', 'PLA Matte', '#757575', 22.99),
    mat('Ivory White', 'PLA Matte', '#FFFFFF', 22.99),
    mat('Scarlet Red', 'PLA Matte', '#DE4343', 22.99),
    mat('Charcoal', 'PLA Matte', '#000000', 22.99),
    mat('Jade White', 'PLA Basic', '#FFFFFF', 22.99),
    mat('Black', 'PLA Basic', '#000000', 22.99),
    mat('Red', 'PLA Basic', '#C12E1F', 22.99),
    mat('Cobalt Blue', 'PLA Basic', '#0056B8', 22.99),
    mat('Gold', 'PLA Basic', '#E4BD68', 22.99),
    mat('Cocoa Brown', 'PLA Basic', '#6F5034', 22.99),
    mat('Sunflower Yellow', 'PLA Basic', '#FEC600', 22.99),
    mat('Purple', 'PLA Basic', '#5E43B7', 22.99),
    mat('Mistletoe Green', 'PLA Basic', '#3F8E43', 22.99),
    mat('Pink', 'PLA Basic', '#F55A74', 22.99),
  ];
}

/*
 * Stampanti predefinite: vivono fuori dal codice, un file JSON per stampante in
 * data/printers/ (vedi CONTRIBUTING.md), lo stesso formato letto dall'app macOS.
 *   watts       = potenza media in stampa
 *   wearPerHour = usura oraria stimata = prezzo macchina / vita utile in ore
 *   slicing     = come si slica per questa stampante (v1.2): motore della famiglia
 *                 Orca, cartella vendor nell'albero profili e nome base del profilo
 *   source      = da dove vengono i watt: resta nei dati, non entra nello store
 * Ordine: prima i file elencati in data/printer-order.json, poi gli altri per nome
 * di file; in fondo la voce generica "Altra", che non è una stampante vera e resta qui.
 */
const GENERIC_PRINTER = { name: 'Altra', watts: 120, wearPerHour: 0.08, setupCost: 0.15, slicing: null };

/** cartella data/: fra le risorse nell'app impacchettata, alla radice del repository in sviluppo */
function dataDir() {
  const candidates = [
    process.resourcesPath && path.join(process.resourcesPath, 'data'),
    path.join(__dirname, '..', '..', 'data'),
  ].filter(Boolean);
  return candidates.find((d) => fs.existsSync(path.join(d, 'printers'))) || null;
}

function loadPrinterData(dir = dataDir()) {
  if (!dir) return [];
  let order = [];
  try {
    order = JSON.parse(fs.readFileSync(path.join(dir, 'printer-order.json'), 'utf8'));
    if (!Array.isArray(order)) order = [];
  } catch {
    order = []; // file d'ordine assente o rotto: si va per nome di file
  }
  const rank = (id) => (order.includes(id) ? order.indexOf(id) : order.length);
  const ids = fs
    .readdirSync(path.join(dir, 'printers'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -'.json'.length))
    .sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
  const out = [];
  for (const id of ids) {
    try {
      const d = JSON.parse(fs.readFileSync(path.join(dir, 'printers', `${id}.json`), 'utf8'));
      // un file malformato non blocca l'avvio: lo segnala scripts/validate-data.js
      if (typeof d.name !== 'string' || typeof d.watts !== 'number') continue;
      out.push({
        name: d.name,
        watts: d.watts,
        wearPerHour: d.wearPerHour,
        setupCost: d.setupCost,
        slicing: d.slicing || null,
      });
    } catch {
      /* file illeggibile: saltato */
    }
  }
  return out;
}

let printerData = null;

function defaultPrinters() {
  if (!printerData) printerData = loadPrinterData();
  // copie nuove a ogni chiamata: chi le riceve le modifica e le salva nello store
  return [...printerData, GENERIC_PRINTER].map((p) => JSON.parse(JSON.stringify(p)));
}

/* ---------- preset materiali per marca ---------- */

const BAMBU_BASIC = {
  '#FFFFFF': 'Jade White', '#000000': 'Black', '#C12E1F': 'Red', '#0A2989': 'Blue',
  '#8E9089': 'Gray', '#00AE42': 'Bambu Green', '#3F8E43': 'Mistletoe Green', '#0086D6': 'Cyan',
  '#FEC600': 'Sunflower Yellow', '#482960': 'Indigo Purple', '#6F5034': 'Cocoa Brown',
  '#F5547C': 'Hot Pink', '#FF9016': 'Pumpkin Orange', '#E4BD68': 'Gold', '#5E43B7': 'Purple',
  '#0056B8': 'Cobalt Blue', '#F55A74': 'Pink', '#D3B7A7': 'Beige',
};

const BAMBU_MATTE = {
  '#FFFFFF': 'Ivory White', '#CBC6B8': 'Bone White', '#E8DBB7': 'Desert Tan',
  '#D3B7A7': 'Latte Brown', '#AE835B': 'Caramel', '#B15533': 'Terracotta',
  '#7D6556': 'Dark Brown', '#4D3324': 'Dark Chocolate', '#AE96D4': 'Lilac Purple',
  '#E8AFCF': 'Sakura Pink', '#F99963': 'Mandarin Orange', '#F7D959': 'Lemon Yellow',
  '#950051': 'Plum', '#DE4343': 'Scarlet Red', '#BB3D43': 'Dark Red', '#68724D': 'Dark Green',
  '#61C680': 'Grass Green', '#C2E189': 'Apple Green', '#A3D8E1': 'Ice Blue',
  '#56B7E6': 'Sky Blue', '#0078BF': 'Marine Blue', '#042F56': 'Dark Blue',
  '#9B9EA0': 'Ash Gray', '#757575': 'Nardo Gray', '#000000': 'Charcoal',
};

const presetBrandOrder = ['Bambu Lab', 'eSun', 'Generico'];

function presets() {
  const out = [];
  const push = (brand, type, colorName, hex, costPerKg, density) =>
    out.push({ brand, type, colorName, hex, costPerKg, density });

  const byName = (dict) => Object.entries(dict).sort((a, b) => a[1].localeCompare(b[1]));
  for (const [hex, name] of byName(BAMBU_BASIC)) push('Bambu Lab', 'PLA Basic', name, hex, 22.99, 1.24);
  for (const [hex, name] of byName(BAMBU_MATTE)) push('Bambu Lab', 'PLA Matte', name, hex, 22.99, 1.24);
  push('Bambu Lab', 'PETG HF', 'Nero', '#000000', 22.99, 1.27);
  push('Bambu Lab', 'ABS', 'Nero', '#000000', 22.99, 1.04);
  push('Bambu Lab', 'ASA', 'Nero', '#000000', 24.99, 1.07);
  push('Bambu Lab', 'PLA Silk', 'Oro', '#E4BD68', 29.99, 1.24);
  push('Bambu Lab', 'TPU 95A', 'Nero', '#000000', 34.99, 1.21);

  for (const [name, hex] of [
    ['Nero', '#1A1A1A'], ['Bianco', '#F5F5F5'], ['Grigio', '#808080'],
    ['Rosso', '#C0392B'], ['Blu', '#2049B0'], ['Giallo', '#F2C200'],
  ]) push('eSun', 'PLA+', name, hex, 19.99, 1.24);
  push('eSun', 'PETG', 'Nero', '#1A1A1A', 21.99, 1.27);
  push('eSun', 'ABS+', 'Nero', '#1A1A1A', 20.99, 1.06);

  for (const [type, density] of [
    ['PLA', 1.24], ['PLA Matte', 1.24], ['PETG', 1.27], ['ABS', 1.04],
    ['ASA', 1.07], ['PC', 1.2], ['TPU 95A', 1.21], ['Nylon PA', 1.14],
  ]) push('Generico', type, '—', '#8E9089', 20.0, density);

  return out;
}

/* ---------- persistenza ---------- */

const GENERIC_PRINTERS = new Set(['Altra', 'Other', 'Otra', 'Autre', '—']);

let storeFile = null;

function init(userDataDir) {
  storeFile = path.join(userDataDir, 'store.json');
  return storeFile;
}

function emptyState() {
  return {
    materials: defaultMaterials(),
    printers: defaultPrinters(),
    failurePct: 7,
    kwh: 0.209,
    currency: 'eur',
    eurRate: 1.0,
    lang: null,
    unlocked: false,
    followClicked: false,
    bambuPath: '',
    source: 'bambuRefill',
    msrp: 22.99,
    spoolPrice: 25.99,
    otherBrand: 'Generico',
    otherPrice: 20.0,
    selPrinter: null,
    nozzle: 0.4,       // slicing integrato (v1.2): ugello scelto
    layerHeight: 0.2,  // e altezza layer
    history: [],       // registro costi (v1.3): stampe salvate, solo in locale
    // preventivo per clienti (v1.3): intestazione, logo e margine ricordati tra sessioni
    quote: { biz: '', contact: '', logo: '', mode: 'pct', pct: 30, flat: 10, notes: '', validity: 30, detail: true },
  };
}

function load() {
  const base = emptyState();
  if (!storeFile || !fs.existsSync(storeFile)) return base;
  let saved;
  try {
    saved = JSON.parse(fs.readFileSync(storeFile, 'utf8'));
  } catch {
    return base; // file corrotto: si riparte dai default senza bloccare l'avvio
  }
  const s = { ...base, ...saved };
  if (!Array.isArray(s.materials) || !s.materials.length) s.materials = base.materials;
  if (!Array.isArray(s.printers) || !s.printers.length) s.printers = base.printers;
  if (!Array.isArray(s.history)) s.history = [];
  s.quote = { ...base.quote, ...(s.quote && typeof s.quote === 'object' ? s.quote : {}) };

  // migrazione non distruttiva: aggiunge le stampanti predefinite nuove mancanti
  const have = new Set(s.printers.map((p) => p.name));
  for (const p of defaultPrinters()) if (!have.has(p.name)) s.printers.push(p);
  // migrazione v1.2: completa il blocco slicing sulle stampanti esistenti (per nome),
  // anche quando manca solo il codice corto aggiunto dopo
  const specs = new Map(defaultPrinters().filter((p) => p.slicing).map((p) => [p.name, p.slicing]));
  for (const p of s.printers) {
    if (!p.slicing || !p.slicing.code) p.slicing = specs.get(p.name) || p.slicing || null;
  }
  // la voce generica resta sempre in fondo alla lista
  s.printers = [
    ...s.printers.filter((p) => !GENERIC_PRINTERS.has(p.name)),
    ...s.printers.filter((p) => GENERIC_PRINTERS.has(p.name)),
  ];
  return s;
}

function save(state) {
  if (!storeFile) return false;
  try {
    fs.mkdirSync(path.dirname(storeFile), { recursive: true });
    fs.writeFileSync(storeFile, JSON.stringify(state, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  Author,
  DEFAULT_AMAZON_TAG,
  amazonSearch,
  defaultMaterials,
  defaultPrinters,
  loadPrinterData,
  presets,
  presetBrandOrder,
  init,
  load,
  save,
  emptyState,
};
