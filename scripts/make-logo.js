/*
 * Genera logo e icone di Costo Stampa 3D dallo stesso disegno che usa l'app
 * (app/renderer/logo.js):
 *   docs/logo/   SVG e PNG: logo orizzontale, quadrato (icona), avatar (tutto campo)
 *   app/build/   icon.png (512) e icon.ico (16–256) per Windows e Linux
 *   native/      AppIcon_1024.png e AppIcon.icns (griglia macOS: 824 px su 1024),
 *                Logo/logo.png (logo per la barra laterale del Mac) e Logo/icon.png
 *                (marchio «Generato con 3D Print Cost» in fondo al preventivo del Mac)
 * Gli SVG si scrivono sempre; i PNG e le icone servono Playwright con Chromium
 * (npm i -g playwright): senza, lo script lo dice e si ferma dopo gli SVG.
 * Uso: node scripts/make-logo.js
 */
'use strict';
const fs = require('fs'); const vm = require('vm'); const path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs/logo');
const ctx = { window: {} }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'app/renderer/logo.js'), 'utf8'), ctx);
const { Logo } = ctx.window;

const SVG = {
  'logo-costo-stampa-3d.svg': Logo.svg('h', 'h'),
  'logo-costo-stampa-3d-quadrato.svg': Logo.svg('icon', 'q'),
  'avatar-costo-stampa-3d.svg': Logo.svg('square', 'a'),
};
fs.mkdirSync(OUT, { recursive: true });
for (const [f, s] of Object.entries(SVG)) fs.writeFileSync(path.join(OUT, f), s);
console.log('docs/logo: 3 SVG aggiornati');

let chromium;
try { ({ chromium } = require('playwright')); } catch {
  console.log('Playwright non trovato: PNG e icone non rigenerati');
  process.exit(0);
}

// ICO e ICNS con le immagini PNG dentro (formato accettato da Windows Vista in poi e da macOS)
function ico(pngs) {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(pngs.length, 4);
  let off = head.length;
  pngs.forEach(([size, buf], i) => {
    const e = 6 + 16 * i;
    head[e] = size >= 256 ? 0 : size; head[e + 1] = size >= 256 ? 0 : size;
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(buf.length, e + 8); head.writeUInt32LE(off, e + 12);
    off += buf.length;
  });
  return Buffer.concat([head, ...pngs.map(([, b]) => b)]);
}
function icns(entries) {
  const parts = entries.map(([type, buf]) => {
    const h = Buffer.alloc(8); h.write(type, 0, 'ascii'); h.writeUInt32BE(buf.length + 8, 4);
    return Buffer.concat([h, buf]);
  });
  const h = Buffer.alloc(8); h.write('icns', 0, 'ascii');
  h.writeUInt32BE(8 + parts.reduce((n, p) => n + p.length, 0), 4);
  return Buffer.concat([h, ...parts]);
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // disegna l'SVG su una tela trasparente w×h; inner = lato del disegno, centrato
  async function png(svg, w, h = w, inner = null) {
    const iw = inner || w, ih = inner ? (inner * h) / w : h;
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(`<html><body style="margin:0;background:transparent">
      <div style="width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center">
      ${svg.replace('<svg ', `<svg width="${iw}" height="${ih}" `)}</div></body></html>`);
    return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
  }
  const H = SVG['logo-costo-stampa-3d.svg'], ratio = 286 / 532;
  const w = (f, b) => fs.writeFileSync(path.join(ROOT, f), b);
  w('docs/logo/logo-costo-stampa-3d-1024.png', await png(H, 1024, Math.round(1024 * ratio)));
  w('docs/logo/logo-costo-stampa-3d-2048.png', await png(H, 2048, Math.round(2048 * ratio)));
  w('docs/logo/logo-costo-stampa-3d-quadrato-1024.png', await png(SVG['logo-costo-stampa-3d-quadrato.svg'], 1024));
  w('docs/logo/avatar-costo-stampa-3d-400.png', await png(SVG['avatar-costo-stampa-3d.svg'], 400));
  w('docs/logo/avatar-costo-stampa-3d-1024.png', await png(SVG['avatar-costo-stampa-3d.svg'], 1024));
  // Mac: logo per la barra laterale e la filigrana del preventivo (disegnato a 3x)
  fs.mkdirSync(path.join(ROOT, 'native/Logo'), { recursive: true });
  w('native/Logo/logo.png', await png(H, 1064, Math.round(1064 * ratio)));

  // Windows e Linux: margine come le icone di sistema; sotto i 48 px a tutto campo
  const icon = Logo.svg('icon', 'i');
  const win = (s) => png(icon, s, s, s >= 48 ? Math.round(s * 0.83) : s);
  w('native/Logo/icon.png', await png(icon, 96)); // marchio in fondo al preventivo del Mac
  w('app/build/icon.png', await win(512));
  const sizes = [16, 24, 32, 48, 64, 128, 256];
  const icoPngs = [];
  for (const s of sizes) icoPngs.push([s, await win(s)]); // una alla volta: la pagina è una sola
  w('app/build/icon.ico', ico(icoPngs));

  // macOS: griglia di Apple, disegno di 824 px al centro di 1024
  const mac = (s) => png(icon, s, s, Math.round((s * 824) / 1024));
  w('native/AppIcon_1024.png', await mac(1024));
  const types = [['icp4', 16], ['icp5', 32], ['icp6', 64], ['ic07', 128], ['ic08', 256], ['ic09', 512],
    ['ic10', 1024], ['ic11', 32], ['ic12', 64], ['ic13', 512], ['ic14', 1024]];
  const out = [];
  for (const [t, s] of types) out.push([t, await mac(s)]);
  w('native/AppIcon.icns', icns(out));
  await browser.close();
  console.log('PNG, icon.png, icon.ico, AppIcon_1024.png, AppIcon.icns e native/Logo/logo.png aggiornati');
})();
