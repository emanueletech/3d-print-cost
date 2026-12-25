import SwiftUI

// MARK: - Contribuire ai dati
// Chi ha contribuito ai file di data/ (campo "contributors") e quali watt delle
// stampanti sono misurati davvero (campo "measured"): servono ai ringraziamenti e
// agli inviti di Nozzy a contribuire. Gli stessi dati letti da app/lib/community.js.

enum Community {
    struct PrinterInfo { var measured: Bool; var contributors: [String] }

    static let repo = "https://github.com/emanueletech/3d-print-cost"
    /// contribuire con una pull request: le sezioni della guida CONTRIBUTING.md, in italiano
    /// per chi usa l'app in italiano (come GUIDE in app/renderer/app.js)
    enum Guide {
        case home, printer, watts, brand, lang
        func url(_ l: Lang) -> URL {
            let it = l.rawValue == "it"
            let section: String
            switch self {
            case .home: section = it ? "-italiano" : "-english"
            case .printer: section = it ? "aggiungi-la-tua-stampante-in-5-minuti" : "add-your-printer-in-5-minutes"
            case .watts: section = it ? "correggere-un-valore-che-cè-già" : "fixing-a-value-thats-already-there"
            case .brand: section = it ? "aggiungere-o-correggere-una-marca-di-filamento" : "add-or-fix-a-filament-brand"
            case .lang: section = it ? "tradurre-lapp" : "translate-the-app"
            }
            var c = URLComponents(string: Community.repo + "/blob/main/CONTRIBUTING.md")!
            c.fragment = section
            return c.url!
        }
    }

    static var printers: [String: PrinterInfo] { loaded.printers }

    /// persone da ringraziare, nell'ordine dei file: (utente GitHub, cosa ha fatto)
    @MainActor static func credits(_ t: (String) -> String) -> [(user: String, what: [String])] {
        var out: [(user: String, what: [String])] = []
        func add(_ users: [String], _ what: String) {
            for u in users {
                if let i = out.firstIndex(where: { $0.user.lowercased() == u.lowercased() }) { out[i].what.append(what) }
                else { out.append((u, [what])) }
            }
        }
        for (name, users) in loaded.printerOrder { add(users, "\(name) (\(t("creditPrinter")))") }
        for (brand, users) in loaded.filaments { add(users, "\(brand) (\(t("creditBrand")))") }
        for l in Lang.allCases { add(loaded.languages[l.rawValue] ?? [], "\(l.label) (\(t("creditLang")))") }
        return out
    }

    private static func users(_ v: Any?) -> [String] {
        ((v as? [Any]) ?? []).compactMap { $0 as? String }.filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
    }

    private static let loaded: (printers: [String: PrinterInfo], printerOrder: [(String, [String])],
                                filaments: [(String, [String])], languages: [String: [String]]) = {
        var printers: [String: PrinterInfo] = [:]
        var order: [(String, [String])] = []
        var filaments: [(String, [String])] = []
        var languages: [String: [String]] = [:]
        guard let dir = Store.dataDir else { return (printers, order, filaments, languages) }
        func json(_ url: URL) -> [String: Any]? {
            guard let d = try? Data(contentsOf: url) else { return nil }
            return (try? JSONSerialization.jsonObject(with: d)) as? [String: Any]
        }
        for (_, url) in Store.orderedFiles(dir, "printers", order: "printer-order.json") {
            guard let o = json(url), let name = o["name"] as? String else { continue }
            let u = users(o["contributors"])
            printers[name] = PrinterInfo(measured: (o["measured"] as? Bool) == true, contributors: u)
            order.append((name, u))
        }
        for (_, url) in Store.orderedFiles(dir, "filaments", order: "filament-order.json") {
            guard let o = json(url), let brand = o["brand"] as? String else { continue }
            filaments.append((brand, users(o["contributors"])))
        }
        for (id, url) in Store.orderedFiles(dir, "i18n", order: "language-order.json") {
            guard let o = json(url) else { continue }
            languages[id] = users((o["_language"] as? [String: Any])?["contributors"])
        }
        return (printers, order, filaments, languages)
    }()
}

/// Nozzy chiede una mano: testo e un pulsante che apre la guida su GitHub
struct NozzyAsk: View {
    var text: String
    var button: String? = nil
    var url: URL? = nil
    var mood: NozzyMood = .wave
    var compact = false
    var body: some View {
        // nelle colonne strette (compact) il pulsante va sotto il testo, così il testo non si schiaccia
        let layout = compact ? AnyLayout(VStackLayout(alignment: .trailing, spacing: 8)) : AnyLayout(HStackLayout(spacing: 12))
        layout {
            HStack(spacing: 12) {
                NozzyView(mood: mood, size: compact ? 38 : 46)
                Text(text).font(.system(size: 12.5)).foregroundStyle(.primary.opacity(0.85))
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            if let button, let url {
                Button { NSWorkspace.shared.open(url) } label: { Label(button, systemImage: "arrow.up.right") }
                    .buttonStyle(.bordered).controlSize(.small)
            }
        }
        .padding(.horizontal, compact ? 12 : 16).padding(.vertical, compact ? 10 : 12)
        .background(RoundedRectangle(cornerRadius: 16).fill(.white.opacity(0.06)))
        .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(.white.opacity(0.22), style: StrokeStyle(lineWidth: 1, dash: [5, 4])))
    }
}

/// i watt della stampante scelta: stimati → Nozzy chiede la misura; misurati → ringrazia
struct WattsAsk: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        let name = m.selectedPrinter?.name ?? ""
        if let c = Community.printers[name] {
            if c.measured {
                let who = c.contributors.map { "@" + $0.replacingOccurrences(of: "-", with: "\u{2011}") }.joined(separator: ", ")
                NozzyAsk(text: who.isEmpty ? String(format: m.t("measuredOk"), name) : String(format: m.t("measuredBy"), name, who),
                         mood: .happy, compact: true)
            } else {
                NozzyAsk(text: String(format: m.t("askMeasure"), name), button: m.t("btnMeasure"),
                         url: Community.Guide.watts.url(m.lang), compact: true)
            }
        } else {
            NozzyAsk(text: m.t("askCustom"), button: m.t("btnAdd"), url: Community.Guide.printer.url(m.lang), compact: true)
        }
    }
}

/// ringraziamenti: chi ha aggiunto stampanti, marche di filamento e traduzioni
struct CreditsCard: View {
    @EnvironmentObject var m: AppModel
    var body: some View {
        let people = Community.credits(m.t)
        GlassCard {
            VStack(alignment: .leading, spacing: 10) {
                Label(m.t("creditsTitle"), systemImage: "heart.fill").font(.system(size: 12, weight: .semibold)).foregroundStyle(.secondary)
                if people.isEmpty {
                    Text(m.t("creditsEmpty")).font(.system(size: 12)).foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                } else {
                    ForEach(people, id: \.user) { p in
                        Button {
                            if let u = URL(string: "https://github.com/" + p.user) { NSWorkspace.shared.open(u) }
                        } label: {
                            HStack(alignment: .firstTextBaseline, spacing: 8) {
                                Text("@" + p.user).font(.system(size: 12.5, weight: .semibold))
                                Text(p.what.joined(separator: " · ")).font(.system(size: 11.5)).foregroundStyle(.secondary)
                                Spacer(minLength: 0)
                            }
                            .padding(.horizontal, 10).padding(.vertical, 7)
                            .background(RoundedRectangle(cornerRadius: 10).fill(.white.opacity(0.05)))
                        }.buttonStyle(.plain)
                    }
                }
                Button { NSWorkspace.shared.open(Community.Guide.home.url(m.lang)) } label: { Label(m.t("creditsHow"), systemImage: "arrow.up.right") }
                    .buttonStyle(.bordered).controlSize(.small)
            }.frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
