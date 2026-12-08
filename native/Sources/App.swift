import SwiftUI
import UniformTypeIdentifiers
import AppKit
import simd

// MARK: - Stato applicazione

@MainActor
final class AppModel: ObservableObject {
    @Published var files: [LoadedFile] = []
    @Published var watts: Double = 180
    @Published var kwh: Double = 0.209 { didSet { persist() } }
    @Published var section: Section = .overview
    @Published var busy: String? = nil
    /// slicing in corso: inizio (tempo trascorso), piatti e «Annulla» sulla schermata di Nozzy
    struct SliceRun { let start = Date(); var plates: Int; let job = SliceJob(); var cancelling = false }
    @Published var slicing: SliceRun? = nil
    func cancelSlice() {
        guard var s = slicing, !s.cancelling else { return }
        s.cancelling = true
        slicing = s
        s.job.cancel()
    }
    /// esiti dello slicing che non sono un errore del file: true se già gestiti
    func sliceStopped(_ st: LoadState, _ name: String) -> Bool {
        if case .error("cancelled") = st { flash("sliceCancelled"); return true }
        if case .error("sliceTimeout") = st { flashText(String(format: t("errSliceTimeout"), name), mood: .sad); return true }
        return false
    }

    @Published var lang: Lang = {
        if let s = UserDefaults.standard.string(forKey: "lang"), let l = Lang(rawValue: s) { return l }
        let sys = Locale.current.language.languageCode?.identifier ?? "en"
        return Lang(rawValue: sys) ?? .en   // ripiego inglese per le lingue non tradotte
    }() { didSet {
        UserDefaults.standard.set(lang.rawValue, forKey: "lang")
        // cambiando lingua, allinea la valuta (e il tasso di default)
        currency = lang.defaultCurrency; eurRate = currency.defaultRate
    } }

    @Published var currency: Currency = .eur { didSet { Money.currency = currency; persist() } }
    @Published var eurRate: Double = 1.0 { didSet { Money.rate = eurRate; persist() } }
    // tag affiliato BLOCCATO al valore incorporato: non modificabile dall'utente (app dell'autore)
    func amazonURL(_ query: String) -> String { Store.amazonSearch(query, tag: Store.defaultAmazonTag) }

    /// versione Pro (preventivi senza filigrana né marchio). Due strade:
    /// - codice firmato dal bot Telegram (Stars): riverificato offline a ogni avvio, scrivere
    ///   a mano un valore nelle preferenze non basta;
    /// - chiave di licenza Polar (carta): attivata online, ricontrollata
    ///   all'avvio (recheckProKey), tolta solo se Polar dice che non vale più.
    @Published var pro: Bool = AppModel.hasPro()
    private static func savedKey() -> License.Saved? {
        UserDefaults.standard.data(forKey: "pro_license").flatMap { try? JSONDecoder().decode(License.Saved.self, from: $0) }
    }
    private static func savedGitHub() -> GitHubPro.Saved? {
        UserDefaults.standard.data(forKey: "pro_github").flatMap { try? JSONDecoder().decode(GitHubPro.Saved.self, from: $0) }
    }
    private static func hasPro() -> Bool {
        Verify.validPro(UserDefaults.standard.string(forKey: "pro_code") ?? "")
            || savedKey().map { License.isKey($0.key) && !$0.activation.isEmpty } == true
            || savedGitHub().map { !$0.token.isEmpty } == true
    }
    private func proActivated() {
        pro = true
        showStage(NozzyStage(mood: .happy, title: t("qProThanks")), for: 2.6)
    }
    /// codice Pro del bot (offline, subito) o chiave di licenza (online): nil = attivata,
    /// altrimenti la chiave di traduzione dell'errore da mostrare
    func tryPro(_ code: String) async -> String? {
        let c = code.trimmingCharacters(in: .whitespacesAndNewlines)
        if Verify.validPro(c) {
            UserDefaults.standard.set(c, forKey: "pro_code")
            proActivated(); return nil
        }
        guard License.isKey(c) else { return "qProBad" }
        switch await License.activate(c, label: "3D Print Cost · macOS") {
        case .ok(let saved):
            UserDefaults.standard.set(try? JSONEncoder().encode(saved), forKey: "pro_license")
            proActivated(); return nil
        case .limit: return "qProLimit"
        case .net: return "qProNet"
        case .off: return "qProOff"
        case .bad: return "qProBad"
        }
    }
    func recheckProKey() async {
        if let s = AppModel.savedKey(), await License.check(s) == false {
            UserDefaults.standard.removeObject(forKey: "pro_license")
        }
        if let g = AppModel.savedGitHub(), await GitHubPro.check(g) == false {
            UserDefaults.standard.removeObject(forKey: "pro_github")
        }
        pro = AppModel.hasPro()
    }

    // MARK: contributori: finestra «Accedi con GitHub»
    // In primo piano con l'app sfocata dietro (GitHubSheetView): copia il codice, apri GitHub,
    // autorizza; Nozzy cambia faccia a ogni passo. Come renderGh() in app/renderer/app.js.
    struct GhSheet: Equatable {
        enum Step { case start, code, ok, not, fail }
        var step: Step
        var code = "", url = "", login = "", err = ""
        var copied = false, opened = false
    }
    @Published var gh: GhSheet? = nil
    private var ghRun = 0                     // un nuovo accesso rende vecchio quello in corso
    private var ghTask: Task<Void, Never>? = nil
    func githubPro() {
        ghTask?.cancel()
        ghRun += 1
        let run = ghRun
        gh = GhSheet(step: .start)
        ghTask = Task { [weak self] in
            guard let flow = await GitHubPro.start() else {
                guard let self, run == self.ghRun else { return }
                self.gh = GhSheet(step: .fail, err: self.t(GitHubPro.configured ? "ghNet" : "qProGhFail"))
                return
            }
            guard let self, run == self.ghRun else { return }
            self.gh = GhSheet(step: .code, code: flow.code, url: flow.url)
            let w = await GitHubPro.wait(flow)
            guard run == self.ghRun else { return }
            switch w {
            case .denied, .expired: self.gh = GhSheet(step: .fail, err: self.t("qProGhFail"))
            case .net: self.gh = GhSheet(step: .fail, err: self.t("ghNet"))
            case .token(let tok):
                let c = await GitHubPro.claim(tok)
                guard run == self.ghRun else { return }
                switch c {
                case .ok(let saved):
                    UserDefaults.standard.set(try? JSONEncoder().encode(saved), forKey: "pro_github")
                    self.pro = true
                    self.gh = GhSheet(step: .ok, login: saved.login)
                case .notContributor(let login): self.gh = GhSheet(step: .not, login: login)
                case .net: self.gh = GhSheet(step: .fail, err: self.t("ghNet"))
                }
            }
        }
    }
    func ghCopy() {
        guard let g = gh, !g.code.isEmpty else { return }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(g.code, forType: .string)
        gh?.copied = true
    }
    func ghOpen() {
        guard let g = gh, let u = URL(string: g.url) else { return }
        NSWorkspace.shared.open(u)
        gh?.opened = true
    }
    func ghClose() {
        ghRun += 1
        ghTask?.cancel()
        ghTask = nil
        gh = nil
    }
    /// Apre un link social. Per i link Telegram usa l'app nativa (tg://) quando è installata:
    /// evita la scheda t.me nel browser che poi rilancia Telegram a ogni avvio del browser.
    func openSocial(_ url: String) {
        if let deep = Author.telegramDeepLink(url), let d = URL(string: deep),
           NSWorkspace.shared.urlForApplication(toOpen: d) != nil {
            NSWorkspace.shared.open(d); return
        }
        if let u = URL(string: url) { NSWorkspace.shared.open(u) }
    }

    /// ritorno dal bot dopo l'acquisto: printcost://pro?t=<codice Pro>
    func handleURL(_ url: URL) {
        guard url.scheme?.lowercased() == Author.urlScheme,
              url.host == "pro" || url.path.hasPrefix("/pro"),
              let t = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "t" })?.value
        else { return }
        Task { _ = await tryPro(t) }
    }

    func t(_ k: String) -> String { Loc.s[k]?[lang.rawValue] ?? Loc.s[k]?["en"] ?? k }

    enum FilamentSource: String, CaseIterable { case bambuRefill, bambuSpool, other }
    @Published var source: FilamentSource = .bambuRefill
    @Published var msrp: Double = 22.99
    @Published var spoolPrice: Double = 25.99
    @Published var otherBrand: String = "Generico"
    @Published var otherPrice: Double = 20.0

    // Database persistenti + parametri costo "maker"
    @Published var materials: [Material] = [] { didSet { persist() } }
    @Published var printersDB: [PrinterProfile] = [] { didSet { persist() } }
    @Published var selPrinterID: UUID? { didSet { if let p = selectedPrinter { watts = p.watts }; persist() } }
    @Published var failurePct: Double = 7 { didSet { persist() } }
    // slicing integrato: ugello e altezza layer scelti (v1.2)
    @Published var nozzle: Double = 0.4 { didSet { persist() } }
    @Published var layerHeight: Double = 0.20 { didSet { persist() } }

    init() {
        let s = Store.load()
        materials = s.materials; printersDB = s.printers; failurePct = s.failurePct; kwh = s.kwh
        nozzle = s.nozzle ?? 0.4
        layerHeight = s.layerHeight ?? 0.20
        history = s.history ?? []
        quote = s.quote ?? QuoteSettings()
        currency = Currency(rawValue: s.currency ?? "eur") ?? .eur
        eurRate = s.eurRate ?? currency.defaultRate
        Money.currency = currency; Money.rate = eurRate
        selPrinterID = s.printers.first?.id
        if let p = s.printers.first { watts = p.watts }
        checkUpdate()
        Task { await recheckProKey() }
    }

    // MARK: - Controllo aggiornamenti (release GitHub più recente; muto se offline)
    @Published var updateTag: String? = nil
    func checkUpdate() {
        guard let url = URL(string: "https://api.github.com/repos/emanueletech/3d-print-cost/releases/latest") else { return }
        var req = URLRequest(url: url); req.timeoutInterval = 8
        URLSession.shared.dataTask(with: req) { [weak self] data, _, _ in
            guard let self, let data,
                  let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let tag = obj["tag_name"] as? String else { return }
            let latest = tag.hasPrefix("v") ? String(tag.dropFirst()) : tag
            let cur = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
            func parts(_ s: String) -> [Int] { s.split(separator: ".").map { Int($0) ?? 0 } }
            let a = parts(latest), b = parts(cur)
            var newer = false
            for i in 0..<max(a.count, b.count) {
                let x = i < a.count ? a[i] : 0, y = i < b.count ? b[i] : 0
                if x != y { newer = x > y; break }
            }
            if newer { DispatchQueue.main.async { self.updateTag = tag } }
        }.resume()
    }
    func persist() {
        // evita salvataggi durante l'init
        guard !materials.isEmpty || !printersDB.isEmpty else { return }
        Store.save(StoreData(materials: materials, printers: printersDB, failurePct: failurePct, kwh: kwh,
                             currency: currency.rawValue, eurRate: eurRate, amazonTag: nil,
                             nozzle: nozzle, layerHeight: layerHeight, history: history, quote: quote))
    }
    var selectedPrinter: PrinterProfile? { printersDB.first { $0.id == selPrinterID } ?? printersDB.first }

    /// Nome dell'app slicer per un motore della famiglia Orca.
    func slicerAppName(_ engine: String) -> String {
        switch engine {
        case "bambu": return "Bambu Studio"
        case "elegoo": return "ElegooSlicer"
        case "snapmaker": return "Snapmaker Orca"
        case "orca": return "OrcaSlicer"
        default: return "—"
        }
    }

    /// Percorso dell'app slicer installata per un motore, se presente (v1.2 M4).
    func slicerAppPath(_ engine: String) -> String? {
        let cands: [String]
        switch engine {
        case "elegoo": cands = ["/Applications/ElegooSlicer.app", "/Applications/Elegoo Slicer.app"]
        case "snapmaker": cands = ["/Applications/Snapmaker Orca.app", "/Applications/Snapmaker_Orca.app"]
        case "orca": cands = ["/Applications/OrcaSlicer.app"]
        case "bambu": cands = ["/Applications/BambuStudio.app"]
        default: return nil
        }
        return cands.first { FileManager.default.fileExists(atPath: $0) }
    }

    /// Apre il 3mf nello slicer della stampante selezionata (flusso manuale U1/Elegoo).
    func openInSlicer(_ f: LoadedFile) {
        guard let spec = selectedPrinter?.slicing, let app = slicerAppPath(spec.engine) else { return }
        NSWorkspace.shared.open([URL(fileURLWithPath: f.path)],
                                withApplicationAt: URL(fileURLWithPath: app),
                                configuration: NSWorkspace.OpenConfiguration())
    }

    /// materiale associato a un colore del progetto (per costo consumato a €/kg):
    /// match esatto sull'hex, altrimenti il colore più vicino (entro soglia), altrimenti nil.
    func material(forHex hex: String, type: String) -> Material? {
        let up = hex.uppercased()
        if let m = materials.first(where: { $0.colorHex.uppercased() == up && $0.type == type }) { return m }
        if let m = materials.first(where: { $0.colorHex.uppercased() == up }) { return m }
        // colore più vicino, preferendo lo stesso tipo
        func rgb(_ h: String) -> (Double,Double,Double)? {
            var s = h.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
            if s.count == 3 { s = s.map { "\($0)\($0)" }.joined() }
            guard s.count == 6, let v = UInt64(s, radix: 16) else { return nil }
            return (Double((v>>16)&0xff), Double((v>>8)&0xff), Double(v&0xff))
        }
        guard let c = rgb(up) else { return nil }
        var best: (Material, Double)? = nil
        for m in materials {
            guard let mc = rgb(m.colorHex) else { continue }
            var d = pow(c.0-mc.0,2)+pow(c.1-mc.1,2)+pow(c.2-mc.2,2)
            if m.type != type { d += 1200 }   // penalità tipo diverso
            if best == nil || d < best!.1 { best = (m, d) }
        }
        // accetta solo se ragionevolmente vicino (distanza RGB² < ~40² su un canale medio)
        if let b = best, b.1 < 4800 { return b.0 }
        return nil
    }

    /// €/kg di ripiego quando un colore non è in database (prezzo pieno di una bobina 1 kg)
    var fallbackCostPerKg: Double {
        switch source { case .bambuRefill: msrp; case .bambuSpool: spoolPrice; case .other: otherPrice }
    }

    enum Section: String, CaseIterable, Identifiable {
        case overview, files, orient, colors, materials, printers, plates, history, quote, setup
        var id: String { rawValue }
        var locKey: String { ["overview":"nOverview","files":"nFiles","orient":"nOrient","colors":"nColors","materials":"nMaterials","printers":"nPrinters","plates":"nPlates","history":"nHistory","quote":"nQuote","setup":"nSetup"][rawValue]! }
        var icon: String {
            switch self {
            case .overview: "square.grid.2x2.fill"; case .files: "doc.fill"; case .orient: "rotate.3d.fill"
            case .colors: "paintpalette.fill"
            case .materials: "cylinder.split.1x2.fill"; case .printers: "printer.fill"
            case .plates: "puzzlepiece.fill"; case .history: "book.closed.fill"
            case .quote: "doc.text.fill"; case .setup: "gearshape.fill"
            }
        }
    }

    var loaded: [LoadedFile] { files.filter { $0.analysis != nil } }
    // aggregazione sui soli piatti INCLUSI (rispetta le esclusioni per file)
    var includedPlates: [PlateInfo] { loaded.flatMap { $0.includedPlates } }
    var totalSeconds: Double { includedPlates.reduce(0) { $0 + $1.seconds } }
    var totalGrams: Double { includedPlates.reduce(0) { $0 + $1.grams } }
    var totalPlates: Int { includedPlates.count }

    var colorRows: [ColorRow] {
        var per: [String: Double] = [:]
        for p in includedPlates { for (k, g) in p.colorGrams { per[k, default: 0] += g } }
        let rows = per.map { (k, g) in
            let parts = k.split(separator: "|", maxSplits: 1).map(String.init)
            return ColorRow(hex: parts[0], type: parts.count > 1 ? parts[1] : "PLA Basic", grams: g)
        }.sorted { $0.grams > $1.grams }
        // magazzino (v1.4.4): più colori possono finire sullo stesso materiale, la scorta si consuma in ordine
        var left: [UUID: Double] = [:]
        return rows.map { r in
            guard let mat = material(forHex: r.hex, type: r.type), let kg = mat.stockKg else { return r }
            var out = r
            let stockG = left[mat.id] ?? max(0, kg * 1000)
            out.stockG = stockG
            out.shortG = max(0, r.grams - stockG)
            left[mat.id] = max(0, stockG - r.grams)
            return out
        }
    }
    /// colori del progetto per cui la scorta non basta
    var shortRows: [ColorRow] { colorRows.filter { $0.stockG != nil && $0.shortG > 0 } }
    var totalSpools: Int { colorRows.reduce(0) { $0 + $1.spools } }

    var unitPrice: (price: Double, label: String) {
        func tierPct() -> (Double, String) {
            let n = totalSpools
            if n >= 10 { return (0.5, t("t10")) }
            if n >= 6 { return (0.55, t("t6")) }
            if n >= 4 { return (0.65, t("t4")) }
            return (1.0, t("full"))
        }
        switch source {
        case .bambuRefill: let (m, l) = tierPct(); return (msrp * m, "Bambu refill · \(l)")
        case .bambuSpool:  let (m, l) = tierPct(); return (spoolPrice * m, "Bambu bobina · \(l)")
        case .other:       return (otherPrice, otherBrand)
        }
    }
    var filamentCost: Double { Double(totalSpools) * unitPrice.price }
    var kWh: Double { totalSeconds / 3600 * watts / 1000 }
    var energyCost: Double { kWh * kwh }
    var totalHours: Double { totalSeconds / 3600 }

    /// Costo REALE della stampa (vista maker): materiale consumato + energia + usura + setup + fallimenti.
    var cost: CostBreakdown {
        var b = CostBreakdown()
        for r in colorRows {
            let perKg = material(forHex: r.hex, type: r.type)?.effectiveCostPerKg ?? fallbackCostPerKg
            b.material += r.grams / 1000.0 * perKg
        }
        b.energy = energyCost
        if let p = selectedPrinter {
            b.wear = totalHours * p.wearPerHour
            b.setup = Double(totalPlates) * p.setupCost
        }
        b.failure = b.base * failurePct / 100.0
        b.spools = filamentCost
        return b
    }

    struct MergeAdvice: Identifiable {
        let id = UUID(); let file: String; let colors: [String]; let from: [Int]; let to: Int; let saved: Int
        var bed: PlateFit.Bed? = nil   // spazio controllato su questo piatto (nil = solo tempo e grammi)
    }
    /// un piatto accorpato non dovrebbe superare queste soglie (oltre, i pezzi difficilmente ci stanno)
    static let mergeMaxH = 8.0
    static let mergeMaxG = 400.0
    var mergeAdvice: [MergeAdvice] {
        var out: [MergeAdvice] = []
        for f in loaded {
            var groups: [String: [PlateInfo]] = [:]
            for p in f.includedPlates {
                // piatto già pieno: non si accorpa
                if Double(p.seconds) > Self.mergeMaxH * 3600 * 0.75 || Double(p.grams) > Self.mergeMaxG * 0.75 { continue }
                let key = p.colorKeys.sorted().joined(separator: "+")
                groups[key.isEmpty ? "x" : key, default: []].append(p)
            }
            let printerName = (f.analysis?.printer).flatMap { $0.isEmpty ? nil : $0 } ?? selectedPrinter?.name ?? ""
            let bed = PlateFit.bed(for: printerName)
            for (key, plates) in groups where plates.count >= 2 {
                // con l'ingombro dei pezzi si dispongono davvero sul piatto (PlateFit);
                // senza, la stima di prima: ~3 piatti piccoli per piatto
                let secs = plates.reduce(0.0) { $0 + Double($1.seconds) }
                let grams = plates.reduce(0.0) { $0 + Double($1.grams) }
                let packed = PlateFit.pack(plates, bed: bed, maxSeconds: Self.mergeMaxH * 3600, maxGrams: Self.mergeMaxG)
                let target = packed ?? max(1, Int(ceil(Double(plates.count) / 3.0)),
                                           Int(ceil(secs / (Self.mergeMaxH * 3600))), Int(ceil(grams / Self.mergeMaxG)))
                if target >= plates.count { continue }
                out.append(MergeAdvice(file: f.name.replacingOccurrences(of: ".3mf", with: ""),
                    colors: key == "x" ? [] : key.split(separator: "+").map(String.init),
                    from: plates.map { $0.index }, to: target, saved: (plates.count - target) * 8,
                    bed: packed != nil ? bed : nil))
            }
        }
        return out.sorted { $0.saved > $1.saved }
    }

    func add(paths: [String]) {
        var rejected = false
        var added3mf = false
        for p in paths {
            let low = p.lowercased()
            if low.hasSuffix(".3mf") {
                let name = (p as NSString).lastPathComponent
                if files.contains(where: { $0.path == p }) { continue }
                let lf = LoadedFile(name: name, path: p, state: Slicer.analyze(p))
                files.append(lf)
                added3mf = true
                let d = UserDefaults.standard
                d.set(d.integer(forKey: "star_loads") + 1, forKey: "star_loads")
                if case .sliced = lf.state { cheer(name) }
                // anteprime piatti in background (non bloccano l'interfaccia)
                Task.detached {
                    let imgs = Slicer.thumbnails(p)
                    await MainActor.run { lf.thumbs = imgs }
                }
            } else if ["stl", "obj", "step", "stp"].contains((low as NSString).pathExtension) {
                section = .orient
                loadMesh(p)
            } else if let mime = ["png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg",
                                  "svg": "image/svg+xml", "webp": "image/webp"][(low as NSString).pathExtension] {
                // un'immagine trascinata diventa il logo del preventivo (stesso limite del pulsante)
                guard let data = try? Data(contentsOf: URL(fileURLWithPath: p)) else { continue }
                if data.count > 2 * 1024 * 1024 { oops("qLogoBig"); continue }
                quote.logo = "data:\(mime);base64,\(data.base64EncodedString())"
                section = .quote
                // Nozzy festeggia il logo nuovo, come quando un costo è pronto
                showStage(NozzyStage(mood: .happy, title: t("qLogoSet"), sub: (p as NSString).lastPathComponent), for: 2.6)
            } else {
                rejected = true   // es. G-code puro: senza metadati 3mf non c'è nulla da leggere
            }
        }
        // un file nuovo porta dritti dove si lavora: File & Slicing
        if added3mf { section = .files; maybeAskStar() }
        if rejected { oops("errGcode") }
    }

    // MARK: stella su GitHub: una richiesta sola, dopo qualche progetto
    // (come maybeAskStar in app/renderer/app.js; «Più tardi» la ripropone dopo altri 10 file)
    @Published var starAsk = false
    private static let starAfter = 5, starLater = 10
    func maybeAskStar() {
        let d = UserDefaults.standard
        if d.bool(forKey: "star_done") || gh != nil || starAsk { return }
        let askAt = d.integer(forKey: "star_ask_at")
        if d.integer(forKey: "star_loads") < (askAt > 0 ? askAt : Self.starAfter) { return }
        // dopo che il file è sullo schermo, non sopra il caricamento
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.6) { [weak self] in
            guard let self, self.gh == nil, !UserDefaults.standard.bool(forKey: "star_done") else { return }
            withAnimation { self.starAsk = true }
        }
    }
    /// `done` = non chiedere più, altrimenti si richiede più avanti
    func starClose(done: Bool) {
        let d = UserDefaults.standard
        if done { d.set(true, forKey: "star_done") }
        else { d.set(d.integer(forKey: "star_loads") + Self.starLater, forKey: "star_ask_at") }
        withAnimation { starAsk = false }
    }
    func starGo() {
        if let u = URL(string: Community.repo) { NSWorkspace.shared.open(u) }
        starClose(done: true)
        showStage(NozzyStage(mood: .happy, title: t("starThanks")), for: 2.6)
    }
    /// pulsante fisso nella barra laterale: chi lo usa non riceve più la richiesta
    func starSide() {
        if let u = URL(string: Community.repo) { NSWorkspace.shared.open(u) }
        UserDefaults.standard.set(true, forKey: "star_done")
    }

    /// Avviso temporaneo in basso (l'equivalente del toast dell'app desktop).
    @Published var notice: String? = nil
    /// Nozzy in primo piano (festeggia o si rattrista) con il resto dell'app sfocato dietro
    @Published var stage: NozzyStage? = nil
    func flash(_ key: String) { flashText(t(key)) }
    func oops(_ key: String) { flashText(t(key), mood: .sad) }
    func cheer(_ what: String) {
        showStage(NozzyStage(mood: .happy, title: String(format: t("nozzyCost"), eur(cost.total)), sub: what), for: 2.6)
    }
    /// senza umore: avviso in basso; con umore: Nozzy sale in primo piano
    func flashText(_ msg: String, mood: NozzyMood? = nil) {
        if let mood {
            showStage(NozzyStage(mood: mood, title: msg, sub: mood == .sad ? t("nozzyTap") : ""), for: 4.5)
            return
        }
        notice = msg
        DispatchQueue.main.asyncAfter(deadline: .now() + 7) { [weak self] in
            if self?.notice == msg { self?.notice = nil }
        }
    }
    func showStage(_ s: NozzyStage, for seconds: Double) {
        stage = s
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { [weak self] in
            if self?.stage?.id == s.id { self?.stage = nil }
        }
    }
    func remove(_ f: LoadedFile) { files.removeAll { $0.id == f.id } }
    func togglePlate(_ f: LoadedFile, _ index: Int) {
        if f.excluded.contains(index) { f.excluded.remove(index) } else { f.excluded.insert(index) }
        objectWillChange.send()
    }
    func togglePick(_ f: LoadedFile, _ index: Int) {
        if f.toSlice.contains(index) { f.toSlice.remove(index) } else { f.toSlice.insert(index) }
        objectWillChange.send()
    }
    /// Tutte le spunte accese: piatti con dati inclusi nei conti, piatti spenti scelti per lo slicing.
    func selectAllPlates(_ f: LoadedFile) {
        f.excluded = []
        if let a = f.analysis, !f.thumbs.isEmpty {
            let have = Set(a.plates.map { $0.index })
            f.toSlice = Set((1...f.thumbs.count).filter { !have.contains($0) })
        }
        objectWillChange.send()
    }
    /// Tutte le spunte spente.
    func selectNoPlates(_ f: LoadedFile) {
        if let a = f.analysis {
            f.excluded = Set(a.plates.map { $0.index })
        } else if !f.thumbs.isEmpty {
            f.excluded = Set(1...f.thumbs.count)
        }
        f.toSlice = []
        objectWillChange.send()
    }
    /// `fresh` = rislica da capo coi parametri attuali (stampante/ugello/layer),
    /// anche se il file ha già un risultato.
    func slice(_ f: LoadedFile, fresh: Bool = false) {
        let path = f.path
        // file già slicato → giro incrementale sui piatti spenti selezionati;
        // altrimenti si slicano i piatti spuntati tra le anteprime (tutti, se tutti spuntati)
        let incremental = !fresh && f.analysis != nil
        let sel: [Int]
        if incremental {
            sel = f.toSlice.sorted()
            if sel.isEmpty { return }
        } else {
            let total = f.thumbs.count
            sel = total > 0 ? (1...total).filter { !f.excluded.contains($0) } : []
        }
        busy = String(format: t("busy"), f.name)
        // stampante non Bambu selezionata: i numeri escono comunque dal profilo H2C —
        // meglio dirlo subito, coi consumi veri che passano dall'export del suo slicer
        if let sp = selectedPrinter, let spec = sp.slicing, spec.engine != "bambu" {
            flashText(String(format: t("sliceOtherNote"), sp.name, slicerAppName(spec.engine)))
        }
        let name = f.name
        let nz = nozzle, lh = layerHeight
        let spSlicing = selectedPrinter?.slicing
        let run = SliceRun(plates: sel.isEmpty ? f.thumbs.count : sel.count)
        slicing = run
        let job = run.job
        Task.detached {
            let st = Slicer.slice(path, plates: sel, nozzle: nz, layer: lh, spec: spSlicing, job: job) { k, total in
                // avanzamento piatto per piatto nella barra di lavoro
                let pct = Int(Double(k - 1) / Double(total) * 100)
                Task { @MainActor in
                    self.busy = String(format: self.t("busy"), name) + "  ·  \(k)/\(total) · \(pct)%"
                }
            }
            await MainActor.run {
                self.busy = nil
                self.slicing = nil
                if self.sliceStopped(st, name) { return }
                if incremental {
                    f.toSlice = []
                    if case .sliced(let add) = st, case .sliced(var cur) = f.state {
                        cur.plates = (cur.plates + add.plates).sorted { $0.index < $1.index }
                        cur.seconds += add.seconds
                        cur.grams += add.grams
                        for (k, g) in add.perColor { cur.perColor[k, default: 0] += g }
                        let okIdx = Set(add.plates.map { $0.index })
                        cur.failed = Array(Set(cur.failed).subtracting(okIdx).union(add.failed)).sorted()
                        f.state = .sliced(cur)
                        if !add.failed.isEmpty {
                            self.flashText(String(format: self.t("platesFailed"),
                                                  add.failed.map(String.init).joined(separator: ", ")), mood: .sad)
                        } else {
                            self.cheer(String(format: self.t("okSliced"), f.name))
                        }
                    } else {
                        self.oops("sliceFailed")
                    }
                } else {
                    f.state = st
                    if case .sliced(let a) = st {
                        if !a.failed.isEmpty {
                            self.flashText(String(format: self.t("platesFailed"),
                                                  a.failed.map(String.init).joined(separator: ", ")), mood: .sad)
                        } else {
                            self.cheer(String(format: self.t("okSliced"), f.name))
                        }
                    } else if case .error = st {
                        self.oops("sliceFailed")
                    }
                }
                self.objectWillChange.send()
            }
        }
    }

    // MARK: - Confronto stampanti (v1.3)

    /// un lato della tabella comparativa: numeri e costo dei piatti per UNA stampante
    struct CompareSide {
        let printer: String
        let seconds: Double
        let grams: Double
        let kWh: Double
        let plateCount: Int
        let cost: CostBreakdown
    }
    struct CompareData: Identifiable {
        let id = UUID()
        let file: String
        let a: CompareSide      // stampante attuale, numeri già sulla scheda
        let b: CompareSide      // l'altra stampante, appena slicata
        let bFailed: [Int]      // piatti che coi profili di B non si sono slicati
    }
    @Published var compareData: CompareData? = nil

    /// stampanti Bambu proponibili come secondo termine di confronto
    var compareTargets: [PrinterProfile] {
        printersDB.filter { $0.slicing?.engine == "bambu" && $0.id != selectedPrinter?.id }
    }

    /// costo dei piatti dati coi parametri di una stampante (kwh/fallimenti globali)
    func sideBreakdown(_ plates: [PlateInfo], printer: PrinterProfile) -> CompareSide {
        var per: [String: Double] = [:]
        var secs = 0.0, grams = 0.0
        for p in plates {
            secs += p.seconds; grams += p.grams
            for (k, g) in p.colorGrams { per[k, default: 0] += g }
        }
        var b = CostBreakdown()
        for (k, g) in per {
            let parts = k.split(separator: "|", maxSplits: 1).map(String.init)
            let perKg = material(forHex: parts[0], type: parts.count > 1 ? parts[1] : "PLA Basic")?.effectiveCostPerKg ?? fallbackCostPerKg
            b.material += g / 1000 * perKg
        }
        let hours = secs / 3600
        b.energy = hours * printer.watts / 1000 * kwh
        b.wear = hours * printer.wearPerHour
        b.setup = Double(plates.count) * printer.setupCost
        b.failure = b.base * failurePct / 100
        return CompareSide(printer: printer.name, seconds: secs, grams: grams,
                           kWh: hours * printer.watts / 1000, plateCount: plates.count, cost: b)
    }

    /// Slica gli stessi piatti coi profili dell'altra stampante e apre la tabella comparativa.
    func compare(_ f: LoadedFile, with target: PrinterProfile) {
        guard let cur = selectedPrinter, f.analysis != nil else { return }
        let platesA = f.includedPlates
        let sel = platesA.map { $0.index }.sorted()
        guard !sel.isEmpty else { return }
        let path = f.path, name = f.name
        let nz = nozzle, lh = layerHeight, spec = target.slicing
        let base = String(format: t("cmpBusy"), name, target.name)
        busy = base
        let run = SliceRun(plates: sel.count)
        slicing = run
        let job = run.job
        Task.detached {
            let st = Slicer.slice(path, plates: sel, nozzle: nz, layer: lh, spec: spec, job: job) { k, total in
                let pct = Int(Double(k - 1) / Double(total) * 100)
                Task { @MainActor in self.busy = base + "  ·  \(k)/\(total) · \(pct)%" }
            }
            await MainActor.run {
                self.busy = nil
                self.slicing = nil
                if self.sliceStopped(st, name) { return }
                guard case .sliced(let res) = st, !res.plates.isEmpty else {
                    if case .error("noBambu") = st { self.oops("noBambuShort") }
                    else { self.flashText(String(format: self.t("cmpFail"), target.name), mood: .sad) }
                    return
                }
                self.compareData = CompareData(file: name,
                                               a: self.sideBreakdown(platesA, printer: cur),
                                               b: self.sideBreakdown(res.plates, printer: target),
                                               bFailed: res.failed)
            }
        }
    }

    // MARK: - Storico & registro costi (v1.3)

    @Published var history: [HistoryEntry] = [] { didSet { persist() } }

    /// salva nel registro i piatti dati (costo con la stampante selezionata)
    func logEntry(name: String, plates: [PlateInfo]) {
        guard let p = selectedPrinter, !plates.isEmpty else { return }
        let s = sideBreakdown(plates, printer: p)
        let used = consumeStock(plates)
        history.insert(HistoryEntry(date: Date(), name: name, printer: p.name,
                                    plates: s.plateCount, grams: s.grams, seconds: s.seconds,
                                    material: s.cost.material, energy: s.cost.energy, wear: s.cost.wear,
                                    setup: s.cost.setup, failure: s.cost.failure, total: s.cost.total,
                                    stock: used),
                       at: 0)
        let out = used.reduce(0) { $0 + $1.kg }
        if out > 0 { flashText(String(format: t("histSavedStock"), "\(Int((out * 1000).rounded())) g")) } else { flash("histSaved") }
    }

    // MARK: - Magazzino delle bobine (v1.4.4)

    private func round3(_ v: Double) -> Double { (v * 1000).rounded() / 1000 }

    /// salvando una stampa nel registro, i grammi usati escono dalla scorta (solo dove è impostata, mai sotto zero)
    func consumeStock(_ plates: [PlateInfo]) -> [StockUse] {
        var per: [String: Double] = [:]
        for p in plates { for (k, g) in p.colorGrams { per[k, default: 0] += g } }
        var mats = materials
        var used: [UUID: Double] = [:]
        for (k, g) in per where g > 0 {
            let parts = k.split(separator: "|", maxSplits: 1).map(String.init)
            guard let mat = material(forHex: parts[0], type: parts.count > 1 ? parts[1] : "PLA Basic"),
                  let i = mats.firstIndex(where: { $0.id == mat.id }), let s = mats[i].stockKg else { continue }
            let kg = min(s, g / 1000)
            guard kg > 0 else { continue }
            mats[i].stockKg = round3(s - kg)
            used[mat.id, default: 0] += kg
        }
        if !used.isEmpty { materials = mats }
        return used.map { StockUse(material: $0.key, kg: round3($0.value)) }
    }

    /// cancellando una voce del registro, quanto era uscito dalla scorta ci torna
    func deleteHistory(_ e: HistoryEntry) {
        if let used = e.stock, !used.isEmpty {
            var mats = materials
            for u in used where u.kg > 0 {
                if let i = mats.firstIndex(where: { $0.id == u.material }), let s = mats[i].stockKg { mats[i].stockKg = round3(s + u.kg) }
            }
            materials = mats
        }
        history.removeAll { $0.id == e.id }
    }

    /// un'unica voce per tutto il progetto caricato (tutti i file, piatti inclusi)
    func logProject() {
        let names = loaded.map { $0.name.replacingOccurrences(of: ".3mf", with: "") }
        guard !names.isEmpty else { return }
        let name = names.count <= 2 ? names.joined(separator: " + ") : "\(names[0]) +\(names.count - 1)"
        logEntry(name: name, plates: includedPlates)
    }

    /// registro → CSV (separatore ;, decimali col punto, intestazione localizzata)
    func historyCSV() -> String {
        let head = [t("thDate"), t("thFile"), t("pName"), t("thPlates"), t("hHours"), t("thGrams"),
                    t("cMaterial"), t("cEnergy"), t("cWear"), t("cSetup"), t("cFailure"), t("cTotal")]
            .joined(separator: ";")
        let iso = DateFormatter()
        iso.dateFormat = "yyyy-MM-dd"
        func cell(_ s: String) -> String { s.replacingOccurrences(of: ";", with: ",") }
        let rows = history.map { e in
            [iso.string(from: e.date), cell(e.name), cell(e.printer), String(e.plates),
             String(format: "%.2f", e.seconds / 3600), String(Int(e.grams.rounded())),
             String(format: "%.2f", e.material), String(format: "%.2f", e.energy),
             String(format: "%.2f", e.wear), String(format: "%.2f", e.setup),
             String(format: "%.2f", e.failure), String(format: "%.2f", e.total)]
                .joined(separator: ";")
        }
        return ([head] + rows).joined(separator: "\n") + "\n"
    }

    // MARK: - Preventivo per clienti (v1.3)

    @Published var quote = QuoteSettings() { didSet { persist() } }
    /// nome del cliente: per-preventivo, non finisce nello store
    @Published var quoteClient = ""
    /// nome dell'oggetto nel preventivo: vale solo per i file per cui è stato scritto
    @Published var quoteObject = ""
    @Published var quoteObjectFor = ""

    /// nomi dei file caricati (senza .3mf): il nome dell'oggetto se non lo si cambia
    var fileNames: String { loaded.map { $0.name.replacingOccurrences(of: ".3mf", with: "") }.joined(separator: ", ") }
    /// nome scritto nel preventivo, finché i file sono gli stessi; altrimenti i nomi dei file
    var quoteObjectName: String {
        let custom = quoteObject.trimmingCharacters(in: .whitespaces)
        return !custom.isEmpty && quoteObjectFor == fileNames ? custom : fileNames
    }

    /// Prezzo del preventivo: stesso conto di app/renderer/quote.js (Electron).
    /// Il progetto caricato è UN pezzo. Per pezzo: produzione + manodopera + extra
    /// + margine (su questa somma, o fisso) − sconto quantità dalla soglia;
    /// poi × pezzi, + spedizione una volta per ordine, + IVA se attiva.
    var quoteNumbers: QuoteNumbers {
        let q = quote
        let qty = max(1, q.qty)
        let production = max(0, cost.total)
        let hours = max(0, q.laborH)
        let labor = hours * max(0, q.laborRate)
        let extra = max(0, q.extraPiece)
        let base = production + labor + extra
        let margin = q.mode == "flat" ? max(0, q.flat) : base * max(0, q.pct) / 100
        let discountPct = qty >= max(2, q.discountFrom) ? min(100, max(0, q.discountPct)) : 0
        let discount = (base + margin) * discountPct / 100
        let perPiece = base + margin - discount
        let shipping = max(0, q.shipping)
        let net = perPiece * Double(qty) + shipping
        let vatPct = q.vat ? max(0, q.vatPct) : 0
        let vat = net * vatPct / 100
        let k = Double(qty)   // importi già moltiplicati per i pezzi, come nel documento
        return QuoteNumbers(qty: qty, laborHours: hours, vatPct: vatPct, discountPct: discountPct,
                            production: production * k, labor: labor * k, extra: extra * k,
                            margin: margin * k, discount: discount * k, shipping: shipping,
                            perPiece: perPiece, net: net, vat: vat, final: net + vat)
    }

    /// testo con i segnaposto %@ riempiti in ordine. Non usa String(format:),
    /// perché alcuni testi hanno un "%" letterale (es. "IVA %@%").
    func tf(_ k: String, _ args: String...) -> String {
        // Loc scrive %% i % dei testi con segnaposto (per String(format:)): qui tornano %
        let parts = t(k).components(separatedBy: "%@").map { $0.replacingOccurrences(of: "%%", with: "%") }
        var out = parts[0]
        for (i, p) in parts.dropFirst().enumerated() { out += (i < args.count ? args[i] : "%@") + p }
        return out
    }

    /// numero breve nel formato della lingua (0,75 in italiano, 0.75 in inglese)
    func nf(_ v: Double) -> String {
        let f = NumberFormatter()
        f.locale = Locale(identifier: lang.localeId)
        f.maximumFractionDigits = 2
        return f.string(from: NSNumber(value: v)) ?? String(v)
    }

    // MARK: - Orientamento 3D (STL/OBJ/STEP)
    @Published var meshName: String? = nil
    @Published var baseMesh: Mesh? = nil        // originale (non ruotato)
    @Published var mesh: Mesh? = nil            // posa corrente, appoggiata al piatto
    @Published var poses: [PoseStats] = []
    @Published var chosenPose: String? = nil
    @Published var supportThreshold: Double = 45 { didSet { recomputePoses() } }

    func loadMesh(_ path: String) {
        let ext = (path as NSString).pathExtension.lowercased()
        busy = "Carico \(( path as NSString).lastPathComponent)…"
        Task.detached {
            var p = path
            if ext == "step" || ext == "stp" { p = Slicer.stepToSTL(path) ?? path }
            let mesh = MeshLoader.load(p)
            await MainActor.run {
                self.busy = nil
                guard let mesh else { return }
                self.baseMesh = mesh
                self.meshName = (path as NSString).lastPathComponent
                self.chosenPose = "Originale"
                self.mesh = mesh.onBed()
                self.recomputePoses()
                self.section = .orient
            }
        }
    }
    func recomputePoses() {
        guard let bm = baseMesh else { poses = []; return }
        poses = Orient.candidates(bm, thresholdDeg: Float(supportThreshold)).sorted { $0.supportArea < $1.supportArea }
    }
    func applyPose(_ p: PoseStats) {
        guard let bm = baseMesh else { return }
        chosenPose = p.name
        mesh = bm.rotated(p.rot).onBed()
    }
    func sliceOriented() {
        guard let mesh, let name = meshName else { return }
        busy = String(format: t("busy"), name)
        let run = SliceRun(plates: 1)
        slicing = run
        let job = run.job
        Task.detached {
            let tmp = NSTemporaryDirectory() + "orient-\(UUID().uuidString).stl"
            _ = mesh.exportSTLbinary(to: tmp)
            let st = Slicer.sliceRaw(tmp, job: job)
            try? FileManager.default.removeItem(atPath: tmp)
            await MainActor.run {
                self.busy = nil
                self.slicing = nil
                if self.sliceStopped(st, name) { return }
                if case .sliced = st {
                    let lf = LoadedFile(name: name, path: "mesh:" + name, state: st)
                    self.files.append(lf)
                    self.section = .overview
                }
            }
        }
    }
}

// MARK: - Format helpers

func hms(_ s: Double) -> String {
    let h = Int(s) / 3600, m = Int((s.truncatingRemainder(dividingBy: 3600)) / 60 + 0.5)
    return h > 0 ? "\(h)h \(String(format: "%02d", m))m" : "\(m)m"
}
/// formatta un valore in EUR nella valuta attualmente selezionata (con conversione)
func eur(_ v: Double) -> String { Money.fmt(v) }

/// risultato del preventivo (vedi AppModel.quoteNumbers)
struct QuoteNumbers {
    var qty: Int
    var laborHours, vatPct, discountPct: Double
    var production, labor, extra, margin, discount: Double  // già × pezzi
    var shipping, perPiece, net, vat, final: Double
}
extension Color {
    init(hex: String) {
        var s = hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        if s.count == 3 { s = s.map { "\($0)\($0)" }.joined() }
        let v = UInt64(s, radix: 16) ?? 0
        self.init(.sRGB, red: Double((v>>16)&0xff)/255, green: Double((v>>8)&0xff)/255, blue: Double(v&0xff)/255)
    }
    /// "#rrggbb" in sRGB (per salvare il colore scelto con ColorPicker)
    var hexString: String {
        guard let c = NSColor(self).usingColorSpace(.sRGB) else { return "#22242b" }
        let v = [c.redComponent, c.greenComponent, c.blueComponent].map { min(255, max(0, Int(($0 * 255).rounded()))) }
        return String(format: "#%02x%02x%02x", v[0], v[1], v[2])
    }
}


// MARK: - Ottimizza piatti: i pezzi ci stanno sul piatto?
// Come app/renderer/platefit.js: i rettangoli del primo strato di ogni pezzo
// (Metadata/plate_N.json, bbox_objects) si dispongono a scaffali sul piatto della
// stampante del file, con un margine per brim e distanza tra i pezzi.
enum PlateFit {
    struct Bed: Equatable { var w: Double; var h: Double; var known: Bool }
    /// margine attorno a ogni pezzo, in mm
    static let gap = 8.0
    /// piatto (mm, X × Y) per nome della stampante; il più specifico prima
    static let beds: [(String, Double, Double)] = [
        ("a1\\s*mini", 180, 180),
        ("\\bh2s\\b", 340, 320),
        ("\\bh2[cd]\\b", 325, 320),
        ("\\b(a1|p1[ps]|p2s|x1[ce]?|x1e)\\b", 256, 256),
        ("k1\\s*max", 300, 300),
        ("\\bk1c?\\b", 220, 220),
        ("centauri", 256, 256),
        ("neptune\\s*4\\s*pro", 225, 225),
        ("core\\s*one", 250, 220),
        ("\\bmk[34]s?\\b", 250, 210),
        ("\\bu1\\b", 270, 270),
    ]
    static func bed(for name: String) -> Bed {
        for (pattern, w, h) in beds where name.range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil {
            return Bed(w: w, h: h, known: true)
        }
        return Bed(w: 256, h: 256, known: false)
    }

    /// rettangoli [larghezza, profondità] dal plate_N.json; nil se non ci sono
    static func rects(json: String) -> [[Double]]? {
        guard let data = json.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let objs = obj["bbox_objects"] as? [[String: Any]] else { return nil }
        let out: [[Double]] = objs.compactMap { o in
            guard let b = o["bbox"] as? [Double], b.count >= 4, b[2] > b[0], b[3] > b[1] else { return nil }
            return [b[2] - b[0], b[3] - b[1]]
        }
        return out.isEmpty ? nil : out
    }

    struct Shelf { var y: Double; var h: Double; var x: Double }

    /// mette i rettangoli sugli scaffali già occupati; nil se non ci stanno
    static func place(_ shelves: [Shelf], _ rects: [[Double]], _ bed: Bed) -> [Shelf]? {
        let W = bed.w + gap, H = bed.h + gap
        var out = shelves
        // lato lungo in orizzontale, più margine; prima i più alti
        var rs: [[Double]] = []
        for r in rects {
            let long: Double = max(r[0], r[1]) + gap
            let short: Double = min(r[0], r[1]) + gap
            rs.append([long, short])
        }
        rs.sort { (a: [Double], b: [Double]) -> Bool in
            if a[1] != b[1] { return a[1] > b[1] }
            return a[0] > b[0]
        }
        for r in rs {
            var done = false
            for (w, h) in [(r[0], r[1]), (r[1], r[0])] where w <= W && h <= H {
                if let i = out.firstIndex(where: { h <= $0.h && $0.x + w <= W }) {
                    out[i].x += w; done = true; break
                }
                let top = out.reduce(0.0) { max($0, $1.y + $1.h) }
                if top + h <= H { out.append(Shelf(y: top, h: h, x: w)); done = true; break }
            }
            if !done { return nil }
        }
        return out
    }

    /// quanti piatti servono per stampare insieme questi piatti (ognuno resta intero);
    /// nil se a un piatto manca l'ingombro
    static func pack(_ plates: [PlateInfo], bed: Bed, maxSeconds: Double, maxGrams: Double) -> Int? {
        guard !plates.isEmpty, plates.allSatisfy({ !($0.rects ?? []).isEmpty }) else { return nil }
        func area(_ p: PlateInfo) -> Double {
            var a: Double = 0
            for r in p.rects ?? [] { a += (r[0] + gap) * (r[1] + gap) }
            return a
        }
        struct Bin { var shelves: [Shelf]; var seconds: Double; var grams: Double }
        var bins: [Bin] = []
        for p in plates.sorted(by: { area($0) > area($1) }) {
            let rects = p.rects ?? []
            var ok = false
            for i in bins.indices {
                if bins[i].seconds + p.seconds > maxSeconds || bins[i].grams + p.grams > maxGrams { continue }
                if let next = place(bins[i].shelves, rects, bed) {
                    bins[i].shelves = next; bins[i].seconds += p.seconds; bins[i].grams += p.grams
                    ok = true; break
                }
            }
            // da solo resta sul suo piatto, anche se la disposizione a scaffali non lo ricostruisce
            if !ok {
                bins.append(Bin(shelves: place([], rects, bed) ?? [Shelf(y: 0, h: bed.h + gap, x: bed.w + gap)],
                                seconds: p.seconds, grams: p.grams))
            }
        }
        return bins.count
    }
}
