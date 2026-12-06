import Foundation
import CryptoKit

// MARK: - Verifica del codice Pro (firma Ed25519 del bot)
// Il bot firma con la chiave PRIVATA, che vive solo sul suo server; l'app
// incorpora la sola chiave PUBBLICA: nel sorgente e nel binario non c'è
// alcun segreto, quindi il repository può essere pubblico.
enum Verify {
    /// Versione Pro (preventivi senza filigrana né marchio), pagamento unico: non scade.
    /// messaggio firmato = "printcost:pro:<id>"   (id: lettere, cifre, _ e -, max 40)
    /// codice = "PRO-<id>.<firma Ed25519 in hex>"   — come app/lib/pro.js
    static func validPro(_ input: String) -> Bool {
        let code = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard code.hasPrefix("PRO-"), let dot = code.lastIndex(of: ".") else { return false }
        let id = String(code[code.index(code.startIndex, offsetBy: 4)..<dot])
        let allowed = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")
        guard (1...40).contains(id.count), id.unicodeScalars.allSatisfy(allowed.contains),
              let sig = Data(hexString: String(code[code.index(after: dot)...])), sig.count == 64,
              let raw = Data(hexString: Author.botPublicKey),
              let key = try? Curve25519.Signing.PublicKey(rawRepresentation: raw)
        else { return false }
        return key.isValidSignature(sig, for: Data("printcost:pro:\(id)".utf8))
    }
}

// MARK: - Chiave di licenza Lemon Squeezy (Pro con carta o PayPal, senza Telegram)
// Come app/lib/lemon.js: API pubblica delle licenze, nessuna chiave API nell'app.
// validate controlla negozio e prodotto dell'autore, activate lega la chiave a questo
// Mac; all'avvio la si ricontrolla e la Pro si toglie solo se Lemon dice che non vale.
enum Lemon {
    struct Saved: Codable, Equatable { var key: String; var instance: String }
    enum Outcome: Equatable { case ok(Saved), bad, limit, net, off }

    static func isKey(_ s: String) -> Bool {
        let k = s.trimmingCharacters(in: .whitespacesAndNewlines)
        return k.range(of: "^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$",
                       options: .regularExpression) != nil
    }
    static var configured: Bool { !Author.lemonStoreId.isEmpty && !Author.lemonProductId.isEmpty }

    private struct NetError: Error {}
    /// risposta JSON; NetError se non arriva una risposta definitiva (rete, 5xx, 429)
    private static func call(_ action: String, _ fields: [String: String]) async throws -> [String: Any] {
        guard let url = URL(string: "https://api.lemonsqueezy.com/v1/licenses/\(action)") else { throw NetError() }
        var req = URLRequest(url: url, timeoutInterval: 15)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        var c = URLComponents(); c.queryItems = fields.map { URLQueryItem(name: $0.key, value: $0.value) }
        req.httpBody = (c.percentEncodedQuery ?? "").replacingOccurrences(of: "+", with: "%2B").data(using: .utf8)
        guard let (data, resp) = try? await URLSession.shared.data(for: req),
              let code = (resp as? HTTPURLResponse)?.statusCode, code < 500, code != 429,
              let j = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
        else { throw NetError() }
        return j
    }
    private static func ours(_ j: [String: Any]) -> Bool {
        guard let m = j["meta"] as? [String: Any] else { return false }
        func str(_ v: Any?) -> String { v.map { "\($0)" } ?? "" }
        return str(m["store_id"]) == Author.lemonStoreId && str(m["product_id"]) == Author.lemonProductId
    }

    static func activate(_ input: String, name: String) async -> Outcome {
        let key = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard isKey(key) else { return .bad }
        guard configured else { return .off }
        do {
            let v = try await call("validate", ["license_key": key])
            let status = (v["license_key"] as? [String: Any])?["status"] as? String
            guard ours(v), let st = status, st != "disabled", st != "expired" else { return .bad }
            let a = try await call("activate", ["license_key": key, "instance_name": name])
            guard a["activated"] as? Bool == true, ours(a),
                  let inst = (a["instance"] as? [String: Any])?["id"].map({ "\($0)" }), !inst.isEmpty
            else { return "\(a["error"] ?? "")".lowercased().contains("limit") ? .limit : .bad }
            return .ok(Saved(key: key, instance: inst))
        } catch { return .net }
    }

    /// true = vale, false = Lemon dice che non vale più, nil = non si sa (rete)
    static func check(_ s: Saved) async -> Bool? {
        guard isKey(s.key), !s.instance.isEmpty else { return false }
        guard configured else { return nil }
        guard let j = try? await call("validate", ["license_key": s.key, "instance_id": s.instance]) else { return nil }
        return j["valid"] as? Bool == true && ours(j)
    }
}

extension Data {
    /// da stringa esadecimale (lunghezza pari); nil se non valida
    init?(hexString: String) {
        let s = hexString.lowercased()
        guard s.count % 2 == 0 else { return nil }
        var out = Data(capacity: s.count / 2)
        var idx = s.startIndex
        while idx < s.endIndex {
            let next = s.index(idx, offsetBy: 2)
            guard let b = UInt8(s[idx..<next], radix: 16) else { return nil }
            out.append(b)
            idx = next
        }
        self = out
    }
}

// MARK: - Valuta (i prezzi interni sono sempre in EUR; qui la conversione per la vista)

enum Currency: String, CaseIterable, Codable, Identifiable {
    case eur, gbp, usd, chf
    var id: String { rawValue }
    var code: String { rawValue.uppercased() }
    var symbol: String { ["eur":"€","gbp":"£","usd":"$","chf":"CHF"][rawValue]! }
    var localeId: String { ["eur":"it_IT","gbp":"en_GB","usd":"en_US","chf":"de_CH"][rawValue]! }
    /// tasso EUR→valuta (aggiornabile dall'utente); default reali al 23/07/2026
    var defaultRate: Double { ["eur":1.0,"gbp":0.8532,"usd":1.1392,"chf":0.9295][rawValue]! }
}

// MARK: - Autore & social (crediti in-app)
enum Author {
    static let name = "Emanuele"
    static let instagram = "https://www.instagram.com/emanuele_tech"
    static let telegram = "https://t.me/emanueletech"
    static let makerworld = "https://makerworld.com/en/@Emanuele_tech"
    static let youtube = "https://youtube.com/@emanuele_tech"
    static let tiktok = "https://www.tiktok.com/@emanuele_tech"
    static let linktree = "https://linktr.ee/emanuele_tech"
    /// bot della versione Pro: vende in Telegram Stars, riscatta le chiavi di carta/PayPal e manda il codice
    static let telegramProBot = "https://t.me/emanueletech_bot?start=pro"
    /// pagina del sito che rimanda al checkout con carta o PayPal (Lemon Squeezy): il link vero
    /// sta in pro/index.html, così si cambia senza una nuova versione dell'app
    static let proCardPage = "https://emanueletech.github.io/3d-print-cost/pro/"
    /// negozio e prodotto Lemon Squeezy della Pro: si accettano solo chiavi di licenza di
    /// questi (come app/lib/store.js). Vuoti = carta e PayPal non ancora attivi.
    static let lemonStoreId = ""
    static let lemonProductId = ""
    /// chiave PUBBLICA Ed25519 (hex) che verifica i codici Pro firmati dal bot.
    /// La chiave privata sta solo sul server del bot: vedi BOT.md.
    static let botPublicKey = "a40ab23d9a295c5809dc7cfd926dce85abeee3aa435cec04bd75871769abcaff"
    static let urlScheme = "printcost"

    /// Converte un link `https://t.me/<nome>[?start=x]` nel deep-link nativo `tg://resolve?...`.
    /// Serve a NON lasciare una scheda t.me aperta nel browser: quella pagina rilancia Telegram
    /// da sola a ogni ricarica/ripristino sessione (Chrome ricorda il permesso per lo schema tg:),
    /// per cui aprendo un qualsiasi altro link — es. le offerte Amazon — Telegram tornava in primo piano.
    static func telegramDeepLink(_ https: String) -> String? {
        guard let c = URLComponents(string: https), let host = c.host,
              host == "t.me" || host == "telegram.me" else { return nil }
        let name = c.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard !name.isEmpty, !name.contains("/") else { return nil }   // solo @username / bot
        var out = URLComponents(string: "tg://resolve")!
        var q = [URLQueryItem(name: "domain", value: name)]
        if let start = c.queryItems?.first(where: { $0.name == "start" })?.value {
            q.append(URLQueryItem(name: "start", value: start))
        }
        out.queryItems = q
        return out.url?.absoluteString
    }
}

/// stato di formattazione valuta corrente (aggiornato dal modello, letto da eur())
enum Money {
    static var currency: Currency = .eur
    static var rate: Double = 1.0
    static func fmt(_ eurValue: Double) -> String {
        let f = NumberFormatter(); f.numberStyle = .currency
        f.currencyCode = currency.code; f.locale = Locale(identifier: currency.localeId)
        return f.string(from: NSNumber(value: eurValue * rate)) ?? "\(currency.symbol)\(eurValue * rate)"
    }
}

// MARK: - Modelli persistenti (materiali & stampanti) + parametri costo

struct Material: Identifiable, Codable, Hashable {
    var id = UUID()
    var name: String
    var type: String        // "PLA Basic", "PLA Matte", "PETG", ...
    var colorHex: String    // "#RRGGBB"
    var costPerKg: Double    // € per kg — prezzo di listino
    var densityGcm3: Double  // densità (per volume→peso e viceversa)
    var stockKg: Double?     // scorta disponibile (opzionale)
    var salePrice: Double?   // € per kg in offerta (se presente, usato al posto del listino)
    var brand: String? = nil // marca; nil = salvato prima della 1.4.3 (la si ricava dai preset al caricamento)
    /// prezzo effettivo: l'offerta se c'è ed è più bassa, altrimenti il listino
    var effectiveCostPerKg: Double {
        if let s = salePrice, s > 0, s < costPerKg { return s }
        return costPerKg
    }
    var onSale: Bool { if let s = salePrice, s > 0, s < costPerKg { return true }; return false }
    /// bobina quasi finita (sotto 250 g)
    var lowStock: Bool { if let s = stockKg { return s < 0.25 }; return false }
}

/// Come si slica per una stampante: quale motore della famiglia Orca e quale profilo macchina.
struct SlicingSpec: Codable, Hashable {
    var engine: String    // "bambu" | "elegoo" | "snapmaker" | "orca"
    var vendor: String    // cartella vendor nell'albero profili dello slicer (BBL, Elegoo, Snapmaker…)
    var machine: String   // nome base del profilo macchina, senza suffisso ugello
    var code: String? = nil   // codice corto usato da processi/filamenti ("@BBL X1C")
}

struct PrinterProfile: Identifiable, Codable, Hashable {
    var id = UUID()
    var name: String
    var watts: Double            // potenza media in stampa
    var wearPerHour: Double      // ammortamento/usura € per ora di stampa
    var setupCost: Double        // costo fisso per avvio stampa (preparazione)
    var slicing: SlicingSpec? = nil   // nil = nessuno slicing dedicato (voce generica)
}

/// Impostazioni del preventivo per clienti (v1.3): intestazione e margine
/// ricordati tra sessioni. Il nome del cliente invece è per-preventivo.
struct QuoteSettings: Codable, Hashable {
    var biz = ""
    var contact = ""
    var logo: String? = nil // data URL (base64) del logo caricato — opzionale per i vecchi store
    var mode = "pct"        // "pct" | "flat"
    var pct: Double = 30
    var flat: Double = 10
    var notes = ""
    var validity: Int = 30  // giorni
    var detail = true       // mostra costo di produzione e margine
    // v1.4.5: il progetto caricato è UN pezzo; il conto completo è in AppModel.quoteNumbers
    var qty: Int = 1               // pezzi
    var laborH: Double = 0         // ore di manodopera per pezzo (rifinitura, montaggio)
    var laborRate: Double = 20     // tariffa oraria
    var extraPiece: Double = 0     // viti, inserti… per pezzo
    var shipping: Double = 0       // imballaggio e spedizione, una volta per ordine
    var discountPct: Double = 0    // sconto quantità…
    var discountFrom: Int = 10     // …da questo numero di pezzi
    var vat = false
    var vatPct: Double = 22
    // v1.4.7: aspetto del documento
    var logoSize: Double = 52      // altezza del logo in punti
    var logoPos = "left"           // "left" | "top" | "right"
    var accent = "#22242b"         // colore di nome, righe e totale
    static let defaultAccent = "#22242b"
}

// Decodifica tollerante: gli store salvati prima della v1.4.5 non hanno i campi
// nuovi, e il Codable sintetizzato fallirebbe (perdendo tutto il preventivo).
// Nell'estensione, così resta anche l'init a membri con i valori predefiniti.
extension QuoteSettings {
    init(from decoder: Decoder) throws {
        self.init()
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func get<T: Decodable>(_ k: CodingKeys, _ d: T) -> T { (try? c.decodeIfPresent(T.self, forKey: k)) ?? d }
        biz = get(.biz, biz); contact = get(.contact, contact)
        if let v = try? c.decodeIfPresent(String.self, forKey: .logo) { logo = v }
        mode = get(.mode, mode); pct = get(.pct, pct); flat = get(.flat, flat)
        notes = get(.notes, notes); validity = get(.validity, validity); detail = get(.detail, detail)
        qty = get(.qty, qty); laborH = get(.laborH, laborH); laborRate = get(.laborRate, laborRate)
        extraPiece = get(.extraPiece, extraPiece); shipping = get(.shipping, shipping)
        discountPct = get(.discountPct, discountPct); discountFrom = get(.discountFrom, discountFrom)
        vat = get(.vat, vat); vatPct = get(.vatPct, vatPct)
        logoSize = get(.logoSize, logoSize); logoPos = get(.logoPos, logoPos); accent = get(.accent, accent)
    }
}

/// Una stampa salvata nel registro costi (v1.3). Vive solo nello store locale.
struct HistoryEntry: Identifiable, Codable, Hashable {
    var id = UUID()
    var date: Date
    var name: String        // file o progetto
    var printer: String
    var plates: Int
    var grams: Double
    var seconds: Double
    var material: Double    // voci di costo già calcolate al salvataggio:
    var energy: Double      // il registro fotografa la stampa, non la ricalcola
    var wear: Double
    var setup: Double
    var failure: Double
    var total: Double
    var stock: [StockUse]? = nil   // magazzino (v1.4.4): quanto è uscito dalla scorta, per restituirlo
}

/// grammi tolti dalla scorta di un materiale salvando una stampa nel registro
struct StockUse: Codable, Hashable {
    var material: UUID
    var kg: Double
}

// Costo di stampa scomposto (vista "maker")
struct CostBreakdown {
    var material: Double = 0     // materiale consumato (g × €/kg)
    var energy: Double = 0       // kWh × €/kWh
    var wear: Double = 0         // ore × €/ora
    var setup: Double = 0        // avvii × costo setup
    var failure: Double = 0      // quota fallimenti
    var spools: Double = 0       // bobine da comprare (spesa upfront)
    var base: Double { material + energy + wear + setup }
    var total: Double { base + failure }   // costo reale della stampa
}

// MARK: - Persistenza

struct StoreData: Codable {
    var materials: [Material]
    var printers: [PrinterProfile]
    var failurePct: Double
    var kwh: Double
    var currency: String?     // opzionali per retrocompatibilità con vecchi store.json
    var eurRate: Double?
    var amazonTag: String?    // tag affiliato Amazon.it dell'utente
    var nozzle: Double?       // ugello scelto per lo slicing integrato (default 0.4)
    var layerHeight: Double?  // altezza layer scelta (default 0.20)
    var history: [HistoryEntry]? = nil  // registro costi (v1.3)
    var quote: QuoteSettings? = nil     // preventivo per clienti (v1.3)
}

enum Store {
    static var url: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
            .appendingPathComponent("3D Print Cost", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base.appendingPathComponent("store.json")
    }

    static func load() -> StoreData {
        if let d = try? Data(contentsOf: url), var s = try? JSONDecoder().decode(StoreData.self, from: d) {
            // migrazione non distruttiva: aggiunge stampanti predefinite nuove mancanti (per nome)
            let have = Set(s.printers.map { $0.name })
            for p in defaultPrinters() where !have.contains(p.name) { s.printers.append(p) }
            // migrazione v1.2: completa il blocco slicing sulle stampanti esistenti (per nome),
            // anche quando manca solo il codice corto aggiunto dopo
            let specs = Dictionary(uniqueKeysWithValues: defaultPrinters().compactMap { p in p.slicing.map { (p.name, $0) } })
            for i in s.printers.indices where s.printers[i].slicing == nil || s.printers[i].slicing?.code == nil {
                if let spec = specs[s.printers[i].name] { s.printers[i].slicing = spec }
            }
            // migrazione v1.4.3: i materiali salvati prima non sapevano la marca; la si ricava dai preset
            for i in s.materials.indices where s.materials[i].brand == nil { s.materials[i].brand = guessBrand(s.materials[i]) }
            // tiene la voce generica ("Altra") sempre in fondo
            let generic: Set<String> = ["Altra", "Other", "Otra", "Autre", "—"]
            s.printers = s.printers.filter { !generic.contains($0.name) } + s.printers.filter { generic.contains($0.name) }
            return s
        }
        return StoreData(materials: defaultMaterials(), printers: defaultPrinters(), failurePct: 7, kwh: 0.209, currency: "eur", eurRate: 1.0, amazonTag: defaultAmazonTag, nozzle: 0.4, layerHeight: 0.20)
    }

    /// La marca di un materiale salvato senza marca: il preset con stesso tipo, nome e colore,
    /// poi stesso tipo e nome, poi il tipo se lo vende una marca sola ("PLA Basic" → Bambu Lab).
    /// Se resta ambigua, stringa vuota: l'utente la scrive nella tabella. Come guessBrand in app/lib/store.js.
    static func guessBrand(_ m: Material) -> String {
        let low = { (s: String) in s.trimmingCharacters(in: .whitespaces).lowercased() }
        let sameType = presets().filter { low($0.type) == low(m.type) }
        let byName = sameType.filter { low($0.colorName) == low(m.name) }
        if let exact = byName.first(where: { low($0.hex) == low(m.colorHex) }) { return exact.brand }
        if Set(byName.map(\.brand)).count == 1, let b = byName.first?.brand { return b }
        let typeBrands = Set(sameType.map(\.brand))
        return typeBrands.count == 1 ? typeBrands.first! : ""
    }

    /// tag affiliato incorporato e bloccato (app dell'autore)
    static let defaultAmazonTag = "emanueleesp-21"

    /// costruisce un link di ricerca affiliato su amazon.it (tag opzionale)
    static func amazonSearch(_ query: String, tag: String) -> String {
        var c = URLComponents(string: "https://www.amazon.it/s")!
        c.queryItems = [URLQueryItem(name: "k", value: query)]
        if !tag.trimmingCharacters(in: .whitespaces).isEmpty {
            c.queryItems!.append(URLQueryItem(name: "tag", value: tag.trimmingCharacters(in: .whitespaces)))
        }
        return c.url?.absoluteString ?? "https://www.amazon.it"
    }

    static func save(_ s: StoreData) {
        if let d = try? JSONEncoder().encode(s) { try? d.write(to: url) }
    }

    // MARK: Dati in data/ (vedi CONTRIBUTING.md)
    // Stampanti, marche di filamento e materiali di partenza vivono in file JSON, gli
    // stessi letti dall'app Electron; build.sh li copia in Contents/Resources/data/.
    // Ordine dei file in una cartella: prima quelli elencati nel suo file d'ordine,
    // poi gli altri per nome di file. Un file malformato viene saltato (lo segnala
    // scripts/validate-data.js).

    /// cartella data/: nelle risorse del bundle, oppure accanto all'eseguibile lanciato da native/
    static var dataDir: URL? {
        guard let res = Bundle.main.resourceURL else { return nil }
        let fm = FileManager.default
        return [res.appendingPathComponent("data"), res.appendingPathComponent("../data").standardizedFileURL]
            .first { fm.fileExists(atPath: $0.appendingPathComponent("printers").path) }
    }

    /// i file .json di una sottocartella di data/, ordinati: (nome senza .json, url)
    static func orderedFiles(_ dir: URL, _ sub: String, order orderFile: String) -> [(id: String, url: URL)] {
        let order = (try? JSONDecoder().decode([String].self,
                        from: Data(contentsOf: dir.appendingPathComponent(orderFile)))) ?? []
        func rank(_ id: String) -> Int { order.firstIndex(of: id) ?? order.count }
        let folder = dir.appendingPathComponent(sub)
        let files = (try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []
        return files.filter { $0.hasSuffix(".json") }
            .map { String($0.dropLast(".json".count)) }
            .sorted { rank($0) != rank($1) ? rank($0) < rank($1) : $0 < $1 }
            .map { ($0, folder.appendingPathComponent("\($0).json")) }
    }

    private static func decodeFiles<T: Decodable>(_ type: T.Type, _ sub: String, order: String) -> [T] {
        guard let dir = dataDir else { return [] }
        return orderedFiles(dir, sub, order: order).compactMap { f in
            (try? Data(contentsOf: f.url)).flatMap { try? JSONDecoder().decode(T.self, from: $0) }
        }
    }

    // Preset materiali per marca (data/filaments/, un file per marca): aggiungendo un
    // materiale si sceglie da qui, con i dati già compilati. La marca "Generico" resta in fondo.
    struct MaterialPreset: Identifiable {
        let id = UUID()
        let brand: String; let type: String; let colorName: String
        let hex: String; let costPerKg: Double; let density: Double
        func make() -> Material { Material(name: colorName, type: type, colorHex: hex, costPerKg: costPerKg, densityGcm3: density, brand: brand) }
    }
    private struct FilamentFile: Decodable {
        struct Item: Decodable { var type: String; var colorName: String; var hex: String; var costPerKg: Double; var density: Double }
        var brand: String
        var materials: [Item]
    }
    private static let genericBrands: Set<String> = ["Generico", "Generic"]

    private static let presetList: [MaterialPreset] = {
        let brands = decodeFiles(FilamentFile.self, "filaments", order: "filament-order.json")
        let sorted = brands.filter { !genericBrands.contains($0.brand) } + brands.filter { genericBrands.contains($0.brand) }
        return sorted.flatMap { b in
            b.materials.map { MaterialPreset(brand: b.brand, type: $0.type, colorName: $0.colorName,
                                             hex: $0.hex.uppercased(), costPerKg: $0.costPerKg, density: $0.density) }
        }
    }()

    static func presets() -> [MaterialPreset] { presetList }
    /// marche nell'ordine dei preset
    static var presetBrandOrder: [String] {
        var seen = Set<String>(); var order: [String] = []
        for p in presetList where !seen.contains(p.brand) { seen.insert(p.brand); order.append(p.brand) }
        return order
    }
    static func presetTypes(_ brand: String) -> [String] {
        var seen = Set<String>(); var order: [String] = []
        for p in presets() where p.brand == brand && !seen.contains(p.type) { seen.insert(p.type); order.append(p.type) }
        return order
    }
    static func presetItems(_ brand: String, _ type: String) -> [MaterialPreset] {
        presets().filter { $0.brand == brand && $0.type == type }
    }

    // Materiali di partenza: data/default-materials.json rimanda ai preset per marca, tipo e colore.
    private struct MaterialRef: Decodable { var brand: String; var type: String; var colorName: String }
    static func defaultMaterials() -> [Material] {
        guard let dir = dataDir,
              let d = try? Data(contentsOf: dir.appendingPathComponent("default-materials.json")),
              let refs = try? JSONDecoder().decode([MaterialRef].self, from: d) else { return [] }
        // materiali nuovi (id nuovi) a ogni chiamata, come prima
        return refs.compactMap { r in
            presetList.first { $0.brand == r.brand && $0.type == r.type && $0.colorName == r.colorName }?.make()
        }
    }

    // Stampanti di default: un file JSON per stampante in data/printers/. Usura oraria
    // stimata = prezzo macchina / vita utile in ore; "source" dice da dove vengono i watt
    // e resta nei dati, non entra nello store. In fondo la voce generica "Altra",
    // che non è una stampante vera e resta nel codice.
    private struct PrinterFile: Decodable {
        var name: String
        var watts: Double
        var wearPerHour: Double
        var setupCost: Double
        var slicing: SlicingSpec?
    }
    private static let printerFiles = decodeFiles(PrinterFile.self, "printers", order: "printer-order.json")

    static func defaultPrinters() -> [PrinterProfile] {
        // profili nuovi (id nuovi) a ogni chiamata, come prima
        printerFiles.map {
            PrinterProfile(name: $0.name, watts: $0.watts, wearPerHour: $0.wearPerHour, setupCost: $0.setupCost, slicing: $0.slicing)
        } + [PrinterProfile(name: "Altra", watts: 120, wearPerHour: 0.08, setupCost: 0.15)]
    }
}

// MARK: - Nomi bobine Bambu (palette ufficiale)

enum FilamentDB {
    // nomi commerciali per esadecimale, dai preset Bambu Lab (data/filaments/bambu-lab.json)
    static let basic = table("PLA Basic")
    static let matte = table("PLA Matte")
    private static func table(_ type: String) -> [String: String] {
        var out: [String: String] = [:]
        for p in Store.presets() where p.brand == "Bambu Lab" && p.type == type && out[p.hex] == nil { out[p.hex] = p.colorName }
        return out
    }
    static func name(hex: String, type: String) -> String {
        let m = type.contains("Matte") ? matte : basic
        return m[hex.uppercased()] ?? hex
    }
}
