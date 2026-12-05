#!/usr/bin/env node
'use strict';
/*
 * Checks the data files that people can edit without touching the code:
 *   data/printers/<name>.json   one file per printer
 *   data/printer-order.json     optional order of the built-in list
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
};
const SLICING_KEYS = { engine: 'required', vendor: 'required', machine: 'required', code: 'optional' };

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

/** Returns a list of problems, each { file, message }. Empty list = all good. */
function validate(dataDir) {
  const problems = [];
  const printersDir = path.join(dataDir, 'printers');
  if (!fs.existsSync(printersDir)) {
    problems.push({ file: 'data/printers', message: 'folder not found' });
    return problems;
  }

  const files = fs.readdirSync(printersDir).sort();
  const names = new Map(); // lower-case name -> file
  const ids = new Set();

  for (const file of files) {
    const rel = `data/printers/${file}`;
    const err = (message) => problems.push({ file: rel, message });
    const full = path.join(printersDir, file);
    if (fs.statSync(full).isDirectory()) {
      err('only .json files belong here, not folders');
      continue;
    }
    if (!file.endsWith('.json')) {
      err('only .json files belong here (did the file name lose its ".json" ending?)');
      continue;
    }
    if (!KEBAB.test(file)) {
      err('file name must be lower-case words joined by dashes, e.g. "bambu-lab-a1.json" (no spaces, capitals or underscores)');
    }
    ids.add(file.slice(0, -'.json'.length));

    const parsed = parseJSON(fs.readFileSync(full, 'utf8').replace(/^﻿/, ''));
    if (parsed.error) {
      err(parsed.error);
      continue;
    }
    checkPrinter(parsed.value, err);

    const name = parsed.value && parsed.value.name;
    if (isText(name)) {
      const key = name.trim().toLowerCase();
      if (names.has(key)) err(`"name" "${name}" is already used by data/printers/${names.get(key)}`);
      else names.set(key, file);
    }
  }

  const orderFile = path.join(dataDir, 'printer-order.json');
  if (fs.existsSync(orderFile)) {
    const err = (message) => problems.push({ file: 'data/printer-order.json', message });
    const parsed = parseJSON(fs.readFileSync(orderFile, 'utf8').replace(/^﻿/, ''));
    if (parsed.error) err(parsed.error);
    else if (!Array.isArray(parsed.value) || !parsed.value.every((v) => typeof v === 'string')) {
      err('must be a list of file names without ".json", e.g. ["bambu-lab-h2c", "bambu-lab-a1"]');
    } else {
      const seen = new Set();
      for (const id of parsed.value) {
        if (seen.has(id)) err(`"${id}" is listed twice`);
        seen.add(id);
        if (!ids.has(id)) err(`"${id}" is listed but data/printers/${id}.json does not exist`);
      }
    }
  }

  return problems;
}

module.exports = { validate, WATTS_MIN, WATTS_MAX };

if (require.main === module) {
  const dataDir = path.resolve(process.argv[2] || path.join(__dirname, '..', 'data'));
  const problems = validate(dataDir);
  if (problems.length) {
    console.error(`✗ data check failed: ${problems.length} problem${problems.length > 1 ? 's' : ''}\n`);
    for (const p of problems) console.error(`  ${p.file}: ${p.message}`);
    console.error('\nSee CONTRIBUTING.md → "Add your printer in 5 minutes" for the expected format.');
    // on GitHub the same messages also appear next to the file, in the pull request
    if (process.env.GITHUB_ACTIONS) {
      const esc = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
      for (const p of problems) console.log(`::error file=${esc(p.file)},title=Data check::${esc(p.message)}`);
    }
    process.exit(1);
  }
  const count = fs.readdirSync(path.join(dataDir, 'printers')).length;
  console.log(`✓ data check passed: ${count} printer file${count === 1 ? '' : 's'}`);
}
