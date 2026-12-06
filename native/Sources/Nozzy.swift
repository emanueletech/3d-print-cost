import SwiftUI

// MARK: - Nozzy, la mascotte
//
// Un ugello di stampante con la faccia: lo stesso disegno di app/renderer/nozzy.js,
// in un riquadro di 200×200 punti scalato alla dimensione richiesta.
//   idle     sorride e sbatte le palpebre (schermate vuote)
//   wave     fa l'occhiolino e saluta dondolando (sblocco, panoramica vuota)
//   excited  occhi grandi e bocca aperta (file trascinato sulla finestra)
//   work     guarda in basso ed estrude filamento (slicing in corso)
//   happy    occhi chiusi dalla gioia e saltella (costo pronto)
//   sad      occhi bassi e una lacrima (errori)

enum NozzyMood { case idle, wave, excited, work, happy, sad }

/// Un momento in cui Nozzy sale in primo piano: umore, frase e riga piccola sotto
struct NozzyStage: Equatable, Identifiable {
    let id = UUID()
    var mood: NozzyMood
    var title: String
    var sub: String = ""
}

struct NozzyView: View {
    var mood: NozzyMood = .idle
    var size: CGFloat = 96
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30.0, paused: reduceMotion)) { tl in
            Canvas { ctx, sz in
                let t = reduceMotion ? 0 : tl.date.timeIntervalSinceReferenceDate
                ctx.scaleBy(x: sz.width / 200, y: sz.height / 200)
                NozzyArt.draw(&ctx, mood: mood, t: t)
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

enum NozzyArt {
    static let ink = Color(hex: "2a2450")

    /// onda tra 0 e 1 con periodo `p` secondi
    static func wave(_ t: Double, _ p: Double) -> Double { 0.5 - 0.5 * cos(2 * .pi * t / p) }

    static func curve(_ a: CGPoint, _ c1: CGPoint, _ c2: CGPoint, _ b: CGPoint) -> Path {
        var p = Path(); p.move(to: a); p.addCurve(to: b, control1: c1, control2: c2); return p
    }
    static func quad(_ a: CGPoint, _ c: CGPoint, _ b: CGPoint) -> Path {
        var p = Path(); p.move(to: a); p.addQuadCurve(to: b, control: c); return p
    }
    static func pt(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }

    static func sparkle(_ cx: CGFloat, _ cy: CGFloat, _ r: CGFloat) -> Path {
        var p = Path()
        p.move(to: pt(cx, cy - r))
        p.addLine(to: pt(cx + r * 0.3, cy - r * 0.3)); p.addLine(to: pt(cx + r, cy))
        p.addLine(to: pt(cx + r * 0.3, cy + r * 0.3)); p.addLine(to: pt(cx, cy + r))
        p.addLine(to: pt(cx - r * 0.3, cy + r * 0.3)); p.addLine(to: pt(cx - r, cy))
        p.addLine(to: pt(cx - r * 0.3, cy - r * 0.3)); p.closeSubpath()
        return p
    }

    static func draw(_ ctx: inout GraphicsContext, mood: NozzyMood, t: Double) {
        // movimento del corpo
        var dx = 0.0, dy = 0.0
        switch mood {
        case .idle, .wave: dy = -4 * wave(t, 3.2)
        case .excited: dy = -10 * max(0, sin(2 * .pi * t / 0.7))
        case .happy: dy = -10 * max(0, sin(2 * .pi * t / 1.1))
        case .work: dx = 1.5 * sin(2 * .pi * t / 0.35)
        case .sad: dy = 3 * wave(t, 4)
        }
        var g = ctx
        g.translateBy(x: dx, y: dy)
        if mood == .wave {
            // saluta dondolando sulla punta dell'ugello
            let a = -7 + 14 * wave(t, 1.6)
            g.translateBy(x: 100, y: 152); g.rotate(by: .degrees(a)); g.translateBy(x: -100, y: -152)
        }

        // filamento: esce da dentro l'ugello, quindi va disegnato prima (dietro all'ottone)
        if mood == .work {
            let flow = (t / 0.5).truncatingRemainder(dividingBy: 1) * 13
            var f = Path(); f.move(to: pt(100, 144)); f.addLine(to: pt(100, 198))
            g.stroke(f, with: .linearGradient(
                Gradient(colors: [Color(hex: "5fd0ff"), Color(hex: "ff6fa8"), Color(hex: "ffb84d")]),
                startPoint: pt(0, 144), endPoint: pt(0, 198)),
                style: StrokeStyle(lineWidth: 7, lineCap: .butt, dash: [7, 6], dashPhase: -flow))
        }

        // ugello in ottone
        let brass = GraphicsContext.Shading.linearGradient(
            Gradient(stops: [.init(color: Color(hex: "c98a2c"), location: 0),
                             .init(color: Color(hex: "ffe09a"), location: 0.4),
                             .init(color: Color(hex: "b57a22"), location: 1)]),
            startPoint: pt(84, 0), endPoint: pt(116, 0))
        g.fill(Path(roundedRect: CGRect(x: 84, y: 129, width: 32, height: 10), cornerRadius: 3), with: brass)
        var cone = Path()
        cone.move(to: pt(86, 137)); cone.addLine(to: pt(114, 137)); cone.addLine(to: pt(105, 152)); cone.addLine(to: pt(95, 152))
        cone.closeSubpath()
        g.fill(cone, with: brass)

        // corpo
        let body = Path(roundedRect: CGRect(x: 36, y: 24, width: 128, height: 108), cornerRadius: 34)
        g.fill(body, with: .linearGradient(
            Gradient(stops: [.init(color: .white, location: 0),
                             .init(color: Color(hex: "e8e4f8"), location: 0.7),
                             .init(color: Color(hex: "cbc4ec"), location: 1)]),
            startPoint: pt(0, 24), endPoint: pt(0, 132)))
        g.fill(body, with: .radialGradient(
            Gradient(colors: [.white.opacity(0.95), .white.opacity(0)]),
            center: pt(74, 46), startRadius: 0, endRadius: 70))
        g.fill(Path(roundedRect: CGRect(x: 78, y: 31, width: 44, height: 6), cornerRadius: 3), with: .color(Color(hex: "d4cdef")))
        let cheek = Color(hex: "ff8fb8").opacity(0.55)
        g.fill(Path(ellipseIn: CGRect(x: 50, y: 91, width: 20, height: 12)), with: .color(cheek))
        g.fill(Path(ellipseIn: CGRect(x: 130, y: 91, width: 20, height: 12)), with: .color(cheek))

        // occhi (sbattono le palpebre ogni 4,5 s)
        let phase = (t / 4.5).truncatingRemainder(dividingBy: 1)
        let blink: CGFloat = (phase > 0.92 && phase < 0.98) ? 0.1 : 1
        func eyes(cy: CGFloat, rx: CGFloat, ry: CGFloat, hl: CGFloat, hlDX: CGFloat, hlDY: CGFloat,
                  only: [CGFloat] = [78, 122]) {
            var e = g
            e.translateBy(x: 0, y: cy); e.scaleBy(x: 1, y: blink); e.translateBy(x: 0, y: -cy)
            for cx in only {
                let rect = CGRect(x: cx - rx, y: cy - ry, width: rx * 2, height: ry * 2)
                e.fill(Path(ellipseIn: rect), with: .radialGradient(
                    Gradient(colors: [Color(hex: "3b3466"), Color(hex: "151229")]),
                    center: pt(cx - rx * 0.2, cy - ry * 0.3), startRadius: 0, endRadius: ry * 1.4))
                e.fill(Path(ellipseIn: CGRect(x: cx + hlDX - hl, y: cy + hlDY - hl, width: hl * 2, height: hl * 2)), with: .color(.white))
            }
        }
        switch mood {
        case .idle: eyes(cy: 74, rx: 11, ry: 14, hl: 4.2, hlDX: -4, hlDY: -6)
        case .wave:
            // occhiolino: sinistro chiuso, destro aperto
            g.stroke(quad(pt(68, 76), pt(78, 66), pt(88, 76)), with: .color(ink),
                     style: StrokeStyle(lineWidth: 5, lineCap: .round))
            eyes(cy: 74, rx: 11, ry: 14, hl: 4.2, hlDX: -4, hlDY: -6, only: [122])
        case .excited: eyes(cy: 72, rx: 13, ry: 16.5, hl: 5.2, hlDX: -5, hlDY: -7)
        case .work: eyes(cy: 78, rx: 11, ry: 12, hl: 3.6, hlDX: -2, hlDY: 3)
        case .sad:
            eyes(cy: 79, rx: 10, ry: 12, hl: 3.6, hlDX: -3, hlDY: -4)
            let brow = StrokeStyle(lineWidth: 4, lineCap: .round)
            var b = Path(); b.move(to: pt(66, 62)); b.addLine(to: pt(86, 58))
            b.move(to: pt(114, 58)); b.addLine(to: pt(134, 62))
            g.stroke(b, with: .color(Color(hex: "9d94c7")), style: brow)
        case .happy:
            let lid = StrokeStyle(lineWidth: 5, lineCap: .round)
            g.stroke(quad(pt(68, 77), pt(78, 64), pt(88, 77)), with: .color(ink), style: lid)
            g.stroke(quad(pt(112, 77), pt(122, 64), pt(132, 77)), with: .color(ink), style: lid)
        }

        // bocca
        let lip = StrokeStyle(lineWidth: 4.5, lineCap: .round)
        switch mood {
        case .idle:
            g.stroke(quad(pt(90, 100), pt(100, 110), pt(110, 100)), with: .color(ink), style: lip)
        case .sad:
            g.stroke(quad(pt(90, 108), pt(100, 99), pt(110, 108)), with: .color(ink), style: lip)
        case .work:
            g.fill(Path(ellipseIn: CGRect(x: 95, y: 98.5, width: 10, height: 11)), with: .color(ink))
        case .excited, .happy, .wave:
            var m = Path()
            m.move(to: pt(87, 97)); m.addQuadCurve(to: pt(113, 97), control: pt(100, 101))
            m.addQuadCurve(to: pt(100, 115), control: pt(112, 115))
            m.addQuadCurve(to: pt(87, 97), control: pt(88, 115))
            m.closeSubpath()
            g.fill(m, with: .color(ink))
            if mood != .happy {
                g.fill(Path(ellipseIn: CGRect(x: 93, y: 106, width: 14, height: 8)), with: .color(Color(hex: "ff7aa8")))
            }
        }

        // effetti
        switch mood {
        case .happy:
            let k = 0.75 + 0.25 * cos(2 * .pi * t / 1.2)
            g.fill(sparkle(30, 34, 11 * k), with: .color(Color(hex: "ffd86b")))
            g.fill(sparkle(170, 26, 8.5 * k), with: .color(Color(hex: "ffd86b")))
        case .excited:
            let k = 0.75 + 0.25 * cos(2 * .pi * t / 1.2)
            g.fill(sparkle(176, 38, 8.5 * k), with: .color(.white))
        case .sad:
            let p = (t / 2.2).truncatingRemainder(dividingBy: 1)
            var d = g
            d.opacity = p < 0.2 ? p / 0.2 : 1 - (p - 0.2) / 0.8
            d.translateBy(x: 0, y: 26 * p)
            var tear = Path()
            tear.move(to: pt(134, 88)); tear.addQuadCurve(to: pt(134, 102), control: pt(140, 98))
            tear.addQuadCurve(to: pt(134, 88), control: pt(128, 98))
            d.fill(tear, with: .color(Color(hex: "7cc8ff")))
        case .idle, .wave, .work:
            break
        }
    }
}

// MARK: - Logo

/// Logo di Costo Stampa 3D, lo stesso di app/renderer/logo.js (docs/logo):
/// Nozzy, il filamento che esce dall'ugello e diventa la scritta "3D" a strati,
/// come un pezzo stampato. Niente parole né valuta: vale per tutte le lingue.
struct LogoMark: View {
    var width: CGFloat = 170
    /// riquadro del disegno nelle coordinate dell'SVG (viewBox)
    static let box = CGRect(x: 45, y: 26, width: 578, height: 251)
    static let K: CGFloat = 1.72, LX: CGFloat = 262, LY: CGFloat = 58

    var body: some View {
        Canvas { ctx, sz in
            let s = sz.width / Self.box.width
            ctx.scaleBy(x: s, y: s)
            ctx.translateBy(x: -Self.box.minX, y: -Self.box.minY)
            Self.draw(&ctx)
        }
        .frame(width: width, height: width * Self.box.height / Self.box.width)
        .accessibilityHidden(true)
    }

    /// "3D" come tracciato (non un font), già in posizione e in scala
    static var letters: Path {
        func pt(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y) }
        var p = Path()
        p.move(to: pt(8, 22))                                                    // 3
        p.addCurve(to: pt(40, 0), control1: pt(12, 4), control2: pt(30, 0))
        p.addCurve(to: pt(70, 26), control1: pt(58, 0), control2: pt(70, 10))
        p.addCurve(to: pt(30, 50), control1: pt(70, 42), control2: pt(56, 50))
        p.addCurve(to: pt(72, 76), control1: pt(58, 50), control2: pt(72, 60))
        p.addCurve(to: pt(40, 104), control1: pt(72, 94), control2: pt(58, 104))
        p.addCurve(to: pt(6, 84), control1: pt(26, 104), control2: pt(12, 98))
        p.move(to: pt(118, 104))                                                 // D
        p.addLine(to: pt(118, 0))
        p.addLine(to: pt(140, 0))
        p.addCurve(to: pt(188, 52), control1: pt(170, 0), control2: pt(188, 22))
        p.addCurve(to: pt(140, 104), control1: pt(188, 82), control2: pt(170, 104))
        p.closeSubpath()
        return p.applying(CGAffineTransform(translationX: LX, y: LY).scaledBy(x: K, y: K))
    }

    static func draw(_ ctx: inout GraphicsContext) {
        let style = StrokeStyle(lineWidth: 30 * K, lineCap: .round, lineJoin: .round)
        let filament = GraphicsContext.Shading.linearGradient(
            Gradient(colors: [Color(hex: "5fd0ff"), Color(hex: "ff6fa8"), Color(hex: "ffb84d")]),
            startPoint: CGPoint(x: 236, y: 0), endPoint: CGPoint(x: 620, y: 0))
        let l = letters
        // spessore: la stessa scritta, spostata e scura, dà profondità
        ctx.stroke(l.applying(CGAffineTransform(translationX: 3 * K, y: 4.6 * K)),
                   with: .color(Color(hex: "3a2f9e").opacity(0.32)), style: style)
        // il filamento esce dall'ugello e diventa la scritta
        var fil = Path()
        fil.move(to: CGPoint(x: 148, y: 206))
        fil.addCurve(to: CGPoint(x: LX + 6 * K, y: LY + 84 * K + 2),
                     control1: CGPoint(x: 148, y: 262), control2: CGPoint(x: 236, y: 262))
        ctx.stroke(fil, with: filament, style: StrokeStyle(lineWidth: 8.7 * K, lineCap: .round))
        ctx.stroke(l, with: filament, style: style)
        // righe degli strati, come in un pezzo stampato
        var layers = ctx
        layers.clip(to: l.strokedPath(style))
        var y = LY - 20 * K
        while y < LY + 130 * K {
            layers.fill(Path(CGRect(x: LX - 20 * K, y: y, width: 230 * K, height: 1.05 * K)),
                        with: .color(.black.opacity(0.14)))
            y += 4 * K
        }
        // Nozzy felice, fermo
        var nozzy = ctx
        nozzy.translateBy(x: 28, y: 24)
        nozzy.scaleBy(x: 240 / 200, y: 240 / 200)
        NozzyArt.draw(&nozzy, mood: .happy, t: 0)
    }
}
