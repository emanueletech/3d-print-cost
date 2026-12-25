'use strict';
/*
 * Test di sanità delle parti che su Windows sostituiscono unzip/python:
 * lettura-scrittura zip, parsing 3mf, rimappaggio, codice Pro, mesh.
 * Si eseguono con `npm test` (solo Node, niente Electron).
 */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const zip = require('../lib/zip');
const threemf = require('../lib/threemf');
const { remap } = require('../lib/remap');
const pro = require('../lib/pro');
const store = require('../lib/store');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'printcost-test-'));
const profiles = path.join(__dirname, '..', 'resources', 'profiles');
let passed = 0;

function check(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

/* ---------- materiale di prova ---------- */

const SLICE_INFO = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <header><header_item key="X-BBL-Client-Type" value="slicer"/></header>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="prediction" value="3600"/>
    <metadata key="weight" value="16.00"/>
    <object identify_id="101" name="pezzo.stl" skipped="false"/>
    <filament id="1" tray_info_idx="GFA00" type="PLA" color="#FFFFFF" used_m="3.52" used_g="10.5"/>
    <filament id="2" tray_info_idx="GFA01" type="PLA" color="#00AE42" used_m="1.84" used_g="5.5"/>
  </plate>
  <plate>
    <metadata key="index" value="2"/>
    <metadata key="prediction" value="7200"/>
    <metadata key="weight" value="20.00"/>
    <object identify_id="102" name="altro.stl" skipped="false"/>
    <filament id="1" tray_info_idx="GFA00" type="PLA" color="#C12E1F" used_m="6.70" used_g="20"/>
  </plate>
</config>`;

const PROJECT_SETTINGS = JSON.stringify({
  filament_colour: ['#FFFFFF', '#000000'],
  filament_settings_id: ['Bambu PLA Basic @BBL H2C', 'Bambu PLA Matte @BBL H2C'],
  printer_model: 'Bambu Lab H2C',
});

const MODEL_SETTINGS = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <object id="1">
    <metadata key="name" value="pezzo.stl"/>
    <metadata key="extruder" value="2"/>
  </object>
  <object id="2">
    <metadata key="name" value="altro.stl"/>
    <metadata key="extruder" value="1"/>
  </object>
</config>`;

const MODEL_3D = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter"><resources><object id="1" type="model"/></resources>
<build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 128 128 0" printable="1"/></build></model>`;

// PNG 1×1 valido, per l'estrazione delle anteprime dei piatti
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

const sample = path.join(tmp, 'progetto.3mf');
zip.write(sample, [
  { name: '3D/3dmodel.model', data: Buffer.from(MODEL_3D) },
  { name: 'Metadata/slice_info.config', data: Buffer.from(SLICE_INFO) },
  { name: 'Metadata/project_settings.config', data: Buffer.from(PROJECT_SETTINGS) },
  { name: 'Metadata/model_settings.config', data: Buffer.from(MODEL_SETTINGS) },
  { name: 'Metadata/plate_1.png', data: PNG_1PX },
  { name: 'Metadata/plate_2.png', data: PNG_1PX },
]);

/* ---------- zip ---------- */

console.log('zip');
check('rilegge le voci scritte', () => {
  const names = zip.list(sample).map((e) => e.name);
  assert.ok(names.includes('Metadata/slice_info.config'));
  assert.strictEqual(names.length, 6);
});
check('round-trip del contenuto', () => {
  assert.strictEqual(zip.readText(sample, 'Metadata/slice_info.config'), SLICE_INFO);
  assert.deepStrictEqual(zip.read(sample, 'Metadata/plate_1.png'), PNG_1PX);
});
check('voce inesistente → null', () => {
  assert.strictEqual(zip.read(sample, 'Metadata/assente.txt'), null);
});
check('file non zip → nessuna voce', () => {
  const junk = path.join(tmp, 'junk.3mf');
  fs.writeFileSync(junk, 'questo non è uno zip');
  assert.deepStrictEqual(zip.list(junk), []);
});
check('sopravvive a un file grande e comprimibile', () => {
  const big = path.join(tmp, 'big.zip');
  const data = Buffer.alloc(3 * 1024 * 1024, 'A');
  zip.write(big, [{ name: 'big.bin', data }]);
  assert.strictEqual(zip.read(big, 'big.bin').length, data.length);
});

/* ---------- parsing 3mf ---------- */

console.log('3mf');
check('somma tempi, grammi e piatti', () => {
  const a = threemf.analyze(sample);
  assert.ok(!a.error, a.error);
  assert.strictEqual(a.plates.length, 2);
  assert.strictEqual(a.seconds, 10800);
  assert.strictEqual(a.grams, 36);
  assert.strictEqual(a.printer, 'Bambu Lab H2C');
});
check('il filamento id=1 eredita lo slot reale dell’oggetto', () => {
  const a = threemf.analyze(sample);
  // pezzo.stl usa l'estrusore 2 → tutto il piatto 1 finisce sul nero opaco
  assert.strictEqual(a.perColor['#000000|PLA Matte'], 16);
  // altro.stl usa l'estrusore 1 → bianco lucido
  assert.strictEqual(a.perColor['#FFFFFF|PLA Basic'], 20);
  assert.strictEqual(a.plates[0].colorGrams['#000000|PLA Matte'], 16);
});
check('file non 3mf → not3mf', () => {
  assert.strictEqual(threemf.analyze(path.join(tmp, 'junk.3mf')).error, 'not3mf');
});
check('3mf senza slice_info → notSliced', () => {
  const raw = path.join(tmp, 'nonslicato.3mf');
  zip.write(raw, [{ name: '3D/3dmodel.model', data: Buffer.from(MODEL_3D) }]);
  assert.strictEqual(threemf.analyze(raw).error, 'notSliced');
});
check('anteprime dei piatti in ordine', () => {
  const t = threemf.thumbnails(sample);
  assert.strictEqual(t.length, 2);
  assert.ok(t[0].startsWith('data:image/png;base64,'));
});
check('lo slot non-PLA porta il suo materiale vero nei costi', () => {
  // progetto con slot 2 in ABS: l'etichetta tipo deve dire ABS, non PLA Basic
  const abs3mf = path.join(tmp, 'con-abs.3mf');
  zip.write(abs3mf, [
    { name: '3D/3dmodel.model', data: Buffer.from(MODEL_3D) },
    { name: 'Metadata/project_settings.config', data: Buffer.from(JSON.stringify({
      filament_colour: ['#FFFFFF', '#000000'],
      filament_settings_id: ['Bambu PLA Matte @BBL H2C', 'Bambu ABS @BBL H2C'],
      filament_type: ['PLA', 'ABS'],
    })) },
  ]);
  const p = threemf.parseProject(abs3mf);
  assert.deepStrictEqual(p.slotKinds, ['PLA', 'ABS']);
  assert.deepStrictEqual(p.slotTypes, ['PLA Matte', 'ABS']);
});

/* ---------- rimappaggio griglia (ex remap.py) ---------- */

console.log('remap');
check('sposta gli item sulla griglia H2C', () => {
  const out = path.join(tmp, 'remapped.3mf');
  assert.ok(remap(sample, out, profiles), 'remap fallito');
  const xml = zip.readText(out, '3D/3dmodel.model');
  const vals = /transform="([^"]+)"/.exec(xml)[1].split(' ');
  // 128 → 37 (centratura) + 128 = 165 in X; 32 + 128 = 160 in Y
  assert.strictEqual(vals[9], '165.000000');
  assert.strictEqual(vals[10], '160.000000');
});
check('allinea il profilo macchina al H2C', () => {
  const cfg = JSON.parse(zip.readText(path.join(tmp, 'remapped.3mf'), 'Metadata/project_settings.config'));
  const machine = JSON.parse(fs.readFileSync(path.join(profiles, 'machine_H2C_04.json'), 'utf8'));
  assert.strictEqual(cfg.printer_model, machine.printer_model);
  // i dati non di macchina restano intatti
  assert.deepStrictEqual(cfg.filament_colour, ['#FFFFFF', '#000000']);
});
check('il rimappato resta leggibile come 3mf', () => {
  assert.ok(zip.list(path.join(tmp, 'remapped.3mf')).length >= 6);
});

/* ---------- versione Pro (firma Ed25519: il bot firma, l'app verifica) ---------- */

console.log('versione Pro');
const crypto = require('crypto');
// coppia usa-e-getta: il test fa la parte del bot con la privata,
// l'app verifica con la sola pubblica (iniettata al posto di quella vera)
const botKeys = crypto.generateKeyPairSync('ed25519');
const realPublicKey = store.Author.botPublicKey;
store.Author.botPublicKey = botKeys.publicKey
  .export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
const signPro = (id, key = botKeys.privateKey) =>
  `PRO-${id}.${crypto.sign(null, Buffer.from(`printcost:pro:${id}`), key).toString('hex')}`;
check('codice Pro: firmato dal bot vale per sempre, anche dal link', () => {
  const c = signPro('ls-12345');
  assert.ok(pro.validPro(c));
  assert.ok(pro.validPro(`  ${c}\n`), 'incollato con spazi');
  assert.strictEqual(pro.proFromURL(`printcost://pro?t=${encodeURIComponent(c)}`), c);
  assert.strictEqual(pro.proFromURL(`printcost://unlock?t=${encodeURIComponent(c)}`), null, 'host sbagliato');
  assert.strictEqual(pro.proFromURL(`https://esempio.it/pro?t=${encodeURIComponent(c)}`), null, 'schema sbagliato');
});
check('codice Pro: niente id alterati, firme altrui o codici malformati', () => {
  const c = signPro('tg-777');
  assert.ok(!pro.validPro(c.replace('tg-777', 'tg-778')), 'id alterato');
  assert.ok(!pro.validPro(signPro('pp-1', crypto.generateKeyPairSync('ed25519').privateKey)), 'altra chiave');
  const exp = Math.floor(Date.now() / 1000) + 600; // vecchio token di sblocco: non è un codice Pro
  assert.ok(!pro.validPro(`${exp}.${crypto.sign(null, Buffer.from(`printcost:unlock:${exp}`), botKeys.privateKey).toString('hex')}`));
  for (const bad of ['', null, true, 'PRO-.abc', 'PRO-x y.' + 'a'.repeat(128)]) assert.ok(!pro.validPro(bad));
});
check('la chiave pubblica di produzione è un hex Ed25519 plausibile', () => {
  assert.match(realPublicKey, /^[0-9a-f]{64}$/);
});

/* ---------- store ---------- */

console.log('store');
check('salva e ricarica il database', () => {
  store.init(tmp);
  const s = store.load();
  assert.ok(s.materials.length > 10 && s.printers.length > 5);
  s.kwh = 0.31;
  s.materials[0].salePrice = 15;
  store.save(s);
  const back = store.load();
  assert.strictEqual(back.kwh, 0.31);
  assert.strictEqual(back.materials[0].salePrice, 15);
});
check('i materiali hanno la marca; quelli salvati prima la ricavano dai preset', () => {
  assert.ok(store.load().materials.every((m) => m.brand === 'Bambu Lab'), 'i default sono Bambu Lab');
  const s = store.load();
  s.materials = [
    { name: 'Black', type: 'PLA+', colorHex: '#1A1A1A', costPerKg: 18.99, densityGcm3: 1.24 }, // SUNLU (eSun lo chiama "Nero")
    { name: 'Nero', type: 'PLA+', colorHex: '#1A1A1A', costPerKg: 19.99, densityGcm3: 1.24 }, // eSun
    { name: 'Nuovo', type: 'PLA Basic', colorHex: '#8E9089', costPerKg: 22.99, densityGcm3: 1.24 }, // solo Bambu vende "PLA Basic"
    { name: 'Viola', type: 'PLA+', colorHex: '#7B2D8E', costPerKg: 20, densityGcm3: 1.24 }, // PLA+ di più marche: non si indovina
    { brand: '', name: 'Mio', type: 'PLA Basic', colorHex: '#123456', costPerKg: 20, densityGcm3: 1.24 }, // marca tolta dall'utente: resta vuota
  ];
  store.save(s);
  assert.deepStrictEqual(store.load().materials.map((m) => m.brand), ['SUNLU', 'eSun', 'Bambu Lab', '', '']);
});
check('migrazione: reinserisce le stampanti predefinite mancanti', () => {
  const s = store.load();
  s.printers = s.printers.filter((p) => p.name !== 'Snapmaker U1');
  store.save(s);
  const back = store.load();
  assert.ok(back.printers.some((p) => p.name === 'Snapmaker U1'));
  assert.strictEqual(back.printers[back.printers.length - 1].name, 'Altra', 'la generica resta in fondo');
});
check('store.json corrotto → si riparte dai default', () => {
  fs.writeFileSync(path.join(tmp, 'store.json'), '{rotto');
  assert.strictEqual(store.load().kwh, 0.209);
});
check('i preset materiali coprono tutte le marche di data/filaments, "Generico" in fondo', () => {
  const files = fs.readdirSync(path.join(__dirname, '..', '..', 'data', 'filaments'));
  const brands = store.presetBrands();
  assert.strictEqual(brands.length, files.length);
  assert.strictEqual(brands[brands.length - 1], 'Generico');
});
check('registro costi: nasce vuoto e sopravvive a uno store vecchio', () => {
  assert.deepStrictEqual(store.emptyState().history, []);
  // store salvato prima della v1.3, senza campo history → reintegrato vuoto
  const s = store.load();
  delete s.history;
  store.save(s);
  assert.deepStrictEqual(store.load().history, []);
  // una voce salvata resta
  const s2 = store.load();
  s2.history.unshift({ date: '2026-08-14T10:00:00Z', name: 'test', printer: 'X', plates: 1, grams: 10, seconds: 60, material: 0.2, energy: 0.01, wear: 0, setup: 0.15, failure: 0, total: 0.36 });
  store.save(s2);
  assert.strictEqual(store.load().history.length, 1);
});
check('preventivo: default sensati e campi nuovi reintegrati', () => {
  const q = store.emptyState().quote;
  assert.strictEqual(q.mode, 'pct');
  assert.strictEqual(q.pct, 30);
  // store vecchio con un quote parziale → i campi mancanti tornano dai default
  const s = store.load();
  s.quote = { biz: 'Officina 3D' };
  store.save(s);
  const back = store.load().quote;
  assert.strictEqual(back.biz, 'Officina 3D');
  assert.strictEqual(back.validity, 30);
  assert.strictEqual(back.detail, true);
});

/* ---------- dati delle stampanti (data/printers) ---------- */

console.log('dati');
const { validate } = require('../../scripts/validate-data');
const dataRoot = path.join(__dirname, '..', '..', 'data');

/** cartella data/ di prova: { 'printers/x.json': oggetto o testo, 'printer-order.json': [...] } */
function fakeData(files) {
  const dir = fs.mkdtempSync(path.join(tmp, 'data-'));
  fs.mkdirSync(path.join(dir, 'printers'));
  for (const [rel, body] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, rel), typeof body === 'string' ? body : JSON.stringify(body));
  }
  return dir;
}
const okPrinter = (name, extra = {}) => ({ name, watts: 100, wearPerHour: 0.05, setupCost: 0.15, source: 'smart plug', ...extra });

check('i file in data/ del repository passano il controllo', () => {
  assert.deepStrictEqual(validate(dataRoot), []);
});
check('le predefinite vengono da data/printers, nell\'ordine del file d\'ordine, con "Altra" in fondo', () => {
  const order = JSON.parse(fs.readFileSync(path.join(dataRoot, 'printer-order.json'), 'utf8'));
  const list = store.defaultPrinters();
  const files = fs.readdirSync(path.join(dataRoot, 'printers'));
  assert.strictEqual(list.length, files.length + 1);
  const first = order.map((id) => JSON.parse(fs.readFileSync(path.join(dataRoot, 'printers', `${id}.json`), 'utf8')).name);
  assert.deepStrictEqual(list.slice(0, first.length).map((p) => p.name), first);
  assert.strictEqual(list[list.length - 1].name, 'Altra');
  assert.ok(list.every((p) => !('source' in p)), 'la fonte resta nei dati, non entra nello store');
  // copie indipendenti: modificarne una non tocca la chiamata successiva
  list[0].watts = 1;
  assert.notStrictEqual(store.defaultPrinters()[0].watts, 1);
});
check('una stampante non elencata nel file d\'ordine va dopo le elencate, per nome di file', () => {
  const dir = fakeData({
    'printers/zeta.json': okPrinter('Zeta'),
    'printers/alfa.json': okPrinter('Alfa'),
    'printers/beta.json': okPrinter('Beta', { slicing: { engine: 'bambu', vendor: 'BBL', machine: 'Beta', code: 'B' } }),
    'printer-order.json': ['zeta'],
  });
  const list = store.loadPrinterData(dir);
  assert.deepStrictEqual(list.map((p) => p.name), ['Zeta', 'Alfa', 'Beta']);
  assert.strictEqual(list[1].slicing, null);
  assert.strictEqual(list[2].slicing.code, 'B');
});
check('controllo dati: segnala campi, tipi, watt, fonte, nomi doppi e nomi di file', () => {
  const dir = fakeData({
    'printers/Bad_Name.json': okPrinter('Uno'),
    'printers/due.json': okPrinter('uno'),
    'printers/tre.json': { name: 'Tre', watts: '110', wearPerHour: 0.1, setupCost: 0.15, source: ' ' },
    'printers/quattro.json': okPrinter('Quattro', { watts: 5000, colour: 'red' }),
    'printers/cinque.json': { name: 'Cinque', watts: 100 },
    'printers/sei.json': '{ "name": "Sei", }',
    'printers/sette.json': okPrinter('Altra'),
    'printers/otto.json': okPrinter('Otto', { slicing: { engine: 'cura', vendor: 'X', machine: 'Y' } }),
    'printers/note.txt': 'ciao',
    'printer-order.json': ['due', 'manca', 'due'],
  });
  const msgs = validate(dir).map((p) => `${p.file}: ${p.message}`).join('\n');
  for (const expected of [
    /Bad_Name\.json: file name must be lower-case/,
    /due\.json: "name" "uno" is already used/,
    /tre\.json: "watts" must be a number/,
    /tre\.json: "source" must say/,
    /quattro\.json: "watts" is 5000/,
    /quattro\.json: unknown field "colour"/,
    /cinque\.json: missing field "wearPerHour"/,
    /cinque\.json: missing field "source"/,
    /sei\.json: is not valid JSON/,
    /sette\.json: "name" cannot be "Altra"/,
    /otto\.json: slicing: "engine" must be one of/,
    /note\.txt: only \.json files/,
    /printer-order\.json: "due" is listed twice/,
    /printer-order\.json: "manca" is listed but/,
  ]) assert.match(msgs, expected);
});

const mat1 = (type, colorName, extra = {}) => ({ type, colorName, hex: '#112233', costPerKg: 20, density: 1.24, ...extra });
const fil = (brand, materials) => ({ brand, source: 'shop page', materials });

check('materiali: marche nell\'ordine del file d\'ordine, "Generico" in fondo, materiali di partenza dai preset', () => {
  const dir = fakeData({});
  fs.mkdirSync(path.join(dir, 'filaments'));
  for (const [f, body] of Object.entries({
    'filaments/generico.json': fil('Generico', [mat1('PLA', '—')]),
    'filaments/zeta.json': fil('Zeta', [mat1('PETG', 'Nero', { hex: '#abcdef' })]),
    'filaments/alfa.json': fil('Alfa', [mat1('PLA', 'Rosso', { costPerKg: 18 })]),
    'filament-order.json': ['zeta'],
    'default-materials.json': [{ brand: 'Alfa', type: 'PLA', colorName: 'Rosso' }, { brand: 'Manca', type: 'PLA', colorName: 'X' }],
  })) fs.writeFileSync(path.join(dir, f), JSON.stringify(body));
  const presets = store.loadPresetData(dir);
  assert.deepStrictEqual([...new Set(presets.map((p) => p.brand))], ['Zeta', 'Alfa', 'Generico']);
  assert.strictEqual(presets[0].hex, '#ABCDEF', 'esadecimale in maiuscolo');
  const mats = store.loadDefaultMaterialData(dir);
  assert.strictEqual(mats.length, 1, 'un riferimento a un preset che non esiste viene saltato');
  assert.deepStrictEqual(mats[0], { brand: 'Alfa', name: 'Rosso', type: 'PLA', colorHex: '#112233', costPerKg: 18, densityGcm3: 1.24, stockKg: null, salePrice: null });
});
check('lingue: ordine, varianti .mac escluse, menu con ripiego inglese', () => {
  const i18nLib = require('../lib/i18n');
  const dir = fakeData({});
  fs.mkdirSync(path.join(dir, 'i18n'));
  const meta = (label) => ({ label, flag: '🏳️', currency: 'eur', locale: 'xx-XX' });
  fs.writeFileSync(path.join(dir, 'i18n', 'en.json'), JSON.stringify({ _language: meta('English'), hi: 'Hi', 'hi.mac': 'Hi Mac', 'menu.file': 'File', 'menu.quit': 'Quit' }));
  fs.writeFileSync(path.join(dir, 'i18n', 'de.json'), JSON.stringify({ _language: meta('Deutsch'), hi: 'Hallo', 'menu.file': 'Datei' }));
  fs.writeFileSync(path.join(dir, 'i18n', 'it.json'), JSON.stringify({ _language: meta('Italiano'), hi: 'Ciao' }));
  fs.writeFileSync(path.join(dir, 'language-order.json'), JSON.stringify(['it']));
  const d = i18nLib.load(dir);
  assert.deepStrictEqual(d.languages.map((l) => l.id), ['it', 'de', 'en']);
  assert.deepStrictEqual(d.strings.en, { hi: 'Hi', 'menu.file': 'File', 'menu.quit': 'Quit' });
  // la sezione menu della lingua reale, completata dall'inglese
  const real = i18nLib.section('menu.', 'it');
  assert.strictEqual(real.file, 'File');
  assert.ok(real.quit && real.open, 'tutte le voci del menu presenti');
});
check('i testi delle due app: ogni lingua ha le stesse chiavi e gli stessi %@ dell\'inglese', () => {
  const warnings = [];
  assert.deepStrictEqual(validate(dataRoot, warnings), []);
  assert.deepStrictEqual(warnings, [], 'nessun testo mancante nelle lingue presenti');
});
check('controllo dati: filamenti, materiali di partenza e lingue', () => {
  const dir = fakeData({ 'printers/ok.json': okPrinter('Ok') });
  fs.mkdirSync(path.join(dir, 'filaments'));
  fs.mkdirSync(path.join(dir, 'i18n'));
  const meta = { label: 'X', flag: 'X', currency: 'eur', locale: 'xx' };
  for (const [f, body] of Object.entries({
    'filaments/uno.json': fil('Uno', [mat1('PLA', 'Nero', { hex: '000000' }), mat1('PLA', 'Nero'), mat1('PLA', 'Blu', { costPerKg: '20', density: 9 })]),
    'filaments/due.json': fil('uno', []),
    'default-materials.json': [{ brand: 'Uno', type: 'PLA', colorName: 'Verde' }],
    'i18n/en.json': { _language: meta, hello: 'Hello %@', bye: 'Bye' },
    'i18n/de.json': { _language: { ...meta, currency: 'yen' }, hello: 'Hallo', helo: 'Tippfehler' },
  })) fs.writeFileSync(path.join(dir, f), JSON.stringify(body));
  const warnings = [];
  const msgs = validate(dir, warnings).map((p) => `${p.file}: ${p.message}`).join('\n');
  for (const expected of [
    /uno\.json: materials\[0\]: "hex" must be a color/,
    /uno\.json: materials\[1\]: "PLA" "Nero" appears twice/,
    /uno\.json: materials\[2\]: "costPerKg" must be a number/,
    /uno\.json: materials\[2\]: "density" must be a number between/,
    /due\.json: "materials" must be a list with at least one/,
    /uno\.json: "brand" "Uno" is already used by data\/filaments\/due\.json/,
    /default-materials\.json: \[0\]: "Uno" "PLA" "Verde" is not in data\/filaments/,
    /de\.json: _language: "currency" must be one of/,
    /de\.json: "hello" must contain %@ exactly 1/,
    /de\.json: "helo" is not a key of data\/i18n\/en\.json/,
  ]) assert.match(msgs, expected);
  assert.match(warnings.map((w) => `${w.file}: ${w.message}`).join('\n'), /de\.json: 1 text\(s\) not translated yet, shown in English: bye/);
});

/* ---------- mesh & pose ---------- */

console.log('mesh');
global.window = {};
require('../renderer/mesh');
const MeshLib = global.window.MeshLib;

/** cubo 20×20×20 chiuso, con le normali rivolte all'esterno come in uno STL valido */
function cubeSTL() {
  const s = 20;
  const v = [
    [0, 0, 0, s, s, 0, s, 0, 0], [0, 0, 0, 0, s, 0, s, s, 0], // base, normale −Z
    [0, 0, s, s, 0, s, s, s, s], [0, 0, s, s, s, s, 0, s, s], // sommità, +Z
    [0, 0, 0, 0, s, s, 0, s, 0], [0, 0, 0, 0, 0, s, 0, s, s], // x=0, −X
    [s, 0, 0, s, s, 0, s, s, s], [s, 0, 0, s, s, s, s, 0, s], // x=s, +X
    [0, 0, 0, s, 0, 0, s, 0, s], [0, 0, 0, s, 0, s, 0, 0, s], // y=0, −Y
    [0, s, 0, s, s, s, s, s, 0], [0, s, 0, 0, s, s, s, s, s], // y=s, +Y
  ].flat();
  return MeshLib.exportSTL(new Float32Array(v));
}

check('legge lo STL binario che scrive', () => {
  const verts = MeshLib.parse(cubeSTL(), 'stl');
  assert.strictEqual(verts.length, 12 * 9);
  const b = MeshLib.bounds(verts, null);
  assert.deepStrictEqual(b.hi, [20, 20, 20]);
  // ogni faccia del cubo guarda verso l'esterno: la normale è opposta al centro
  for (let i = 0; i < verts.length; i += 9) {
    const g = MeshLib.faceGeometry(verts, i);
    const cx = (verts[i] + verts[i + 3] + verts[i + 6]) / 3 - 10;
    const cy = (verts[i + 1] + verts[i + 4] + verts[i + 7]) / 3 - 10;
    const cz = (verts[i + 2] + verts[i + 5] + verts[i + 8]) / 3 - 10;
    assert.ok(g.nx * cx + g.ny * cy + g.nz * cz > 0, `faccia ${i / 9} rivolta all'interno`);
  }
});
check('legge un OBJ con facce quadrate', () => {
  const obj = 'v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1 2 3 4\n';
  const verts = MeshLib.parse(new TextEncoder().encode(obj).buffer, 'obj');
  assert.strictEqual(verts.length, 18, 'il quadrato diventa due triangoli');
});
check('appoggia il modello al piatto', () => {
  const verts = MeshLib.parse(cubeSTL(), 'stl');
  const placed = MeshLib.place(verts, null);
  const b = MeshLib.bounds(placed, null);
  assert.strictEqual(b.lo[2], 0, 'z minima a zero');
  assert.ok(Math.abs(b.lo[0] + b.hi[0]) < 1e-4, 'centrato in X');
});
check('un cubo non ha superfici da supportare', () => {
  const poses = MeshLib.candidates(MeshLib.parse(cubeSTL(), 'stl'), 45);
  assert.strictEqual(poses.length, 7);
  assert.ok(poses.every((p) => p.supportArea < 1e-3));
  assert.ok(poses.every((p) => Math.abs(p.height - 20) < 1e-3));
});
check('una tettoia in sbalzo richiede supporti', () => {
  // pensilina 20×20 rivolta in giù a quota 10, tenuta su da un pilastrino
  const roof = [
    [0, 0, 10, 20, 20, 10, 20, 0, 10],
    [0, 0, 10, 0, 20, 10, 20, 20, 10],
  ].flat();
  const post = [0, 0, 0, 0, 0, 10, 1, 0, 10]; // verticale: né appoggio né sbalzo
  const verts = MeshLib.parse(MeshLib.exportSTL(new Float32Array([...roof, ...post])), 'stl');
  const stats = MeshLib.poseStats(verts, 'orig', MeshLib.IDENTITY.slice(), 45);
  assert.ok(Math.abs(stats.supportArea - 400) < 1e-3, `attesi 400 mm², trovati ${stats.supportArea}`);

  // la stessa superficie appoggiata al piatto non è uno sbalzo, è il contatto
  const onBed = MeshLib.poseStats(new Float32Array(roof), 'orig', MeshLib.IDENTITY.slice(), 45);
  assert.strictEqual(onBed.supportArea, 0);
  assert.ok(Math.abs(onBed.contactArea - 400) < 1e-3);
});

/* ---------- profili per stampante (v1.2): appiattimento inherits ---------- */

console.log('profili');
const slicer = require('../lib/slicer');
check('appiattisce la catena inherits e il figlio vince', () => {
  const dir = path.join(tmp, 'presets');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'base comune.json'), JSON.stringify({
    name: 'base comune', layer_height: '0.2', wall_loops: '2', ooze_prevention: '1',
  }));
  fs.writeFileSync(path.join(dir, 'medio.json'), JSON.stringify({
    name: 'medio', inherits: 'base comune', wall_loops: '3',
  }));
  fs.writeFileSync(path.join(dir, 'foglia @BBL X1C.json'), JSON.stringify({
    name: 'foglia @BBL X1C', inherits: 'medio', printable_area: ['0x0', '256x0', '256x256', '0x256'],
  }));
  const flat = slicer.flattenPreset(dir, 'foglia @BBL X1C', tmp);
  assert.ok(flat, 'appiattimento riuscito');
  const obj = JSON.parse(fs.readFileSync(flat, 'utf8'));
  assert.strictEqual(obj.inherits, undefined, 'inherits rimosso');
  assert.strictEqual(obj.wall_loops, '3', 'il figlio intermedio vince sulla base');
  assert.strictEqual(obj.layer_height, '0.2', 'i valori della base sopravvivono');
  assert.strictEqual(obj.name, 'foglia @BBL X1C', 'il nome resta quello della foglia');
  assert.ok(Array.isArray(obj.printable_area), 'i campi della foglia ci sono');
});
check('catena inherits interrotta → null, senza eccezioni', () => {
  const dir = path.join(tmp, 'presets');
  fs.writeFileSync(path.join(dir, 'orfano.json'), JSON.stringify({ name: 'orfano', inherits: 'inesistente' }));
  assert.strictEqual(slicer.flattenPreset(dir, 'orfano', tmp), null);
  assert.strictEqual(slicer.flattenPreset(dir, 'mai-esistito', tmp), null);
});
check('profili filamento per tipo: ABS/ASA/PC risolti, il dedicato vince sul generico', () => {
  // albero profili finto: per ABS c'è il profilo della stampante, per ASA solo il generico
  const root = path.join(tmp, 'bbl-fake');
  const fdir = path.join(root, 'filament');
  fs.mkdirSync(fdir, { recursive: true });
  fs.writeFileSync(path.join(fdir, 'Bambu ABS @BBL H2C.json'), JSON.stringify({ name: 'Bambu ABS @BBL H2C' }));
  fs.writeFileSync(path.join(fdir, 'Generic ABS @base.json'), JSON.stringify({ name: 'Generic ABS @base' }));
  fs.writeFileSync(path.join(fdir, 'Generic ASA @base.json'), JSON.stringify({ name: 'Generic ASA @base' }));
  const r = { code: 'H2C', sfx: '', root };
  const abs = slicer.bambuFilamentFor('ABS', r, tmp);
  assert.ok(abs, 'ABS risolto');
  assert.strictEqual(JSON.parse(fs.readFileSync(abs, 'utf8')).name, 'Bambu ABS @BBL H2C', 'il profilo della stampante vince');
  const asa = slicer.bambuFilamentFor('ASA', r, tmp);
  assert.ok(asa, 'ASA risolto dal generico');
  assert.strictEqual(JSON.parse(fs.readFileSync(asa, 'utf8')).name, 'Generic ASA @base');
  assert.strictEqual(slicer.bambuFilamentFor('PC', r, tmp), null, 'PC senza profili → null, senza eccezioni');
  assert.strictEqual(slicer.bambuFilamentFor('LEGNO', r, tmp), null, 'tipo sconosciuto → null');
});
check('il rimappato segue il letto della macchina di destinazione', () => {
  // macchina finta 256×256 senza doppio ugello: offset zero, niente bande
  const machinePath = path.join(tmp, 'macchina-256.json');
  fs.writeFileSync(machinePath, JSON.stringify({
    name: 'Macchina 256', printable_area: ['0x0', '256x0', '256x256', '0x256'], printable_height: '250',
  }));
  const src = path.join(tmp, 'per-remap.3mf');
  const dst = path.join(tmp, 'rimappato-256.3mf');
  fs.copyFileSync(path.join(tmp, 'progetto.3mf'), src);
  assert.ok(remap(src, dst, profiles, machinePath), 'remap riuscito');
  const cfg = JSON.parse(zip.read(dst, 'Metadata/project_settings.config').toString('utf8'));
  assert.deepStrictEqual(cfg.printable_area, ['0x0', '256x0', '256x256', '0x256'], 'letto della macchina passata');
  assert.strictEqual(cfg.printable_height, '250', 'altezza della macchina passata');
});

/* ---------- Ottimizza piatti: i pezzi ci stanno sul piatto? ---------- */

console.log('ingombro');
const PlateFit = require('../renderer/platefit');
check('piatto per stampante: A1 mini piccolo, sconosciuta 256 × 256', () => {
  assert.deepStrictEqual(PlateFit.bedFor('Bambu Lab A1 mini'), { w: 180, h: 180, known: true });
  assert.deepStrictEqual(PlateFit.bedFor('Bambu Lab A1'), { w: 256, h: 256, known: true });
  assert.deepStrictEqual(PlateFit.bedFor('Bambu Lab H2C'), { w: 325, h: 320, known: true });
  assert.deepStrictEqual(PlateFit.bedFor('Bambu Lab X1 Carbon'), { w: 256, h: 256, known: true });
  assert.deepStrictEqual(PlateFit.bedFor('Stampante misteriosa'), { w: 256, h: 256, known: false });
});
check('rettangoli dal plate_N.json di Bambu Studio', () => {
  const json = JSON.stringify({ bbox_all: [10, 10, 90, 60], bbox_objects: [
    { id: 1, name: 'a', area: 900, layer_height: 0.2, bbox: [10, 10, 40, 40] },
    { id: 2, name: 'b', area: 500, layer_height: 0.2, bbox: [50, 10, 90, 60] },
  ] });
  assert.deepStrictEqual(PlateFit.rectsFromJSON(json), [[30, 30], [40, 50]]);
  assert.strictEqual(PlateFit.rectsFromJSON('{}'), null);
  assert.strictEqual(PlateFit.rectsFromJSON('non json'), null);
});
check('pezzi piccoli: tre piatti in uno; pezzi grandi: restano separati', () => {
  const lim = { maxSeconds: 8 * 3600, maxGrams: 400 };
  const small = (i) => ({ index: i, seconds: 1800, grams: 20, rects: [[40, 40]] });
  assert.strictEqual(PlateFit.pack([small(1), small(2), small(3)], PlateFit.bedFor('A1 mini'), lim), 1);
  // 170 × 170 + margine: uno per piatto sia sulla A1 mini (180 × 180) sia sulla H2C (325 × 320)
  const big = (i) => ({ index: i, seconds: 1800, grams: 20, rects: [[170, 170]] });
  assert.strictEqual(PlateFit.pack([big(1), big(2), big(3)], PlateFit.bedFor('A1 mini'), lim), 3);
  assert.strictEqual(PlateFit.pack([big(1), big(2)], PlateFit.bedFor('H2C'), lim), 2);
  // stessi pezzi medi: la A1 mini ne tiene meno della H2C
  const mid = (i) => ({ index: i, seconds: 600, grams: 10, rects: [[80, 70]] });
  const six = [1, 2, 3, 4, 5, 6].map(mid);
  assert.ok(PlateFit.pack(six, PlateFit.bedFor('A1 mini'), lim) > PlateFit.pack(six, PlateFit.bedFor('H2C'), lim));
  // il limite di tempo vale anche se lo spazio basta
  const long = (i) => ({ index: i, seconds: 5 * 3600, grams: 20, rects: [[20, 20]] });
  assert.strictEqual(PlateFit.pack([long(1), long(2)], PlateFit.bedFor('H2C'), lim), 2);
  // senza rettangoli non si sa: null (si usa la stima di prima)
  assert.strictEqual(PlateFit.pack([small(1), { index: 2, seconds: 1, grams: 1, rects: null }], PlateFit.bedFor('A1'), lim), null);
});
check('analyze legge l’ingombro dei pezzi dal 3mf', () => {
  const withBoxes = path.join(tmp, 'ingombro.3mf');
  zip.write(withBoxes, [
    { name: 'Metadata/slice_info.config', data: Buffer.from(SLICE_INFO) },
    { name: 'Metadata/project_settings.config', data: Buffer.from(PROJECT_SETTINGS) },
    { name: 'Metadata/plate_2.json', data: Buffer.from(JSON.stringify({ bbox_objects: [{ bbox: [0, 0, 25, 10] }] })) },
  ]);
  const a = threemf.analyze(withBoxes);
  assert.strictEqual(a.plates[0].rects, null); // piatto 1 senza plate_1.json
  assert.deepStrictEqual(a.plates[1].rects, [[25, 10]]);
});

/* ---------- costo per file (v1.3, confronto stampanti) ---------- */

console.log('costo');
const cost = require('../renderer/cost');
check('scompone il costo di un insieme di piatti', () => {
  const plates = [
    { index: 1, seconds: 3600, grams: 100, colorGrams: { '#FFFFFF|PLA Basic': 100 } },
    { index: 2, seconds: 1800, grams: 50, colorGrams: { '#000000|PLA Matte': 50 } },
  ];
  const b = cost.breakdown(plates, {
    watts: 100, kwh: 0.2, wearPerHour: 0.1, setupCost: 0.5, failurePct: 10, perKg: () => 20,
  });
  assert.strictEqual(b.seconds, 5400);
  assert.strictEqual(b.grams, 150);
  assert.ok(Math.abs(b.material - 3) < 1e-9, '150 g × 20 €/kg');
  assert.ok(Math.abs(b.kWh - 0.15) < 1e-9, '1,5 h × 100 W');
  assert.ok(Math.abs(b.energy - 0.03) < 1e-9);
  assert.ok(Math.abs(b.wear - 0.15) < 1e-9);
  assert.ok(Math.abs(b.setup - 1) < 1e-9, '2 piatti × 0,50 €');
  assert.ok(Math.abs(b.total - 4.18 * 1.1) < 1e-9, 'base + 10% fallimenti');
});
check('il prezzo al kg arriva da colore e tipo del piatto', () => {
  const plates = [{ index: 1, seconds: 0, grams: 1000, colorGrams: { '#C12E1F|PLA Basic': 1000 } }];
  const b = cost.breakdown(plates, {
    watts: 0, kwh: 0, wearPerHour: 0, setupCost: 0, failurePct: 0,
    perKg: (hex, type) => (hex === '#C12E1F' && type === 'PLA Basic' ? 25 : 0),
  });
  assert.strictEqual(b.material, 25);
  assert.strictEqual(b.total, 25);
});
check('due stampanti sugli stessi piatti: cambia solo la parte macchina', () => {
  const plates = [{ index: 1, seconds: 7200, grams: 200, colorGrams: { '#FFFFFF|PLA Basic': 200 } }];
  const shared = { kwh: 0.25, failurePct: 0, perKg: () => 20 };
  const a = cost.breakdown(plates, { ...shared, watts: 180, wearPerHour: 0.12, setupCost: 0.15 });
  const b = cost.breakdown(plates, { ...shared, watts: 80, wearPerHour: 0.04, setupCost: 0.15 });
  assert.strictEqual(a.material, b.material, 'stesso materiale');
  assert.strictEqual(a.setup, b.setup, 'stesso setup');
  assert.ok(a.energy > b.energy, 'più watt → più energia');
  assert.ok(a.total > b.total, 'la macchina più energivora costa di più');
});

/* ---------- contributi automatici (scripts/auto-merge-data.js) ---------- */

console.log('contributi automatici');
const bot = require('../../scripts/auto-merge-data');

check('i pulsanti per contribuire, nelle due app, portano a sezioni vere della guida', () => {
  const repo = path.join(__dirname, '..', '..');
  const read = (f) => fs.readFileSync(path.join(repo, f), 'utf8');
  // come GitHub: minuscolo, via la punteggiatura e le emoji, spazi → trattini
  const slug = (h) => h.trim().toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replace(/ /g, '-');
  const sections = new Set([...read('CONTRIBUTING.md').matchAll(/^#+ (.+)$/gm)].map((m) => slug(m[1])));
  const js = [...read('app/renderer/app.js').matchAll(/guide\('([^']+)', '([^']+)'\)/g)].map((m) => [m[1], m[2]]);
  const swift = [...read('native/Sources/Community.swift').matchAll(/section = it \? "([^"]+)" : "([^"]+)"/g)].map((m) => [m[1], m[2]]);
  assert.strictEqual(js.length, 5);
  for (const s of js.flat()) assert.ok(sections.has(s), `sezione mancante in CONTRIBUTING.md: ${s}`);
  assert.deepStrictEqual(js.map(String).sort(), swift.map(String).sort(), 'app Mac e Windows/Linux: stessi link');
});
check('si uniscono da soli solo file nuovi in data/printers e data/filaments', () => {
  assert.ok(bot.ALLOWED.test('data/printers/prusa-mk4s.json'));
  assert.ok(bot.ALLOWED.test('data/filaments/sunlu.json'));
  for (const f of ['data/i18n/de.json', 'data/printer-order.json', 'app/main.js', '.github/workflows/x.yml',
    'data/printers/../x.json', 'data/printers/Prusa.json', 'data/filaments/sub/x.json']) {
    assert.ok(!bot.ALLOWED.test(f), f);
  }
});

check('marca regolare del suo autore: nessun problema', () => {
  const brand = { brand: 'SUNLU', source: 'store', materials: [{ type: 'PLA', colorName: 'Black', hex: '#000000', costPerKg: 18, density: 1.24 }], contributors: ['someone'] };
  assert.deepStrictEqual(bot.extraChecks('data/filaments/sunlu.json', brand, 'someone'), []);
  assert.deepStrictEqual(bot.extraChecks('data/printers/x.json', okPrinter('X', { contributors: ['Someone'] }), 'someone'), []);
});

check('issue chiuse dalla PR: "Closes #11", "fixes #3", non "see #5"', () => {
  assert.deepStrictEqual(bot.closedIssues('Adds SUNLU.\n\nCloses #11.'), [11]);
  assert.deepStrictEqual(bot.closedIssues('Fixes #3 and resolves: #4, see #5'), [3, 4]);
  assert.deepStrictEqual(bot.closedIssues(null), []);
  assert.deepStrictEqual(bot.titleIssues('data: add Polymaker filament presets (#10)'), [10]);
  assert.deepStrictEqual(bot.titleIssues('data: add K1 #9'), []);
  assert.ok(bot.REQUEST.test('Add printer: Creality K1 series') && bot.REQUEST.test('Add filament brand: Polymaker'));
  assert.ok(!bot.REQUEST.test('Bug: the app crashes'));
});

check('crediti a un altro, markup e valori strani non passano', () => {
  const p = okPrinter('X', { contributors: ['other'] });
  assert.ok(bot.extraChecks('data/printers/x.json', p, 'me').some((m) => m.includes('contributors')));
  assert.ok(bot.extraChecks('data/printers/x.json', okPrinter('X', { contributors: ['me', 'friend'] }), 'me').some((m) => m.includes('contributors')));
  assert.ok(bot.extraChecks('data/printers/x.json', okPrinter('<b>X</b>', { contributors: ['me'] }), 'me').some((m) => m.includes('<')));
  const cheap = { brand: 'B', source: 's', materials: [{ type: 'PLA', colorName: 'Black', hex: '#000000', costPerKg: 0.5, density: 1.24 }], contributors: ['me'] };
  assert.ok(bot.extraChecks('data/filaments/b.json', cheap, 'me').some((m) => m.includes('owner will check')));
  assert.ok(bot.extraChecks('data/printers/x.json', okPrinter('X', { wearPerHour: 9, contributors: ['me'] }), 'me').some((m) => m.includes('owner will check')));
});

// ---------- magazzino delle bobine (v1.4.4) ----------
const stock = require('../renderer/stock');

check('magazzino: le bobine da comprare tengono conto della scorta', () => {
  const black = { brand: 'B', name: 'Black', type: 'PLA', colorHex: '#000000', stockKg: 0.5 };
  const white = { brand: 'B', name: 'White', type: 'PLA', colorHex: '#FFFFFF', stockKg: null };
  const matFor = (hex) => (hex === '#000000' || hex === '#111111' ? black : hex === '#FFFFFF' ? white : null);
  const rows = stock.need([
    { hex: '#000000', type: 'PLA', grams: 300 },
    { hex: '#111111', type: 'PLA', grams: 1400 }, // stesso materiale: la scorta rimasta è 200 g
    { hex: '#FFFFFF', type: 'PLA', grams: 200 },  // scorta non impostata: come prima, 1 bobina
    { hex: '#FF0000', type: 'PLA', grams: 2100 }, // nessun materiale: 3 bobine
  ], matFor);
  assert.deepStrictEqual(rows.map((r) => [r.stockG, r.shortG, r.spools]), [[500, 0, 0], [200, 1200, 2], [null, 0, 1], [null, 0, 3]]);
});

check('magazzino: salvare nello storico toglie i grammi, cancellare li rimette', () => {
  const mats = [
    { brand: 'B', name: 'Black', type: 'PLA', colorHex: '#000000', stockKg: 1 },
    { brand: 'B', name: 'Red', type: 'PLA', colorHex: '#ff0000', stockKg: 0.1 },
    { brand: 'B', name: 'White', type: 'PLA', colorHex: '#FFFFFF', stockKg: null },
  ];
  const matFor = (hex) => mats.find((m) => m.colorHex.toUpperCase() === hex.toUpperCase()) || null;
  const used = stock.consume({ '#000000|PLA': 250.4, '#FF0000|PLA': 300, '#FFFFFF|PLA': 80 }, matFor);
  assert.strictEqual(mats[0].stockKg, 0.75);
  assert.strictEqual(mats[1].stockKg, 0); // non va sotto zero
  assert.strictEqual(mats[2].stockKg, null); // scorta non impostata: non si tocca
  assert.ok(stock.isLow(mats[1]) && !stock.isLow(mats[0]) && !stock.isLow(mats[2]));
  mats.reverse(); // l'elenco cambia ordine: la restituzione trova i materiali per chiave
  stock.restore(mats, used);
  assert.deepStrictEqual(mats.map((m) => m.stockKg), [null, 0.1, 1]);
});

const quote = require('../renderer/quote');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

check('preventivo: con 1 pezzo e i campi nuovi a zero è il conto di prima', () => {
  const r = quote.compute({ mode: 'pct', pct: 50 }, 10);
  assert.strictEqual(r.qty, 1);
  near(r.margin, 5); near(r.final, 15); near(r.perPiece, 15);
  near(quote.compute({ mode: 'flat', flat: 4 }, 10).final, 14);
});

check('preventivo: manodopera ed extra entrano nella base del margine', () => {
  const r = quote.compute({ mode: 'pct', pct: 10, laborH: 0.5, laborRate: 20, extraPiece: 2 }, 8);
  near(r.labor, 10); near(r.extra, 2); near(r.margin, 2); near(r.final, 22);
});

check('preventivo: sconto solo dalla soglia, spedizione una volta per ordine', () => {
  const q = { mode: 'pct', pct: 0, qty: 9, discountPct: 10, discountFrom: 10, shipping: 6 };
  near(quote.compute(q, 10).final, 96); // 9 × 10 + 6, sotto la soglia
  const r = quote.compute({ ...q, qty: 10 }, 10);
  assert.strictEqual(r.discountPct, 10);
  near(r.discount, 10); near(r.perPiece, 9); near(r.final, 96); // 10 × 9 + 6
});

check('preventivo: IVA sull\'imponibile, valori strani non rompono il conto', () => {
  const r = quote.compute({ mode: 'pct', pct: 0, shipping: 5, vat: true, vatPct: '22' }, 95);
  near(r.net, 100); near(r.vat, 22); near(r.final, 122);
  const z = quote.compute({ mode: 'pct', pct: 'abc', qty: -3, laborH: -1, vat: true, vatPct: '' }, 10);
  assert.strictEqual(z.qty, 1); near(z.final, 12.2); // IVA vuota → 22%
});

/* ---------- chiave di licenza Polar (server finto) ---------- */

const license = require('../lib/license');
const KEY = 'PRINTCOST-1C285B2D-6CE6-4BC7-B8BE-ADB6A7E304DA';
const ORG = '7a1f2c3d-0000-4000-8000-000000000001', BEN = '7a1f2c3d-0000-4000-8000-0000000000b1';
// risponde come l'API customer-portal: 404 per chiavi sconosciute, revocate o activation sbagliate
function fakePolar({ benefit = BEN, limit = false, down = false, revoked = false } = {}) {
  const calls = [];
  const fetchImpl = async (url, opt) => {
    const action = url.split('/').pop(), b = JSON.parse(opt.body);
    calls.push([action, b]);
    if (down) throw new Error('offline');
    const rep = (status, json) => ({ status, json: async () => json });
    const lk = { id: 'lk-1', key: KEY, status: 'granted', benefit_id: benefit, organization_id: ORG };
    if (b.organization_id !== ORG || b.key !== KEY || revoked) return rep(404, { error: 'ResourceNotFound', detail: 'License key not found' });
    if (action === 'validate') {
      if (b.activation_id && b.activation_id !== 'act-1') return rep(404, { error: 'ResourceNotFound', detail: 'Activation not found' });
      return rep(200, lk);
    }
    if (limit) return rep(403, { error: 'NotPermitted', detail: 'License key activation limit already reached' });
    return rep(200, { id: 'act-1', license_key_id: 'lk-1', label: b.label, license_key: lk });
  };
  return { fetchImpl, calls };
}

async function licenseChecks() {
  const name = 'chiave Polar: attiva, ricontrolla, rifiuta prodotti altrui e chiavi finte';
  const saved = { o: store.Author.polarOrgId, b: store.Author.polarBenefitId };
  try {
    store.Author.polarOrgId = '';
    assert.deepStrictEqual(await license.activate(KEY, 'x', fakePolar().fetchImpl), { ok: false, reason: 'off' });
    store.Author.polarOrgId = ORG; store.Author.polarBenefitId = BEN;
    const ok = fakePolar();
    const r = await license.activate(`  ${KEY.toLowerCase()}\n`, '3D Print Cost · Linux', ok.fetchImpl); // incollata in minuscolo
    assert.ok(r.ok && r.proKey.activation === 'act-1' && license.hasKey(r.proKey), JSON.stringify(r));
    assert.deepStrictEqual(ok.calls.map((c) => c[0]), ['validate', 'activate']);
    assert.strictEqual(ok.calls[1][1].label, '3D Print Cost · Linux');
    const pk = { key: KEY, activation: 'act-1' };
    assert.strictEqual(await license.check(pk, fakePolar().fetchImpl), true);
    assert.strictEqual(await license.check({ key: KEY, activation: 'altra' }, fakePolar().fetchImpl), false, 'activation tolta');
    assert.strictEqual(await license.check(pk, fakePolar({ revoked: true }).fetchImpl), false, 'rimborso');
    assert.strictEqual(await license.check(pk, fakePolar({ down: true }).fetchImpl), null, 'offline: resta');
    const other = fakePolar({ benefit: 'altro-benefit' });
    assert.deepStrictEqual(await license.activate(KEY, 'x', other.fetchImpl), { ok: false, reason: 'bad' });
    assert.strictEqual(other.calls.length, 1, 'chiave di un altro prodotto: nessuna attivazione consumata');
    const fake = 'PRINTCOST-00000000-0000-0000-0000-000000000000';
    assert.deepStrictEqual(await license.activate(fake, 'x', fakePolar().fetchImpl), { ok: false, reason: 'bad' });
    assert.deepStrictEqual(await license.activate(KEY, 'x', fakePolar({ limit: true }).fetchImpl), { ok: false, reason: 'limit' });
    assert.deepStrictEqual(await license.activate(KEY, 'x', fakePolar({ down: true }).fetchImpl), { ok: false, reason: 'net' });
    assert.deepStrictEqual(await license.activate('non-una-chiave', 'x', fakePolar().fetchImpl), { ok: false, reason: 'bad' });
    assert.ok(license.isKey('1C285B2D-6CE6-4BC7-B8BE-ADB6A7E304DA'), 'anche senza prefisso');
    assert.ok(!license.hasKey({ key: 'abc', activation: 'a' }) && !license.hasKey(null));
  } finally {
    store.Author.polarOrgId = saved.o; store.Author.polarBenefitId = saved.b;
  }
  passed++;
  console.log(`  ✓ ${name}`);
}

/* ---------- contributori: accesso con GitHub (server finto) ---------- */

const github = require('../lib/github');
const contributorsScript = require('../../scripts/contributors');

function fakeGitHub({ list = ['Anna-Dev'], polls = 1, deny = false, revoked = false, down = false } = {}) {
  let n = 0;
  const fetchImpl = async (url, opt) => {
    if (down) throw new Error('offline');
    const rep = (status, json) => ({ status, json: async () => json });
    if (url.startsWith('https://github.com/login/device/code')) {
      return rep(200, { device_code: 'dev-1', user_code: 'ABCD-1234', verification_uri: 'https://github.com/login/device', interval: 5, expires_in: 900 });
    }
    if (url.startsWith('https://github.com/login/oauth/access_token')) {
      if (deny) return rep(200, { error: 'access_denied' });
      return rep(200, n++ < polls ? { error: 'authorization_pending' } : { access_token: 'gho_tok' });
    }
    if (url.startsWith('https://api.github.com/user')) {
      const auth = opt.headers.Authorization;
      if (revoked || auth !== 'Bearer gho_tok') return rep(401, { message: 'Bad credentials' });
      return rep(200, { login: 'anna-dev' });
    }
    if (url.includes('/pro/contributors.json')) return rep(200, { contributors: list });
    return rep(404, {});
  };
  return fetchImpl;
}

async function githubChecks() {
  const name = 'contributori: accesso con GitHub, elenco dei contributori e revoca';
  const saved = store.Author.githubClientId;
  const nap = async () => {};
  try {
    store.Author.githubClientId = '';
    assert.deepStrictEqual(await github.start(fakeGitHub()), { error: 'off' });
    store.Author.githubClientId = 'Iv1.test';
    const f = fakeGitHub({ polls: 2 });
    const flow = await github.start(f);
    assert.strictEqual(flow.code, 'ABCD-1234');
    const w = await github.wait(flow, f, nap);
    assert.deepStrictEqual(w, { token: 'gho_tok' });
    const c = await github.claim(w.token, f);
    assert.ok(c.ok && c.proGitHub.login === 'anna-dev' && github.has(c.proGitHub), 'maiuscole nell elenco non contano');
    assert.strictEqual(await github.check(c.proGitHub, fakeGitHub()), true);
    assert.strictEqual(await github.check(c.proGitHub, fakeGitHub({ list: ['altro'] })), false, 'contributo tolto');
    assert.strictEqual(await github.check(c.proGitHub, fakeGitHub({ revoked: true })), false, 'accesso revocato');
    assert.strictEqual(await github.check(c.proGitHub, fakeGitHub({ down: true })), null, 'offline: resta');
    const no = await github.claim('gho_tok', fakeGitHub({ list: [] }));
    assert.deepStrictEqual(no, { ok: false, reason: 'notContributor', login: 'anna-dev' });
    assert.deepStrictEqual(await github.wait(await github.start(f), fakeGitHub({ deny: true }), nap), { error: 'denied' });
    assert.deepStrictEqual(await github.wait({ ...flow, expires: Date.now() - 1 }, f, nap), { error: 'expired' });
    assert.ok(!github.has({ token: '', login: 'x' }) && !github.has(null));
    // elenco generato dai crediti di data/
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-contrib-'));
    for (const sub of ['printers', 'filaments', 'i18n']) fs.mkdirSync(path.join(d, sub));
    fs.writeFileSync(path.join(d, 'printers', 'p.json'), JSON.stringify({ name: 'P', contributors: ['Zed', '@anna-dev', 'bad name!'] }));
    fs.writeFileSync(path.join(d, 'filaments', 'f.json'), JSON.stringify({ brand: 'F', contributors: ['ANNA-DEV'] }));
    fs.writeFileSync(path.join(d, 'i18n', 'de.json'), JSON.stringify({ _language: { contributors: ['bob'] } }));
    assert.deepStrictEqual(contributorsScript.collect(d), ['anna-dev', 'bob', 'Zed']);
    assert.deepStrictEqual(contributorsScript.withOwner(['anna', 'zed']), ['anna', 'emanueletech', 'zed']);
    assert.deepStrictEqual(contributorsScript.withOwner(['EmanueleTech']), ['EmanueleTech']);
    fs.rmSync(d, { recursive: true, force: true });
  } finally {
    store.Author.githubClientId = saved;
  }
  passed++;
  console.log(`  ✓ ${name}`);
}

async function sliceCancelChecks() {
  const name = 'slicing: «Annulla» ferma Bambu Studio e i tentativi che restano';
  if (process.platform === 'win32') return; // il finto Bambu Studio è uno script sh
  const fake = path.join(tmp, 'fake-bambu.sh');
  const calls = path.join(tmp, 'fake-calls.txt');
  fs.writeFileSync(fake, `#!/bin/sh\necho x >> "${calls}"\nsleep 30\n`, { mode: 0o755 });
  assert.strictEqual(slicer.cancel(), false, 'niente da annullare');
  const t0 = Date.now();
  const p = slicer.slice(sample, { profilesDir: tmp, bambuPath: fake });
  await new Promise((r) => setTimeout(r, 400));
  assert.strictEqual(slicer.cancel(), true);
  assert.deepStrictEqual(await p, { error: 'cancelled' });
  assert.ok(Date.now() - t0 < 5000, 'si ferma subito');
  assert.strictEqual(fs.readFileSync(calls, 'utf8').trim().split('\n').length, 1, 'nessun altro tentativo');
  assert.strictEqual(slicer.cancel(), false, 'finito');
  // oltre il limite: fermato con i figli, esito 'timeout'
  const t1 = Date.now();
  assert.strictEqual(await slicer.run(fake, [], 300), 'timeout');
  assert.ok(Date.now() - t1 < 5000, 'limite rispettato');
  assert.strictEqual(await slicer.run('/bin/sh', ['-c', 'exit 0']), 'ok');
  assert.strictEqual(await slicer.run('/bin/sh', ['-c', 'exit 3']), 'fail');
  assert.strictEqual(await slicer.run(path.join(tmp, 'manca'), []), 'fail');
  passed++;
  console.log(`  ✓ ${name}`);
}

licenseChecks().then(githubChecks).then(sliceCancelChecks).then(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${passed} test superati.`);
}).catch((e) => {
  console.error(e);
  process.exit(1);
});
