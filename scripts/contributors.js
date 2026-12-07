#!/usr/bin/env node
'use strict';
/*
 * Writes pro/contributors.json: the GitHub accounts credited in data/
 * ("contributors" of printers, filament brands and languages).
 *
 * The apps read this file from GitHub (raw, branch main) to give the Pro
 * version to contributors who sign in with GitHub (app/lib/github.js,
 * enum GitHubPro in native/Sources/Store.swift). It is generated, not edited:
 * remove a contribution from data/ and its author loses Pro at the next check.
 *
 * Usage:  node scripts/contributors.js [--check]
 *   --check  exit 1 if pro/contributors.json is out of date (nothing written)
 * Run by .github/workflows/contributori-pro.yml after every change to data/.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'pro', 'contributors.json');

function read(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
  } catch {
    return null;
  }
}
const jsonFiles = (dir) =>
  fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => path.join(dir, f)) : [];

function collect(dataDir = path.join(ROOT, 'data')) {
  const logins = new Map(); // minuscolo → come scritto
  const add = (list) => {
    for (const u of Array.isArray(list) ? list : []) {
      if (typeof u !== 'string') continue;
      const login = u.trim().replace(/^@/, '');
      if (/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(login) && !logins.has(login.toLowerCase())) {
        logins.set(login.toLowerCase(), login);
      }
    }
  };
  for (const f of [...jsonFiles(path.join(dataDir, 'printers')), ...jsonFiles(path.join(dataDir, 'filaments'))]) {
    const d = read(f);
    if (d) add(d.contributors);
  }
  for (const f of jsonFiles(path.join(dataDir, 'i18n'))) {
    const d = read(f);
    if (d && d._language) add(d._language.contributors);
  }
  return [...logins.values()].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}

function render(list) {
  return `${JSON.stringify({ contributors: list }, null, 2)}\n`;
}

/** l'autore dell'app è sempre nell'elenco (solo qui: la scheda «Grazie a» legge data/) */
const OWNER = 'emanueletech';
function withOwner(list) {
  return list.some((u) => u.toLowerCase() === OWNER) ? list
    : [...list, OWNER].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
}

if (require.main === module) {
  const text = render(withOwner(collect()));
  const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (process.argv.includes('--check')) {
    if (current !== text) {
      console.error('pro/contributors.json is out of date: run node scripts/contributors.js');
      process.exit(1);
    }
    console.log('pro/contributors.json is up to date');
  } else if (current !== text) {
    fs.writeFileSync(OUT, text);
    console.log(`pro/contributors.json: ${JSON.parse(text).contributors.length} contributors`);
  } else {
    console.log('pro/contributors.json already up to date');
  }
}

module.exports = { collect, render, withOwner };
