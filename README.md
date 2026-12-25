<div align="center">

<img src="docs/logo/logo-costo-stampa-3d.svg" alt="Costo Stampa 3D · 3D Print Cost" width="420">

# Costo Stampa 3D · 3D Print Cost

**Quanto costa davvero la tua stampa 3D?** Tempo, filamento per colore, corrente e costo reale dai file `.3mf` già slicati.<br>
*What does your 3D print really cost? Time, filament per color, electricity and real cost from already-sliced `.3mf` files.*

[![Ultima versione](https://img.shields.io/github/v/release/emanueletech/3d-print-cost?label=versione%20%2F%20version&color=4aa3ff)](https://github.com/emanueletech/3d-print-cost/releases/latest)
[![Download](https://img.shields.io/github/downloads/emanueletech/3d-print-cost/total?label=download&color=43d17a)](https://github.com/emanueletech/3d-print-cost/releases)
[![Stelle](https://img.shields.io/github/stars/emanueletech/3d-print-cost?label=stelle%20%2F%20stars&color=ffb347)](https://github.com/emanueletech/3d-print-cost/stargazers)
[![Lingue](https://img.shields.io/badge/lingue%20%2F%20languages-IT%20·%20EN%20·%20ES%20·%20FR%20·%20DE-9b7bff)](data/i18n)
[![Contributi benvenuti](https://img.shields.io/badge/contributi%20%2F%20contributions-benvenuti%20%2F%20welcome-ff6fa8)](CONTRIBUTING.md)

[![Windows](https://img.shields.io/badge/Windows-download-0078D6?style=for-the-badge&logo=data:image/svg%2bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0id2hpdGUiPjxwYXRoIGQ9Ik0wIDBoMTEuNHYxMS40SDB6TTEyLjYgMEgyNHYxMS40SDEyLjZ6TTAgMTIuNmgxMS40VjI0SDB6TTEyLjYgMTIuNkgyNFYyNEgxMi42eiIvPjwvc3ZnPg==)](https://github.com/emanueletech/3d-print-cost/releases/latest)
[![macOS](https://img.shields.io/badge/macOS-download-1f1f1f?style=for-the-badge&logo=apple&logoColor=white)](https://github.com/emanueletech/3d-print-cost/releases/latest)
[![Linux](https://img.shields.io/badge/Linux-download-e95420?style=for-the-badge&logo=linux&logoColor=white)](https://github.com/emanueletech/3d-print-cost/releases/latest)
[![Sito](https://img.shields.io/badge/sito%20%2F%20website-apri%20%2F%20open-555?style=for-the-badge&logo=googlechrome&logoColor=white)](https://emanueletech.github.io/3d-print-cost/)

[Funzioni / Features](#-cosa-fa--what-it-does) · [Nozzy](#-ti-presento-nozzy--meet-nozzy) · [Installazione / Install](#-installazione--install) · [Contribuire / Contributing](#-contribuire--contributing) · [Trasparenza / Transparency](#-trasparenza--transparency) · [Licenza / License](#-licenza--license)

<br>

<img src="docs/screenshots/panoramica.jpg" alt="Panoramica di un progetto: tempo di stampa, materiale, costo reale, bobine, corrente e piatti" width="860"><br>
<sub>Screenshot dell'app per Windows e Linux · <i>Windows and Linux app screenshots</i></sub>

</div>

## ✨ Cosa fa / What it does

| | 🇮🇹 Italiano | 🇺🇸 English |
|:-:|---|---|
| 📂 | Trascina uno o più `.3mf` slicati (Bambu Studio / OrcaSlicer) | Drop one or more sliced `.3mf` files (Bambu Studio / OrcaSlicer) |
| 🖨️ | Scegli la stampante: la potenza media si compila da sola | Pick your printer: the average wattage fills itself in |
| 🧵 | Grammi per colore, bobine da comprare con gli sconti Bambu | Grams per color, spools to buy with Bambu discounts |
| 📦 | Magazzino: la scorta cala con le stampe salvate e Nozzy avvisa se non basta | Spool stock: it goes down as you log prints, and Nozzy warns when it runs short |
| 💶 | Costo reale: materiale, energia, usura, avvii e quota fallimenti | Real cost: material, energy, wear, startups and failure allowance |
| ⇄ | Confronta lo stesso progetto su un'altra stampante | Compare the same project on another printer |
| 📒 | Storico dei costi con totali mensili ed export CSV | Cost history with monthly totals and CSV export |
| 🧾 | Preventivo per il cliente in PDF: logo, margine, manodopera, pezzi con sconto, spedizione e IVA | Customer quote as a PDF: logo, margin, labor, quantity discount, shipping and VAT |
| 🌍 | Italiano, English, Español, Français, Deutsch | Italian, English, Spanish, French, German |

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/colors-spools.jpg" alt="Colors and spools: grams, cost used and spools to buy for each color"></td>
    <td width="50%"><img src="docs/screenshots/preventivo.jpg" alt="Preventivo: anteprima del documento per il cliente con prezzo finale"></td>
  </tr>
  <tr>
    <td align="center"><sub>Colori & Bobine · <i>Colors & Spools</i></sub></td>
    <td align="center"><sub>Preventivo · <i>Customer quote</i></sub></td>
  </tr>
</table>

## 🐣 Ti presento Nozzy / Meet Nozzy

<div align="center">

<img src="docs/nozzy/nozzy-moods.svg" alt="Nozzy, la mascotte: saluta, si emoziona, lavora, festeggia, si rattrista" width="760">

</div>

| | 🇮🇹 Italiano | 🇺🇸 English |
|:-:|---|---|
| 👋 | **Saluta** con un occhiolino quando apri l'app senza file | **Waves** with a wink when the app has no files yet |
| 🤩 | **Si emoziona** quando trascini un file nella finestra | **Gets excited** when you drag a file onto the window |
| 🖨️ | **Lavora** in primo piano durante lo slicing, col filamento che scorre | **Works** front and center while slicing, filament flowing |
| 🎉 | **Festeggia** quando il costo reale è pronto | **Celebrates** when the real cost is ready |
| 😢 | **Si rattrista** se qualcosa va storto e ti dice cosa | **Gets sad** when something goes wrong and tells you what |

<div align="center">
<img src="docs/screenshots/nozzy-costo.jpg" alt="Nozzy festeggia in primo piano il costo reale del progetto, con l'app sfocata dietro" width="640"><br>
<sub>Costo pronto: Nozzy sale in primo piano · <i>Cost ready: Nozzy steps into the spotlight</i></sub>
</div>

## 📥 Installazione / Install

Tutti i pacchetti sono nella pagina **[Releases](https://github.com/emanueletech/3d-print-cost/releases/latest)**. Clicca il tuo sistema per i passaggi.<br>
*Every package is on the **[Releases](https://github.com/emanueletech/3d-print-cost/releases/latest)** page. Click your system for the steps.*

<details>
<summary><b>🪟 Windows</b> — <code>3D-Print-Cost-Setup-&lt;versione&gt;.exe</code></summary>

<br>

**IT**

1. Scarica `3D-Print-Cost-Setup-<versione>.exe` dalla pagina **Releases** (oppure dagli artefatti dell'azione *Pacchetti Windows, macOS e Linux*).
2. Avvialo. Windows mostra **"Windows ha protetto il PC"** perché l'app non ha una firma digitale a pagamento: clicca **Ulteriori informazioni → Esegui comunque**. È la stessa cosa del `xattr -dr com.apple.quarantine` su Mac.
3. Scegli se installare solo per te (predefinito, nessuna richiesta di amministratore) o per tutti gli utenti.
4. Esiste anche `3D-Print-Cost-Portable-<versione>.exe`: file unico, nessuna installazione, si può tenere su una chiavetta.

Requisiti: Windows 10 o 11 (64 bit). Su Windows ARM gira in emulazione x64.
**Bambu Studio è opzionale**: i `.3mf` già slicati funzionano da soli; serve solo per slicare dall'app o per importare gli STEP. Se è installato in un percorso insolito, indicalo da *Costi & Setup → Slicer*.

**EN**

1. Download `3D-Print-Cost-Setup-<version>.exe` from **Releases** (or from the *Pacchetti Windows, macOS e Linux* action artifacts).
2. Run it. Windows shows **"Windows protected your PC"** because the app has no paid code-signing certificate: click **More info → Run anyway**. Same idea as `xattr -dr com.apple.quarantine` on Mac.
3. Choose a per-user install (default, no admin prompt) or all-users.
4. A `3D-Print-Cost-Portable-<version>.exe` is also built: single file, no install, USB-stick friendly.

Requirements: Windows 10 or 11 (64-bit); runs under x64 emulation on Windows ARM.
**Bambu Studio is optional**: already-sliced `.3mf` work on their own; it is only needed to slice from the app or to import STEP files. If it lives in an unusual folder, point to it in *Costs & Setup → Slicer*.

</details>

<details>
<summary><b>🍎 macOS</b> — <code>3D-Print-Cost.dmg</code> · macOS 26, Apple Silicon</summary>

<br>

**IT**

1. Scarica `3D-Print-Cost.dmg` dalla pagina **Releases**.
2. Aprilo e trascina l'app nella cartella **Applicazioni**.
3. Al primo avvio macOS dice che l'app "non può essere aperta" perché non è firmata con un certificato a pagamento. Rimedio: tasto destro sull'app → **Apri** → **Apri**. In alternativa, da Terminale:

```bash
xattr -dr com.apple.quarantine "/Applications/3D Print Cost.app"
```

Requisiti: **macOS 26 o successivo** su **Apple Silicon** (l'app è compilata per `arm64`; i Mac Intel non sono supportati).

**EN**

1. Download `3D-Print-Cost.dmg` from the **Releases** page.
2. Open it and drag the app into **Applications**.
3. On first launch macOS says the app "cannot be opened" because it is not signed with a paid certificate. Fix: right-click the app → **Open** → **Open**, or from Terminal:

```bash
xattr -dr com.apple.quarantine "/Applications/3D Print Cost.app"
```

Requirements: **macOS 26 or later** on **Apple Silicon** (the app is built for `arm64`; Intel Macs are not supported).

</details>

<details>
<summary><b>🐧 Linux</b> — <code>.AppImage</code> · <code>.deb</code></summary>

<br>

**IT**

1. Scarica dalla pagina **Releases**: `3D-Print-Cost-<versione>.AppImage` (qualsiasi distribuzione) oppure `3D-Print-Cost-<versione>.deb` (Debian/Ubuntu).
2. AppImage: rendilo eseguibile e avvialo — `chmod +x 3D-Print-Cost-*.AppImage && ./3D-Print-Cost-*.AppImage`
3. Deb: `sudo dpkg -i 3D-Print-Cost-*.deb` (o doppio click nel gestore pacchetti).

**Bambu Studio è opzionale** anche qui: i `.3mf` già slicati funzionano da soli. Se è installato in un percorso insolito (es. AppImage), indicalo da *Costi & Setup → Slicer*.

**EN**

1. Download from the **Releases** page: `3D-Print-Cost-<version>.AppImage` (any distro) or `3D-Print-Cost-<version>.deb` (Debian/Ubuntu).
2. AppImage: make it executable and run it — `chmod +x 3D-Print-Cost-*.AppImage && ./3D-Print-Cost-*.AppImage`
3. Deb: `sudo dpkg -i 3D-Print-Cost-*.deb` (or double-click in your package manager).

**Bambu Studio is optional** here too: already-sliced `.3mf` work on their own. If it lives in an unusual place (e.g. an AppImage), point to it in *Costs & Setup → Slicer*.

</details>

## 🤝 Contribuire / Contributing

**IT** — Non serve saper programmare: puoi aggiungere la tua stampante (o correggerne i watt con una misura vera), una marca di filamento o una traduzione dal browser, senza git. La guida è in [CONTRIBUTING.md](CONTRIBUTING.md#-italiano); per bug, filamenti e lingue ci sono i [modelli di issue](https://github.com/emanueletech/3d-print-cost/issues/new/choose).

**EN** — No programming needed: you can add your printer (or fix its wattage with a real measurement), a filament brand or a translation from your browser, without git. The guide is in [CONTRIBUTING.md](CONTRIBUTING.md#add-your-printer-in-5-minutes); for bugs, filaments and languages there are [issue templates](https://github.com/emanueletech/3d-print-cost/issues/new/choose).

| 🖨️ Stampante / Printer | 🧵 Filamento / Filament | 🌍 Lingua / Language |
|---|---|---|
| [`data/printers/`](data/printers) | [`data/filaments/`](data/filaments) | [`data/i18n/`](data/i18n) |
| [Guida / Guide](CONTRIBUTING.md#add-your-printer-in-5-minutes) | [Guida / Guide](CONTRIBUTING.md#add-or-fix-a-filament-brand) | [Guida / Guide](CONTRIBUTING.md#translate-the-app) |

**IT** — I watt di quasi tutte le stampanti sono ancora **stime**: se hai una presa smart, misura la tua durante una stampa e [mandami il valore](https://github.com/emanueletech/3d-print-cost/issues/new?template=new-printer.yml). Chi contribuisce compare con il suo nome nella scheda **Grazie a** dell'app (Costi & Setup).

**EN** — The watts of almost every printer are still **estimates**: if you have a smart plug, measure yours during a print and [send me the value](https://github.com/emanueletech/3d-print-cost/issues/new?template=new-printer.yml). Contributors appear by name in the app's **Thanks to** card (Costs & Setup).

<!-- contributors:start -->
<a href="https://github.com/emanueletech"><img src="https://github.com/emanueletech.png?size=128" width="64" height="64" alt="@emanueletech" title="@emanueletech"></a>
<a href="https://github.com/anushkasingh-commits"><img src="https://github.com/anushkasingh-commits.png?size=128" width="64" height="64" alt="@anushkasingh-commits" title="@anushkasingh-commits"></a>
<a href="https://github.com/clmagnani86"><img src="https://github.com/clmagnani86.png?size=128" width="64" height="64" alt="@clmagnani86" title="@clmagnani86"></a>
<a href="https://github.com/lb1192176991-lab"><img src="https://github.com/lb1192176991-lab.png?size=128" width="64" height="64" alt="@lb1192176991-lab" title="@lb1192176991-lab"></a>
<!-- contributors:end -->

## 📐 Come calcola / How it calculates

- I tempi e i grammi vengono letti dal 3mf slicato (`Metadata/slice_info.config`): l'app non slica da sola, chiede a Bambu Studio.
- La potenza media per stampante è indicativa: misurala con una presa smart per la massima precisione.
- Il costo reale somma materiale consumato (€/kg del materiale abbinato al colore), energia, usura macchina, avvii e quota fallimenti.

*Print times and grams are read from the sliced 3mf (`Metadata/slice_info.config`): the app does not slice by itself, it asks Bambu Studio. Per-printer average wattage is indicative: measure with a smart plug for best accuracy. The real cost adds up used material (€/kg of the material matched to each color), energy, machine wear, startups and a failure allowance.*

## 🛠️ Sviluppo / Development

<details>
<summary><b>Costruire le app / Build the apps</b></summary>

<br>

**Windows** — Da GitHub, senza un PC Windows: **Actions → Pacchetti Windows, macOS e Linux → Run workflow**; i pacchetti finiscono fra gli artefatti. Con un tag `v*` vengono anche allegati alla release. *From GitHub, no Windows PC needed: same workflow, packages end up in the artifacts.*

```bash
cd app
npm install
npm start        # avvia l'app in sviluppo / run in development
npm test         # test di zip, parsing 3mf, remap, codice Pro, mesh, dati
npm run dist:win # crea dist/3D-Print-Cost-Setup-<versione>.exe + versione portatile
```

**macOS**

```bash
bash native/build.sh     # compila 3D Print Cost.app
bash native/make-dmg.sh  # crea il .dmg distribuibile
```

**Linux**

```bash
cd app && npm install && npm run dist:linux   # crea dist/*.AppImage e dist/*.deb
```

L'app desktop non richiede né `unzip` né Python: legge e riscrive i `.3mf` in JavaScript, quindi funziona su Windows senza installare nulla. *The desktop app needs neither `unzip` nor Python: it reads and rewrites `.3mf` files in JavaScript.*

</details>

<details>
<summary><b>Struttura / Layout</b></summary>

<br>

- `index.html` — pagina di presentazione con i download ([emanueletech.github.io/3d-print-cost](https://emanueletech.github.io/3d-print-cost/))
- `app/` — app desktop Electron (Windows, e utilizzabile anche su macOS/Linux)
  - `lib/` — lettura zip/3mf, rimappaggio griglia, slicing, database, codice Pro, dati e lingue
  - `renderer/` — interfaccia e vista 3D WebGL
  - `test/` — test eseguibili con `npm test`
- `native/` — app nativa macOS (SwiftUI) e script `.dmg`
- `data/` — dati letti da entrambe le app, modificabili senza toccare il codice / data read by both apps, editable without touching the code
  - `printers/` — stampanti predefinite, un file JSON ciascuna / built-in printers, one JSON file each
  - `filaments/` — preset dei materiali, un file per marca / material presets, one file per brand
  - `i18n/` — testi dell'interfaccia, un file per lingua (IT/EN/ES/FR/DE) / interface texts, one file per language
- `scripts/validate-data.js` — controllo dei file in `data/` (gira in `npm test` e su ogni pull request)
- `docs/` — roadmap e screenshot
- `.github/workflows/` — costruzione automatica dei pacchetti (Windows, macOS, Linux) e controlli delle pull request

</details>

## 🔍 Trasparenza / Transparency

**IT**

- **Link Amazon affiliati.** I pulsanti carrello 🛒 accanto ai materiali e quelli delle offerte sui filamenti aprono una ricerca su amazon.it con il codice affiliato dell'autore (`tag=emanueleesp-21`), incorporato nell'app. Per te il prezzo non cambia; se compri, Amazon riconosce all'autore una piccola commissione. L'app non apre niente da sola: il link parte solo se premi uno di quei pulsanti. Per non usarlo basta non premerli, oppure togliere `&tag=emanueleesp-21` dall'indirizzo nel browser prima di comprare.
- **Versione Pro.** L'app è completa e gratuita. I preventivi in PDF portano una filigrana tenue con il logo e la riga «Generato con 3D Print Cost»; chi vuole toglierle compra la versione Pro, una volta sola: con Telegram Stars nel bot, oppure con la carta su Polar, senza bisogno di Telegram. Il bot manda un codice firmato che l'app verifica da sola, senza connessione, con una chiave pubblica (`app/lib/pro.js`, `native/Sources/Store.swift`). Chi paga con la carta riceve una chiave di licenza e la incolla nell'app: solo in quel caso l'app contatta Polar, per attivarla e poi per ricontrollarla all'avvio, inviando la chiave e il nome del sistema operativo e nient'altro (`app/lib/license.js`). Chi ha contribuito con dei dati ha la Pro in regalo: accede con GitHub dalla scheda del preventivo, senza dare alcun permesso, e l'app controlla che il suo nome utente sia nell'elenco dei contributori ([`pro/contributors.json`](pro/contributors.json), generato dai crediti in `data/`); solo in quel caso l'app contatta GitHub, all'accesso e poi all'avvio (`app/lib/github.js`). La licenza non consente di togliere filigrana e marchio in altro modo ([LICENSE.md](LICENSE.md), punto 4).
- **Aggiornamenti.** All'avvio l'app controlla su GitHub se c'è una versione nuova. Con l'installer Windows, l'AppImage e il `.deb` la scarica da sola dalla pagina [Releases](https://github.com/emanueletech/3d-print-cost/releases) di questo repository e la installa quando chiudi l'app, oppure subito con «Riavvia e aggiorna»; col `.deb` il sistema chiede la password. La versione portatile di Windows e l'app macOS mostrano solo un avviso con il link per scaricarla. Non vengono inviati dati tuoi: è una normale richiesta a GitHub.

**EN**

- **Amazon affiliate links.** The cart buttons 🛒 next to materials and the filament-deal buttons open an amazon.it search carrying the author's affiliate code (`tag=emanueleesp-21`), built into the app. Your price doesn't change; if you buy, Amazon pays the author a small commission. The app never opens anything on its own: the link only opens when you press one of those buttons. To avoid it, don't press them, or remove `&tag=emanueleesp-21` from the address in your browser before buying.
- **Pro version.** The app is complete and free. PDF quotes carry a faint logo watermark and a “Made with 3D Print Cost” line; to remove them you buy the Pro version, once: with Telegram Stars in the bot, or by card on Polar, no Telegram needed. The bot sends a signed code that the app checks by itself, offline, with a public key (`app/lib/pro.js`, `native/Sources/Store.swift`). Card buyers get a license key and paste it into the app: only in that case does the app contact Polar, to activate it and then to check it again at startup, sending the key and the operating system name and nothing else (`app/lib/license.js`). People who contributed data get Pro as a gift: they sign in with GitHub from the quote card, granting no permissions, and the app checks that their username is in the contributors list ([`pro/contributors.json`](pro/contributors.json), built from the credits in `data/`); only in that case does the app contact GitHub, at sign-in and then at startup (`app/lib/github.js`). The license doesn't allow removing the watermark and branding any other way ([LICENSE.md](LICENSE.md), point 4).
- **Updates.** At startup the app checks GitHub for a new version. With the Windows installer, the AppImage and the `.deb` it downloads it by itself from this repository's [Releases](https://github.com/emanueletech/3d-print-cost/releases) page and installs it when you close the app, or right away with "Restart and update"; with the `.deb` the system asks for your password. The portable Windows version and the macOS app only show a notice with the download link. None of your data is sent: it's a plain request to GitHub.

## ⚖️ Licenza / License

**IT** — L'app è gratuita per tutti, anche per uso professionale. Il codice è pubblico per trasparenza e contributi, ma i diritti restano dell'autore: non è consentito ridistribuire l'app o versioni modificate, né rimuovere o alterare i crediti, la filigrana e il marchio dei preventivi. Dettagli in [LICENSE.md](LICENSE.md).

**EN** — The app is free for everyone, including professional use. The code is public for transparency and contributions, but all rights remain with the author: redistributing the app or modified versions, or removing/altering the credits and the quote watermark and branding, is not permitted. Details in [LICENSE.md](LICENSE.md).

---

<div align="center">
<sub>Fatto con ❤️ per chi stampa in 3D · <i>Made with ❤️ for 3D printing folks</i></sub>
</div>
