import Foundation

// MARK: - Lingue e testi
// Vivono in data/i18n, un file per lingua (vedi CONTRIBUTING.md), gli stessi letti
// dall'app Electron; build.sh li copia in Contents/Resources/data/i18n.
//   "_language"  = nome, bandiera, valuta predefinita e locale della lingua
//   "chiave"     = testo; i segnaposto %@ si riempiono in ordine
//   "chiave.mac" = variante solo macOS, vince sulla chiave normale
// Ordine delle lingue: data/language-order.json, poi le altre per codice.
// Un testo che manca in una lingua ripiega sull'inglese.

struct Lang: Identifiable, Hashable {
    let rawValue: String
    let flag: String
    let label: String
    let currencyCode: String
    let locale: String
    var id: String { rawValue }
    /// valuta di default per la lingua (dal suo file: IT/ES/FR = €, EN 🇺🇸 = $)
    var defaultCurrency: Currency { Currency(rawValue: currencyCode) ?? .eur }
    /// locale per date e nomi dei mesi (storico costi)
    var localeId: String { locale.replacingOccurrences(of: "-", with: "_") }

    init(rawValue: String, flag: String, label: String, currencyCode: String, locale: String) {
        self.rawValue = rawValue; self.flag = flag; self.label = label
        self.currencyCode = currencyCode; self.locale = locale
    }
    /// una delle lingue presenti in data/i18n
    init?(rawValue: String) {
        guard let l = Loc.languages.first(where: { $0.rawValue == rawValue }) else { return nil }
        self = l
    }
    static var allCases: [Lang] { Loc.languages }
    /// ripiego per le lingue non tradotte
    static var en: Lang {
        Lang(rawValue: "en") ?? allCases.first
            ?? Lang(rawValue: "en", flag: "🇺🇸", label: "English", currencyCode: "usd", locale: "en-US")
    }
}

enum Loc {
    /// s[chiave][lingua] = testo
    static var s: [String: [String: String]] { loaded.s }
    static var languages: [Lang] { loaded.languages }

    private static let loaded: (languages: [Lang], s: [String: [String: String]]) = {
        guard let dir = Store.dataDir else { return ([], [:]) }
        var langs: [Lang] = []
        var s: [String: [String: String]] = [:]
        for (id, url) in Store.orderedFiles(dir, "i18n", order: "language-order.json") {
            guard let d = try? Data(contentsOf: url),
                  let obj = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] else { continue }
            let meta = obj["_language"] as? [String: Any] ?? [:]
            langs.append(Lang(rawValue: id, flag: meta["flag"] as? String ?? id.uppercased(),
                              label: meta["label"] as? String ?? id,
                              currencyCode: meta["currency"] as? String ?? "eur",
                              locale: meta["locale"] as? String ?? id))
            var mac: [String: String] = [:]
            for (k, v) in obj {
                guard k != "_language", let text = v as? String else { continue }
                if k.hasSuffix(".mac") { mac[String(k.dropLast(".mac".count))] = text }
                else { s[k, default: [:]][id] = text }
            }
            for (k, text) in mac { s[k, default: [:]][id] = text }
        }
        // i testi con segnaposto passano da String(format:): lì un % da solo va scritto %%
        for (k, byLang) in s {
            for (l, text) in byLang where text.contains("%@") { s[k]?[l] = escapePercent(text) }
        }
        return (langs, s)
    }()

    static func escapePercent(_ text: String) -> String {
        let c = Array(text)
        var out = ""
        var i = 0
        while i < c.count {
            if c[i] == "%" {
                if i + 1 < c.count, c[i + 1] == "@" || c[i + 1] == "%" {
                    out.append(c[i]); out.append(c[i + 1]); i += 2; continue
                }
                out += "%%"
            } else {
                out.append(c[i])
            }
            i += 1
        }
        return out
    }
}
