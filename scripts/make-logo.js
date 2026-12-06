/*
 * Genera in docs/logo/ gli SVG del logo (orizzontale, quadrato, avatar) dallo
 * stesso disegno che usa l'app: app/renderer/logo.js con Nozzy di nozzy.js.
 * I PNG si ricavano da questi SVG (browser o qualsiasi convertitore).
 * Uso: node scripts/make-logo.js
 */
'use strict';
const fs = require('fs'); const vm = require('vm'); const path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs/logo');
const ctx = { window: {} }; vm.createContext(ctx);
for (const f of ['nozzy.js', 'logo.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'app/renderer', f), 'utf8'), ctx);
const { Logo } = ctx.window;
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'logo-costo-stampa-3d.svg'), Logo.svg('h', 'h'));
fs.writeFileSync(path.join(OUT, 'logo-costo-stampa-3d-quadrato.svg'), Logo.svg('square', 'q'));
fs.writeFileSync(path.join(OUT, 'avatar-costo-stampa-3d.svg'), Logo.svg('avatar', 'a'));
console.log('docs/logo: 3 SVG aggiornati');
