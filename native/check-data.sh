#!/bin/bash
# Verifica che l'app macOS ricavi da data/ le stesse cose dell'app Electron:
# stampanti predefinite, preset dei filamenti, materiali di partenza, nomi dei
# colori Bambu, lingue e testi. Compila Store.swift e Loc.swift con un piccolo
# main che stampa tutto in JSON e lo confronta con app/lib (Node).
# Richiede macOS (swiftc) e Node; gira in CI.
set -e
cd "$(dirname "$0")"
SDK="/Library/Developer/CommandLineTools/SDKs/MacOSX26.sdk"
[ -d "$SDK" ] || SDK="$(xcrun --sdk macosx --show-sdk-path)"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cp Sources/Store.swift Sources/Loc.swift "$WORK/"
cat > "$WORK/main.swift" <<'SWIFT'
import Foundation
struct Printer: Encodable { let name: String; let watts: Double; let wearPerHour: Double; let setupCost: Double; let slicing: SlicingSpec? }
struct Preset: Encodable { let brand: String; let type: String; let colorName: String; let hex: String; let costPerKg: Double; let density: Double }
struct Mat: Encodable { let name: String; let type: String; let colorHex: String; let costPerKg: Double; let densityGcm3: Double }
struct Language: Encodable { let id: String; let flag: String; let label: String; let currency: String; let locale: String }
struct Out: Encodable {
    let printers: [Printer]; let presets: [Preset]; let presetBrandOrder: [String]; let materials: [Mat]
    let filamentNames: [String: [String: String]]; let languages: [Language]; let loc: [String: [String: String]]
}
let out = Out(
    printers: Store.defaultPrinters().map { Printer(name: $0.name, watts: $0.watts, wearPerHour: $0.wearPerHour, setupCost: $0.setupCost, slicing: $0.slicing) },
    presets: Store.presets().map { Preset(brand: $0.brand, type: $0.type, colorName: $0.colorName, hex: $0.hex, costPerKg: $0.costPerKg, density: $0.density) },
    presetBrandOrder: Store.presetBrandOrder,
    materials: Store.defaultMaterials().map { Mat(name: $0.name, type: $0.type, colorHex: $0.colorHex, costPerKg: $0.costPerKg, densityGcm3: $0.densityGcm3) },
    filamentNames: ["PLA Basic": FilamentDB.basic, "PLA Matte": FilamentDB.matte],
    languages: Lang.allCases.map { Language(id: $0.rawValue, flag: $0.flag, label: $0.label, currency: $0.defaultCurrency.rawValue, locale: $0.locale) },
    loc: Loc.s)
FileHandle.standardOutput.write(try! JSONEncoder().encode(out))
SWIFT
swiftc -sdk "$SDK" -target arm64-apple-macos26.0 -o "$WORK/check" "$WORK/Store.swift" "$WORK/Loc.swift" "$WORK/main.swift"

# stessa disposizione del bundle: data/ accanto all'eseguibile, come in Contents/Resources
mkdir -p "$WORK/data"
cp ../data/*.json "$WORK/data/"
for d in printers filaments i18n; do mkdir -p "$WORK/data/$d"; cp ../data/$d/*.json "$WORK/data/$d/"; done
"$WORK/check" > "$WORK/swift.json"

node - "$WORK/swift.json" <<'JS'
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const swift = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const store = require(path.resolve('../app/lib/store.js'));
const i18n = require(path.resolve('../app/lib/i18n.js'));
const dataDir = path.resolve('../data');

// stampanti: slicing assente = null, code assente = nessuna chiave
const norm = (list) => list.map((p) => ({
  name: p.name, watts: p.watts, wearPerHour: p.wearPerHour, setupCost: p.setupCost,
  slicing: p.slicing ? { engine: p.slicing.engine, vendor: p.slicing.vendor, machine: p.slicing.machine, ...(p.slicing.code ? { code: p.slicing.code } : {}) } : null,
}));
assert.ok(swift.printers.length > 1, 'Swift non ha letto nessuna stampante da data/printers');
assert.deepStrictEqual(norm(swift.printers), norm(store.defaultPrinters()));
console.log(`✓ stampanti: ${swift.printers.length}`);

assert.deepStrictEqual(swift.presets, store.presets());
assert.deepStrictEqual(swift.presetBrandOrder, store.presetBrands());
console.log(`✓ preset filamenti: ${swift.presets.length} (${swift.presetBrandOrder.join(', ')})`);

assert.deepStrictEqual(swift.materials, store.defaultMaterials().map(({ name, type, colorHex, costPerKg, densityGcm3 }) => ({ name, type, colorHex, costPerKg, densityGcm3 })));
console.log(`✓ materiali di partenza: ${swift.materials.length}`);

for (const type of ['PLA Basic', 'PLA Matte']) {
  const expected = {};
  for (const p of store.presets()) if (p.brand === 'Bambu Lab' && p.type === type && !(p.hex in expected)) expected[p.hex] = p.colorName;
  assert.deepStrictEqual(swift.filamentNames[type], expected);
}
console.log('✓ nomi dei colori Bambu');

assert.deepStrictEqual(swift.languages, i18n.get().languages);
// testi come li vede il Mac: chiave normale, poi la variante ".mac" che vince;
// con segnaposto %@ un % da solo diventa %% (String(format:))
const loc = {};
for (const { id } of i18n.get().languages) {
  const d = JSON.parse(fs.readFileSync(path.join(dataDir, 'i18n', `${id}.json`), 'utf8'));
  const keys = Object.keys(d).filter((k) => k !== '_language');
  for (const k of keys.filter((k) => !k.endsWith('.mac'))) (loc[k] = loc[k] || {})[id] = d[k];
  for (const k of keys.filter((k) => k.endsWith('.mac'))) (loc[k.slice(0, -4)] = loc[k.slice(0, -4)] || {})[id] = d[k];
}
for (const k in loc) for (const l in loc[k]) if (loc[k][l].includes('%@')) loc[k][l] = loc[k][l].replace(/%(@|%)|%/g, (m, g) => (g ? m : '%%'));
assert.deepStrictEqual(swift.loc, loc);
console.log(`✓ lingue: ${swift.languages.map((l) => l.id).join(', ')} · testi: ${Object.keys(swift.loc).length}`);
console.log('✓ app macOS ed Electron leggono gli stessi dati');
JS
