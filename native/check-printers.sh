#!/bin/bash
# Verifica che l'app macOS ricavi da data/printers le stesse stampanti predefinite
# dell'app Electron: stessi nomi, stesso ordine, stessi valori, "Altra" in fondo.
# Compila Store.swift con un piccolo main che stampa Store.defaultPrinters() in JSON
# e lo confronta con app/lib/store.js. Richiede macOS (swiftc) e Node; gira in CI.
set -e
cd "$(dirname "$0")"
SDK="/Library/Developer/CommandLineTools/SDKs/MacOSX26.sdk"
[ -d "$SDK" ] || SDK="$(xcrun --sdk macosx --show-sdk-path)"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cp Sources/Store.swift "$WORK/"
cat > "$WORK/main.swift" <<'SWIFT'
import Foundation
struct Out: Encodable {
    let name: String; let watts: Double; let wearPerHour: Double; let setupCost: Double; let slicing: SlicingSpec?
}
let list = Store.defaultPrinters().map {
    Out(name: $0.name, watts: $0.watts, wearPerHour: $0.wearPerHour, setupCost: $0.setupCost, slicing: $0.slicing)
}
FileHandle.standardOutput.write(try! JSONEncoder().encode(list))
SWIFT
swiftc -sdk "$SDK" -target arm64-apple-macos26.0 -o "$WORK/check" "$WORK/Store.swift" "$WORK/main.swift"

# stessa disposizione del bundle: data/ accanto all'eseguibile, come in Contents/Resources
mkdir -p "$WORK/data/printers"
cp ../data/printers/*.json "$WORK/data/printers/"
cp ../data/printer-order.json "$WORK/data/"
"$WORK/check" > "$WORK/swift.json"

node - "$WORK/swift.json" <<'JS'
const assert = require('assert');
const fs = require('fs');
const path = require('path');
// stessa forma per i due lati: slicing assente = null, code assente = nessuna chiave
const norm = (list) => list.map((p) => ({
  name: p.name, watts: p.watts, wearPerHour: p.wearPerHour, setupCost: p.setupCost,
  slicing: p.slicing ? { engine: p.slicing.engine, vendor: p.slicing.vendor, machine: p.slicing.machine, ...(p.slicing.code ? { code: p.slicing.code } : {}) } : null,
}));
const swift = norm(JSON.parse(fs.readFileSync(process.argv[2], 'utf8')));
const electron = norm(require(path.resolve('../app/lib/store.js')).defaultPrinters());
assert.ok(swift.length > 1, 'Swift non ha letto nessuna stampante da data/printers');
assert.deepStrictEqual(swift, electron);
console.log(`✓ app macOS ed Electron: stesse ${swift.length} stampanti predefinite`);
for (const p of swift) console.log(`  ${p.name} — ${p.watts} W`);
JS
