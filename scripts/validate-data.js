#!/usr/bin/env node
'use strict';
/*
 * Checks the data files that people can edit without touching the code:
 *   data/printers/<name>.json     one file per printer
 *   data/filaments/<brand>.json   one file per filament brand (material presets)
 *   data/i18n/<language>.json     one file per language (app texts)
 *   data/default-materials.json   the materials a new user starts with
 *   data/*-order.json             optional order of each list
 *
 * Usage:  node scripts/validate-data.js [data-folder]
 * Runs in `npm test` (from app/) and on every pull request. No dependencies.
 * Messages are in English on purpose: contributors come from everywhere.
 */
const fs = require('fs');
const path = require('path');

const WATTS_MIN = 20;
const WATTS_MAX = 1500;
const ENGINES = ['bambu', 'elegoo', 'snapmaker', 'orca'];
// the apps add the generic "Other" entry themselves, in every language
const RESERVED_NAMES = ['altra', 'other', 'otra', 'autre', '—'];
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*\.json$/;

const PRINTER_KEYS = {
  name: 'required',
  watts: 'required',
  wearPerHour: 'required',
  setupCost: 'required',
  source: 'required',
  slicing: 'optional',
  measured: 'optional',
  contributors: 'optional',
};
const SLICING_KEYS = { engine: 'required', vendor: 'required', machine: 'required', code: 'optional' };
const FILAMENT_KEYS = { brand: 'required', source: 'required', materials: 'required', contributors: 'optional' };
const MATERIAL_KEYS = { type: 'required', colorName: 'required', hex: 'required', costPerKg: 'required', density: 'required' };
const REF_KEYS = { brand: 'required', type: 'required', colorName: 'required' };
const LANGUAGE_KEYS = { label: 'required', flag: 'required', currency: 'required', locale: 'required', contributors: 'optional' };
const CURRENCIES = ['eur', 'usd', 'gbp', 'chf']; // the currencies the apps can show
const HEX = /^#[0-9A-Fa-f]{6}$/;
const placeholders = (text) => (String(text).match(/%@/g) || []).length;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isText = (v) => typeof v === 'string' && v.trim().length > 0;

/** JSON.parse with a line number in the message, so a typo is easy to find in the GitHub editor */
function parseJSON(text) {
  try {
    return { value: JSON.parse(text) };
  } catch (e) {
    // recent Node versions already say "line X column Y"; older ones only give the position
    const m = /line \d+/.test(e.message) ? null : /position (\d+)/.exec(e.message);
    const line = m ? text.slice(0, Number(m[1])).split('\n').length : null;
    return { error: `is not valid JSON${line ? ` (around line ${line})` : ''}: ${e.message}. Check for a missing comma, a missing quote or a comma after the last field.` };
  }
}

function checkKeys(obj, spec, where, err) {
  for (const [key, need] of Object.entries(spec)) {
    if (need === 'required' && !(key in obj)) err(`${where}missing field "${key}"`);
  }
  for (const key of Object.keys(obj)) {
    if (!(key in spec)) err(`${where}unknown field "${key}" (allowed: ${Object.keys(spec).join(', ')})`);
  }
}

// GitHub usernames: letters, digits and single hyphens, at most 39 characters
const GH_USER = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

/** "contributors": the GitHub usernames of the people who added or improved this file, shown in the apps' credits */
function checkContributors(v, where, err) {
  if (!Array.isArray(v) || !v.length) {
    err(`${where}"contributors" must be a list of GitHub usernames, e.g. ["your-username"], or be left out`);
    return;
  }
  const seen = new Set();
  for (const u of v) {
    if (typeof u !== 'string' || !GH_USER.test(u)) err(`${where}"contributors": "${u}" is not a GitHub username (no @, no spaces)`);
    else if (seen.has(u.toLowerCase())) err(`${where}"contributors": "${u}" is listed twice`);
    else seen.add(u.toLowerCase());
  }
}

function checkPrinter(d, err) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) {
    err('must contain one JSON object: { "name": ..., "watts": ..., ... }');
    return;
  }
  checkKeys(d, PRINTER_KEYS, '', err);

  if ('name' in d && !isText(d.name)) err('"name" must be a non-empty text, e.g. "Bambu Lab A1"');
  if (isText(d.name) && RESERVED_NAMES.includes(d.name.trim().toLowerCase())) {
    err(`"name" cannot be "${d.name}": the apps add the generic "Other" entry by themselves`);
  }
  if ('watts' in d) {
    if (!isNum(d.watts)) err('"watts" must be a number without quotes, e.g. 110');
    else if (d.watts < WATTS_MIN || d.watts > WATTS_MAX) {
      err(`"watts" is ${d.watts}: it must be between ${WATTS_MIN} and ${WATTS_MAX} (average power while printing, not the peak)`);
    }
  }
  for (const key of ['wearPerHour', 'setupCost']) {
    if (key in d && (!isNum(d[key]) || d[key] < 0)) err(`"${key}" must be a number of 0 or more, without quotes, e.g. 0.1`);
  }
  if ('source' in d && !isText(d.source)) {
    err('"source" must say where the watts come from (e.g. "Measured with a smart plug over a 3 h PLA print" or a link)');
  }
  if ('measured' in d && typeof d.measured !== 'boolean') {
    err('"measured" must be true (watts measured with a plug meter, or official specs) or false, without quotes');
  }
  if ('contributors' in d) checkContributors(d.contributors, '', err);

  if ('slicing' in d && d.slicing !== null) {
    const s = d.slicing;
    if (!s || typeof s !== 'object' || Array.isArray(s)) {
      err('"slicing" must be an object, or be left out');
      return;
    }
    checkKeys(s, SLICING_KEYS, 'slicing: ', err);
    if ('engine' in s && !ENGINES.includes(s.engine)) err(`slicing: "engine" must be one of ${ENGINES.join(', ')}`);
    for (const key of ['vendor', 'machine']) {
      if (key in s && !isText(s[key])) err(`slicing: "${key}" must be a non-empty text`);
    }
    if ('code' in s && !isText(s.code)) err('slicing: "code" must be a non-empty text, or be left out');
    if (s.engine === 'bambu' && !('code' in s)) err('slicing: Bambu printers need "code" (the short name in profiles, e.g. "X1C")');
  }
}

function checkFilament(d, err) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) {
    err('must contain one JSON object: { "brand": ..., "source": ..., "materials": [ ... ] }');
    return;
  }
  checkKeys(d, FILAMENT_KEYS, '', err);
  if ('brand' in d && !isText(d.brand)) err('"brand" must be a non-empty text, e.g. "Bambu Lab"');
  if ('source' in d && !isText(d.source)) err('"source" must say where prices and densities come from (a shop or spec-sheet link, with the date you checked)');
  if ('contributors' in d) checkContributors(d.contributors, '', err);
  if (!('materials' in d)) return;
  if (!Array.isArray(d.materials) || !d.materials.length) {
    err('"materials" must be a list with at least one material');
    return;
  }
  const seen = new Set();
  d.materials.forEach((m, i) => {
    const where = `materials[${i}]: `;
    if (!m || typeof m !== 'object' || Array.isArray(m)) {
      err(`${where}must be an object like { "type": "PLA", "colorName": "Black", "hex": "#000000", "costPerKg": 20, "density": 1.24 }`);
      return;
    }
    checkKeys(m, MATERIAL_KEYS, where, err);
    for (const key of ['type', 'colorName']) if (key in m && !isText(m[key])) err(`${where}"${key}" must be a non-empty text`);
    if ('hex' in m && !(typeof m.hex === 'string' && HEX.test(m.hex))) err(`${where}"hex" must be a color like "#1A1A1A" (# and 6 hex digits)`);
    if ('costPerKg' in m && (!isNum(m.costPerKg) || m.costPerKg <= 0 || m.costPerKg > 1000)) {
      err(`${where}"costPerKg" must be a number above 0 and up to 1000, without quotes (price in EUR per kg)`);
    }
    if ('density' in m && (!isNum(m.density) || m.density < 0.5 || m.density > 3)) {
      err(`${where}"density" must be a number between 0.5 and 3 (g/cm³, e.g. 1.24 for PLA)`);
    }
    const key = `${m.type}|${m.colorName}`;
    if (seen.has(key)) err(`${where}"${m.type}" "${m.colorName}" appears twice in this brand`);
    seen.add(key);
  });
}

function checkLanguage(d, err, reference) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) {
    err('must contain one JSON object: { "_language": { ... }, "key": "text", ... }');
    return;
  }
  const meta = d._language;
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
    err('missing "_language": { "label": "Deutsch", "flag": "🇩🇪", "currency": "eur", "locale": "de-DE" }');
  } else {
    checkKeys(meta, LANGUAGE_KEYS, '_language: ', err);
    for (const key of ['label', 'flag', 'locale']) if (key in meta && !isText(meta[key])) err(`_language: "${key}" must be a non-empty text`);
    if ('currency' in meta && !CURRENCIES.includes(meta.currency)) err(`_language: "currency" must be one of ${CURRENCIES.join(', ')}`);
    if ('contributors' in meta) checkContributors(meta.contributors, '_language: ', err);
  }
  for (const [key, text] of Object.entries(d)) {
    if (key === '_language') continue;
    if (!isText(text)) {
      err(`"${key}" must be a non-empty text`);
      continue;
    }
    if (!reference) continue;
    const base = key.endsWith('.mac') ? key.slice(0, -'.mac'.length) : key;
    if (!(base in reference)) {
      err(`"${key}" is not a key of data/i18n/en.json: check the spelling (keys are never translated, only texts)`);
    } else if (placeholders(text) !== placeholders(reference[base])) {
      err(`"${key}" must contain %@ exactly ${placeholders(reference[base])} time(s), like in English: the app puts numbers and names there`);
    }
  }
}

/**
 * Checks one folder of data files. Returns the parsed files as Map(id -> value);
 * file problems go to `problems`.
 */
function checkFolder(dataDir, sub, example, checkItem, problems) {
  const out = new Map();
  const dir = path.join(dataDir, sub);
  if (!fs.existsSync(dir)) {
    problems.push({ file: `data/${sub}`, message: 'folder not found' });
    return out;
  }
  for (const file of fs.readdirSync(dir).sort()) {
    const rel = `data/${sub}/${file}`;
    const err = (message) => problems.push({ file: rel, message });
    const full = path.join(dir, file);
    if (fs.statSync(full).isDirectory()) {
      err('only .json files belong here, not folders');
      continue;
    }
    if (!file.endsWith('.json')) {
      err('only .json files belong here (did the file name lose its ".json" ending?)');
      continue;
    }
    if (!KEBAB.test(file)) {
      err(`file name must be lower-case words joined by dashes, e.g. "${example}" (no spaces, capitals or underscores)`);
    }
    const parsed = parseJSON(fs.readFileSync(full, 'utf8').replace(/^﻿/, ''));
    if (parsed.error) {
      err(parsed.error);
      continue;
    }
    out.set(file.slice(0, -'.json'.length), parsed.value);
    if (checkItem) checkItem(parsed.value, err, file);
  }
  return out;
}

function readTopFile(dataDir, name, problems) {
  const full = path.join(dataDir, name);
  if (!fs.existsSync(full)) return { missing: true };
  const parsed = parseJSON(fs.readFileSync(full, 'utf8').replace(/^﻿/, ''));
  if (parsed.error) problems.push({ file: `data/${name}`, message: parsed.error });
  return parsed;
}

function checkOrder(dataDir, name, sub, ids, problems) {
  const parsed = readTopFile(dataDir, name, problems);
  if (parsed.missing || parsed.error) return;
  const err = (message) => problems.push({ file: `data/${name}`, message });
  if (!Array.isArray(parsed.value) || !parsed.value.every((v) => typeof v === 'string')) {
    err('must be a list of file names without ".json", e.g. ["first-file", "second-file"]');
    return;
  }
  const seen = new Set();
  for (const id of parsed.value) {
    if (seen.has(id)) err(`"${id}" is listed twice`);
    seen.add(id);
    if (!ids.has(id)) err(`"${id}" is listed but data/${sub}/${id}.json does not exist`);
  }
}

/** a name used by two files of the same folder */
function checkUnique(files, sub, field, problems) {
  const seen = new Map();
  for (const [id, d] of files) {
    const v = d && d[field];
    if (!isText(v)) continue;
    const key = v.trim().toLowerCase();
    if (seen.has(key)) problems.push({ file: `data/${sub}/${id}.json`, message: `"${field}" "${v}" is already used by data/${sub}/${seen.get(key)}.json` });
    else seen.set(key, id);
  }
}

/**
 * Returns a list of problems, each { file, message }. Empty list = all good.
 * Things that don't block (e.g. a language with texts still in English) go to `warnings`.
 */
function validate(dataDir, warnings = []) {
  const problems = [];

  // printers
  const printers = checkFolder(dataDir, 'printers', 'bambu-lab-a1.json', checkPrinter, problems);
  checkUnique(printers, 'printers', 'name', problems);
  checkOrder(dataDir, 'printer-order.json', 'printers', new Set(printers.keys()), problems);

  // filament brands and the starting materials
  const filaments = checkFolder(dataDir, 'filaments', 'bambu-lab.json', checkFilament, problems);
  checkUnique(filaments, 'filaments', 'brand', problems);
  checkOrder(dataDir, 'filament-order.json', 'filaments', new Set(filaments.keys()), problems);
  const defaults = readTopFile(dataDir, 'default-materials.json', problems);
  if (!defaults.missing && !defaults.error) {
    const err = (message) => problems.push({ file: 'data/default-materials.json', message });
    if (!Array.isArray(defaults.value)) err('must be a list like [{ "brand": "Bambu Lab", "type": "PLA Basic", "colorName": "Black" }]');
    else {
      defaults.value.forEach((r, i) => {
        if (!r || typeof r !== 'object' || Array.isArray(r)) return err(`[${i}]: must be an object with "brand", "type" and "colorName"`);
        checkKeys(r, REF_KEYS, `[${i}]: `, err);
        const brand = [...filaments.values()].find((f) => f && f.brand === r.brand);
        const found = brand && Array.isArray(brand.materials) && brand.materials.some((m) => m && m.type === r.type && m.colorName === r.colorName);
        if (!found) err(`[${i}]: "${r.brand}" "${r.type}" "${r.colorName}" is not in data/filaments`);
      });
    }
  }

  // languages: English is the reference for keys and placeholders
  let reference = null;
  const enFile = path.join(dataDir, 'i18n', 'en.json');
  if (!fs.existsSync(enFile)) problems.push({ file: 'data/i18n/en.json', message: 'the English file is required: it is the reference for every language' });
  else {
    const parsed = parseJSON(fs.readFileSync(enFile, 'utf8').replace(/^﻿/, ''));
    if (!parsed.error && parsed.value && typeof parsed.value === 'object') {
      reference = Object.fromEntries(Object.entries(parsed.value).filter(([k]) => k !== '_language' && !k.endsWith('.mac')));
    }
  }
  const languages = checkFolder(dataDir, 'i18n', 'pt-br.json', (d, err) => checkLanguage(d, err, reference), problems);
  checkOrder(dataDir, 'language-order.json', 'i18n', new Set(languages.keys()), problems);
  if (reference) {
    for (const [id, d] of languages) {
      if (!d || typeof d !== 'object') continue;
      const missing = Object.keys(reference).filter((k) => !(k in d));
      if (missing.length) {
        warnings.push({ file: `data/i18n/${id}.json`, message: `${missing.length} text(s) not translated yet, shown in English: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ', …' : ''}` });
      }
    }
  }

  return problems;
}

function summary(dataDir) {
  const count = (sub) => (fs.existsSync(path.join(dataDir, sub)) ? fs.readdirSync(path.join(dataDir, sub)).length : 0);
  return `${count('printers')} printers, ${count('filaments')} filament brands, ${count('i18n')} languages`;
}

module.exports = { validate, WATTS_MIN, WATTS_MAX };

if (require.main === module) {
  const dataDir = path.resolve(process.argv[2] || path.join(__dirname, '..', 'data'));
  const warnings = [];
  const problems = validate(dataDir, warnings);
  // on GitHub the same messages also appear next to the file, in the pull request
  const annotate = (level, list) => {
    if (!process.env.GITHUB_ACTIONS) return;
    const esc = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
    for (const p of list) console.log(`::${level} file=${esc(p.file)},title=Data check::${esc(p.message)}`);
  };
  for (const w of warnings) console.log(`  note: ${w.file}: ${w.message}`);
  annotate('warning', warnings);
  if (problems.length) {
    console.error(`✗ data check failed: ${problems.length} problem${problems.length > 1 ? 's' : ''}\n`);
    for (const p of problems) console.error(`  ${p.file}: ${p.message}`);
    console.error('\nSee CONTRIBUTING.md for the expected format of each file.');
    annotate('error', problems);
    process.exit(1);
  }
  console.log(`✓ data check passed: ${summary(dataDir)}`);
}
