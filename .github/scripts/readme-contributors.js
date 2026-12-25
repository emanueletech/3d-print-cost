#!/usr/bin/env node
'use strict';
/*
 * Avatar dei contributori nel README, da pro/contributors.json (generato da
 * scripts/contributors.js): c'è anche chi ha contribuito con una issue, senza commit.
 * Riscrive solo la parte fra i due marcatori; il proprietario è il primo.
 * Lo lancia .github/workflows/contributori-pro.yml.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const README = path.join(ROOT, 'README.md');
const OWNER = 'emanueletech';
const START = '<!-- contributors:start -->';
const END = '<!-- contributors:end -->';

const { contributors } = JSON.parse(fs.readFileSync(path.join(ROOT, 'pro/contributors.json'), 'utf8'));
for (const u of contributors) {
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(u)) throw new Error(`nome utente non valido: ${u}`);
}
const people = [...contributors.filter((u) => u === OWNER), ...contributors.filter((u) => u !== OWNER)];
const avatars = people.map((u) =>
  `<a href="https://github.com/${u}"><img src="https://github.com/${u}.png?size=128" width="64" height="64" alt="@${u}" title="@${u}"></a>`);

const text = fs.readFileSync(README, 'utf8');
const a = text.indexOf(START);
const b = text.indexOf(END);
if (a < 0 || b < a) throw new Error('marcatori dei contributori non trovati nel README');
const next = `${text.slice(0, a + START.length)}\n${avatars.join('\n')}\n${text.slice(b)}`;
if (next !== text) fs.writeFileSync(README, next);
console.log(`README: ${people.length} contributori${next === text ? ', già aggiornato' : ''}`);
