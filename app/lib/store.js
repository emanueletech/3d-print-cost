'use strict';
/*
 * Database persistente (materiali, stampanti, parametri di costo) e costanti
 * dell'autore. Stessi dati e stessi default dell'app macOS: chi usa entrambe
 * ritrova la stessa app.
 */
const fs = require('fs');
const path = require('path');
const data = require('./data');

/* ---------- autore & social ---------- */

const Author = {
  name: 'Emanuele',
  instagram: 'https://www.instagram.com/emanuele_tech',
  telegram: 'https://t.me/emanueletech',
  makerworld: 'https://makerworld.com/en/@Emanuele_tech',
  youtube: 'https://youtube.com/@emanuele_tech',
  tiktok: 'https://www.tiktok.com/@emanuele_tech',
  linktree: 'https://linktr.ee/emanuele_tech',
  // bot della versione Pro: vende in Telegram Stars, e manda il codice firmato
  telegramProBot: 'https://t.me/emanueletech_bot?start=pro',
  // pagina del sito che rimanda al checkout con la carta (Polar): il link
  // vero sta in pro/index.html, così si cambia senza una nuova versione dell'app
  proCardPage: 'https://emanueletech.github.io/3d-print-cost/pro/',
  // organizzazione Polar dell'autore e benefit «License Keys» della Pro: l'app accetta
  // solo chiavi di licenza di questi (app/lib/license.js). Organizzazione vuota = pagamento con
  // la carta non ancora attivo; benefit vuoto = qualsiasi chiave dell'organizzazione.
  polarOrgId: 'e87763b3-e6bc-4c0e-9aee-cc7cdf301a8d',
  polarBenefitId: '234e42dd-2cf8-4eca-abf2-4fafac6e1dc6',
  // OAuth App GitHub (device flow) per la Pro dei contributori: il Client ID è pubblico,
  // il client secret non serve e non va mai qui (app/lib/github.js). Vuoto = pulsante nascosto.
  githubClientId: 'Ov23likmX7WDobrQNDlK',
  // chiave PUBBLICA Ed25519 (hex) che verifica i codici Pro firmati dal bot.
  // La chiave privata sta solo sul server del bot: vedi native/BOT.md.
  botPublicKey: 'a40ab23d9a295c5809dc7cfd926dce85abeee3aa435cec04bd75871769abcaff',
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

/* ---------- default: vivono in data/ (vedi CONTRIBUTING.md) ---------- */

const mat = (name, type, colorHex, costPerKg, densityGcm3 = 1.24, brand = '') => ({
  brand,
  name,
  type,
  colorHex,
  costPerKg,
  densityGcm3,
  stockKg: null,
  salePrice: null,
});

/*
 * Stampanti predefinite: un file JSON per stampante in data/printers/, lo stesso
 * formato letto dall'app macOS.
 *   watts       = potenza media in stampa
 *   wearPerHour = usura oraria stimata = prezzo macchina / vita utile in ore
 *   slicing     = come si slica per questa stampante (v1.2): motore della famiglia
 *                 Orca, cartella vendor nell'albero profili e nome base del profilo
 *   source      = da dove vengono i watt: resta nei dati, non entra nello store
 * Ordine: prima i file elencati in data/printer-order.json, poi gli altri per nome
 * di file; in fondo la voce generica "Altra", che non è una stampante vera e resta qui.
 */
const GENERIC_PRINTER = { name: 'Altra', watts: 120, wearPerHour: 0.08, setupCost: 0.15, slicing: null };

function loadPrinterData(dir = data.dataDir()) {
  const out = [];
  for (const { data: d } of data.orderedFiles(dir, 'printers', 'printer-order.json')) {
    // un file malformato non blocca l'avvio: lo segnala scripts/validate-data.js
    if (typeof d.name !== 'string' || typeof d.watts !== 'number') continue;
    out.push({
      name: d.name,
      watts: d.watts,
      wearPerHour: d.wearPerHour,
      setupCost: d.setupCost,
      slicing: d.slicing || null,
    });
  }
  return out;
}

/*
 * Preset materiali per marca: un file per marca in data/filaments/ (tipi, colori,
 * €/kg, densità, fonte). Ordine come per le stampanti, con data/filament-order.json;
 * la marca "Generico" resta sempre in fondo.
 */
const GENERIC_BRANDS = new Set(['Generico', 'Generic']);

function loadPresetData(dir = data.dataDir()) {
  const brands = data
    .orderedFiles(dir, 'filaments', 'filament-order.json')
    .map((f) => f.data)
    .filter((d) => typeof d.brand === 'string' && Array.isArray(d.materials));
  const sorted = [...brands.filter((b) => !GENERIC_BRANDS.has(b.brand)), ...brands.filter((b) => GENERIC_BRANDS.has(b.brand))];
  const out = [];
  for (const b of sorted) {
    for (const m of b.materials) {
      if (!m || typeof m.type !== 'string' || typeof m.costPerKg !== 'number') continue;
      out.push({
        brand: b.brand,
        type: m.type,
        colorName: m.colorName,
        hex: String(m.hex).toUpperCase(),
        costPerKg: m.costPerKg,
        density: m.density,
      });
    }
  }
  return out;
}

/** materiali di partenza: data/default-materials.json rimanda ai preset per marca, tipo e colore */
function loadDefaultMaterialData(dir = data.dataDir(), presetList = loadPresetData(dir)) {
  const refs = dir ? data.readJSON(path.join(dir, 'default-materials.json'), []) : [];
  const out = [];
  for (const r of Array.isArray(refs) ? refs : []) {
    const p = presetList.find((x) => x.brand === r.brand && x.type === r.type && x.colorName === r.colorName);
    if (p) out.push(mat(p.colorName, p.type, p.hex, p.costPerKg, p.density, p.brand));
  }
  return out;
}

// letti una volta sola; a ogni chiamata copie nuove, perché chi le riceve le modifica e le salva
let cache = null;
function loaded() {
  if (!cache) {
    const dir = data.dataDir();
    const presetList = loadPresetData(dir);
    cache = { printers: loadPrinterData(dir), presets: presetList, materials: loadDefaultMaterialData(dir, presetList) };
  }
  return cache;
}
const copy = (x) => JSON.parse(JSON.stringify(x));

function defaultPrinters() {
  return copy([...loaded().printers, GENERIC_PRINTER]);
}

function defaultMaterials() {
  return copy(loaded().materials);
}

function presets() {
  return copy(loaded().presets);
}

/** marche nell'ordine dei preset */
function presetBrands() {
  return [...new Set(loaded().presets.map((p) => p.brand))];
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
    quote: {
      biz: '', contact: '', logo: '', mode: 'pct', pct: 30, flat: 10, notes: '', validity: 30, detail: true,
      // v1.4.5: pezzi, manodopera, extra, spedizione, sconto quantità, IVA (vedi renderer/quote.js)
      qty: 1, laborH: 0, laborRate: 20, extraPiece: 0, shipping: 0, discountPct: 0, discountFrom: 10, vat: false, vatPct: 22,
      // v1.4.7: aspetto del documento (grandezza e posizione del logo, colore)
      logoSize: 52, logoPos: 'left', accent: '#22242b',
    },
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
  // migrazione v1.4.3: i materiali salvati prima non sapevano la marca; la si ricava dai preset
  const list = presets();
  for (const m of s.materials) if (m && typeof m.brand !== 'string') m.brand = guessBrand(m, list);
  // la voce generica resta sempre in fondo alla lista
  s.printers = [
    ...s.printers.filter((p) => !GENERIC_PRINTERS.has(p.name)),
    ...s.printers.filter((p) => GENERIC_PRINTERS.has(p.name)),
  ];
  return s;
}

/**
 * La marca di un materiale salvato senza marca: il preset con stesso tipo, nome e colore,
 * poi stesso tipo e nome, poi il tipo se lo vende una marca sola ("PLA Basic" → Bambu Lab).
 * Se resta ambigua, stringa vuota: l'utente la scrive nella tabella.
 */
function guessBrand(m, list = presets()) {
  const low = (v) => String(v || '').trim().toLowerCase();
  const sameType = list.filter((p) => low(p.type) === low(m.type));
  const byName = sameType.filter((p) => low(p.colorName) === low(m.name));
  const exact = byName.find((p) => low(p.hex) === low(m.colorHex));
  if (exact) return exact.brand;
  const brandsOf = (arr) => [...new Set(arr.map((p) => p.brand))];
  if (brandsOf(byName).length === 1) return byName[0].brand;
  const typeBrands = brandsOf(sameType);
  return typeBrands.length === 1 ? typeBrands[0] : '';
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
  presetBrands,
  guessBrand,
  loadPresetData,
  loadDefaultMaterialData,
  init,
  load,
  save,
  emptyState,
};
