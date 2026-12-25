# Contributing / Contribuire

[🇺🇸 English](#-english) · [🇮🇹 Italiano](#-italiano)

---

## 🇺🇸 English

Thanks for wanting to help. You don't need to be a programmer: the most useful contribution is often a number measured on your own printer.

### Add your printer in 5 minutes

Everything happens in your browser, on GitHub. No git, no tools to install, no code to touch. You only need a free GitHub account.

1. **Open the printer folder:** [data/printers](https://github.com/emanueletech/3d-print-cost/tree/main/data/printers). Each file there is one printer.
2. **Click "Add file" → "Create new file"** (top right). GitHub may say it will make a copy of the project for you (a *fork*): that's expected, accept it.
3. **Name the file** after the printer, in lower case with dashes and ending in `.json`, e.g. `prusa-core-one.json` or `creality-k1-max.json`.
4. **Paste this** and replace the example values with yours:

   ```json
   {
     "name": "Prusa CORE One",
     "watts": 120,
     "wearPerHour": 0.08,
     "setupCost": 0.15,
     "source": "Measured with a smart plug: 0.36 kWh over a 3 h PLA print",
     "measured": true,
     "contributors": ["your-github-username"]
   }
   ```

5. **Click "Commit changes…" → "Propose changes" → "Create pull request".** Done.

A check runs on your pull request within a couple of minutes. A green tick means the file is fine. A red cross means something to fix: click **Details** to read what (for example "watts must be a number without quotes"), then fix it from the **Files changed** tab of your pull request (**⋯ → Edit file**).

**New printers and new filament brands are merged automatically** when every check passes and `"contributors"` lists only you: a bot comments on your pull request to tell you it's merged, or what to fix. Changes to existing files and new languages are reviewed by the owner. Data updates reach the apps with a release every week.

Your printer will appear in the app list after the existing ones and before "Other". You don't need to edit anything else.

#### What each field means

| Field | What to write |
|---|---|
| `name` | The printer name as people know it, e.g. `"Bambu Lab A1"`. It must not already exist in another file. |
| `watts` | **Average** power while printing PLA, in watts, between 20 and 1500. Not the peak shown on the power supply label. Best way to get it: a smart plug over a print of 1 hour or more, then kWh ÷ hours × 1000 (0.36 kWh in 3 h → 120 W). |
| `wearPerHour` | Machine wear in € per printing hour: printer price ÷ expected life in hours. E.g. 600 € ÷ 6000 h = `0.10`. Your best estimate is fine. |
| `setupCost` | Fixed cost in € each time a print starts (bed cleaning, preparation). If unsure, keep `0.15` like the other printers. |
| `source` | **Where the watts come from**, in a sentence: your smart-plug measurement, a link to the manufacturer's spec page or wiki, a review that measured it. It can't be empty: users trust these numbers. |
| `slicing` | Optional: leave it out if you are not sure. It tells the app which slicer profile to use for this printer; the maintainer can add it later. The existing Bambu Lab, Elegoo and Snapmaker files show examples. |
| `measured` | Optional: `true` if the watts come from a real measurement (smart plug) or official specs, `false` or left out if they are an estimate. With `false`, the app's mascot asks users of that printer to measure it. |
| `contributors` | Optional: your GitHub username in a list, e.g. `["your-github-username"]` (no `@`). Your name then appears in the app's **Thanks to** card and next to the printer's watts, and once your contribution is merged you get the **Pro version** as a gift: in the app, under the quote, choose **Contributed? Sign in with GitHub**. If someone already did the file, add your name after theirs. |

Numbers go **without quotes** and with a **dot** as decimal separator (`0.15`, not `"0,15"`).

#### Fixing a value that's already there

Open the printer's file in [data/printers](https://github.com/emanueletech/3d-print-cost/tree/main/data/printers), click the pencil ✏️ icon, change the number **and** update `source` to say where the new value comes from, then "Propose changes". Many current values are estimates carried over from older versions of the app: a real measurement is very welcome.

#### Rather not touch a file?

A pull request is the best way: it is merged automatically when the checks pass, and your profile appears among the repository's contributors on GitHub. If you really can't, [open a "New printer" issue](https://github.com/emanueletech/3d-print-cost/issues/new/choose) with the numbers you have: someone will make the file for you. You are still thanked in the app, but GitHub doesn't list you as a contributor.

### Add or fix a filament brand

Material presets (the list you pick from when adding a material in the app) live in [data/filaments](https://github.com/emanueletech/3d-print-cost/tree/main/data/filaments), one file per brand. Same steps as for a printer: **Add file → Create new file**, name it after the brand (e.g. `sunlu.json`), paste and fill in:

```json
{
  "brand": "Sunlu",
  "source": "Prices from the Sunlu EU store, checked 2026-12-01",
  "materials": [
    { "type": "PLA+", "colorName": "Black", "hex": "#1A1A1A", "costPerKg": 18.99, "density": 1.24 },
    { "type": "PETG", "colorName": "White", "hex": "#F5F5F5", "costPerKg": 19.99, "density": 1.27 }
  ]
}
```

One line per material: `type` and `colorName` as written on the spool, `hex` the color (`#` and 6 digits), `costPerKg` in **EUR** per kg, `density` in g/cm³ (on the label or spec sheet; PLA is about 1.24). `source` says where prices and densities come from. Add `"contributors": ["your-github-username"]` to see your name in the app's **Thanks to** card. To fix a price, edit the brand's file and update `source`. The new brand shows up after the existing ones and before "Generico".

### Translate the app

All texts of both apps live in [data/i18n](https://github.com/emanueletech/3d-print-cost/tree/main/data/i18n), one file per language: `en.json`, `it.json`, `es.json`, `fr.json`.

- **Fix a translation:** open the language's file, click the pencil ✏️, change the text on the right of the colon, "Propose changes".
- **Add a language:** open [en.json](https://github.com/emanueletech/3d-print-cost/blob/main/data/i18n/en.json), copy everything, create a new file named after the language code (e.g. `de.json`, `pt-br.json`), paste, then:
  1. fill in `_language`: `label` (the language's own name, e.g. "Deutsch"), `flag` (an emoji), `currency` (`eur`, `usd`, `gbp` or `chf`), `locale` (e.g. `de-DE`, used for dates);
  2. translate the **texts**, never the keys on the left;
  3. keep every `%@` exactly where it makes sense: the app puts numbers and names there.

  The new language appears in both apps automatically. You can send it unfinished: texts you leave out are shown in English, and the automatic check lists them.

Keys ending in `.mac` are a variant used only by the Mac app (e.g. "your Mac" instead of "your computer"): translate them like the others.

To be thanked in the app, add your GitHub username inside `_language`: `"contributors": ["your-github-username"]`.

### Rules for data-only contributions

If your pull request only changes files in `data/`:

- commit messages and pull request text can be in **English** (or Italian);
- you **don't** need to translate anything into the app's other languages;
- you **don't** need to touch, build or run the code: the automatic check is enough.

### Other ways to help

- **Rather send numbers or a translation by issue?** The [templates](https://github.com/emanueletech/3d-print-cost/issues/new/choose) "New filament brand" and "New language" work too: someone will make the file.
- **Report a bug.** Use the "Bug" template: what you did, what you expected, what happened, OS and app version (e.g. Windows 11 / v1.3.0), the selected printer and, if slicing is involved, your Bambu Studio version. On macOS the last lines of `~/Library/Logs/3DPrintCost-slicer.log` almost always tell the whole story.
- **Improve the docs.** If a step cost you time, writing it into the README is as valuable as a code fix.

### Changes to the code

These rules are unchanged and apply to everything outside `data/`.

- **One issue = one request.** One bug, one proposal, one question. Three ideas? Three issues.
- **One pull request = one change.** A small, clear PR gets merged sooner than a large one touching ten things at once; those will be sent back to be split.
- **For big changes, issue first.** Open a discussion and wait for its outcome before investing hours in code.

The parts that matter most are slicing (`app/lib/slicer.js` and `native/Sources/Model.swift`) and 3mf reading (`app/lib/threemf.js`). Printers, filament presets and all texts live in `data/` and are read by both apps (`app/lib/data.js`, `app/lib/i18n.js`, `native/Sources/Store.swift`, `native/Sources/Loc.swift`). Tests run with `npm test`, Node only, no Electron.

#### Development setup

```bash
# Windows/Linux app (Electron)
cd app
npm install
npm start

# macOS app (native SwiftUI) — requires macOS 26 on Apple Silicon
native/build.sh
```

#### Before you open a pull request

Branch from `main`, keep the change focused on one thing, and make sure that:

- `npm test` passes (from the `app/` folder); it also checks the files in `data/`;
- any user-visible feature lands in **both** apps (Electron renderer *and* SwiftUI views);
- every new text is added to **every file** in `data/i18n` (one key, used by both apps);
- there are **no new dependencies**: the project uses no external libraries and intends to stay that way.

If a check cannot run in your environment, say why in the pull request body.

#### A note on the codebase

Repository conventions are written in `AGENTS.md`. Code comments and commit messages for code changes are in Italian, matching the existing style; numbers shown to the user must be real (when the app cannot compute something, it says so — it doesn't make it up).

---

## 🇮🇹 Italiano

Grazie di voler dare una mano. Non serve saper programmare: spesso il contributo più utile è un numero misurato sulla tua stampante.

### Aggiungi la tua stampante in 5 minuti

Si fa tutto dal browser, su GitHub. Niente git, niente programmi da installare, niente codice da toccare. Serve solo un account GitHub gratuito.

1. **Apri la cartella delle stampanti:** [data/printers](https://github.com/emanueletech/3d-print-cost/tree/main/data/printers). Ogni file è una stampante.
2. **Clicca "Add file" → "Create new file"** (in alto a destra). GitHub può avvisare che crea una tua copia del progetto (un *fork*): è normale, accetta.
3. **Dai un nome al file** come la stampante, minuscolo con i trattini e con `.json` in fondo, es. `prusa-core-one.json` o `creality-k1-max.json`.
4. **Incolla questo** e sostituisci i valori d'esempio con i tuoi:

   ```json
   {
     "name": "Prusa CORE One",
     "watts": 120,
     "wearPerHour": 0.08,
     "setupCost": 0.15,
     "source": "Misurato con presa smart: 0,36 kWh in una stampa PLA di 3 ore",
     "measured": true,
     "contributors": ["il-tuo-utente-github"]
   }
   ```

5. **Clicca "Commit changes…" → "Propose changes" → "Create pull request".** Fatto.

Sulla pull request parte un controllo che dura un paio di minuti. La spunta verde vuol dire che il file va bene. La croce rossa indica qualcosa da correggere: clicca **Details** per leggere cosa (es. "watts must be a number without quotes") e correggi dalla scheda **Files changed** della pull request (**⋯ → Edit file**).

**Le stampanti e le marche di filamento nuove si integrano da sole** quando tutti i controlli passano e in `"contributors"` ci sei solo tu: un bot commenta la pull request per dirti che è integrata, o cosa correggere. Le modifiche ai file esistenti e le lingue nuove le controlla il proprietario. I dati aggiornati arrivano nelle app con una release ogni settimana.

La stampante comparirà nell'elenco dell'app dopo quelle esistenti e prima di "Altra". Non serve modificare altro.

#### Cosa significa ogni campo

| Campo | Cosa scrivere |
|---|---|
| `name` | Il nome della stampante come lo conoscono tutti, es. `"Bambu Lab A1"`. Non deve esistere già in un altro file. |
| `watts` | Potenza **media** mentre stampa PLA, in watt, fra 20 e 1500. Non il picco scritto sull'alimentatore. Il modo migliore: una presa smart su una stampa di almeno un'ora, poi kWh ÷ ore × 1000 (0,36 kWh in 3 h → 120 W). |
| `wearPerHour` | Usura della macchina in € per ora di stampa: prezzo della stampante ÷ vita utile in ore. Es. 600 € ÷ 6000 h = `0.10`. Va bene la tua stima migliore. |
| `setupCost` | Costo fisso in € a ogni avvio di stampa (pulizia del piatto, preparazione). Nel dubbio lascia `0.15` come le altre. |
| `source` | **Da dove vengono i watt**, in una frase: la tua misura con presa smart, il link alla scheda tecnica o alla wiki del produttore, una recensione che li ha misurati. Non può essere vuoto: chi usa l'app si fida di questi numeri. |
| `slicing` | Facoltativo: se non sei sicuro non metterlo. Dice all'app quale profilo dello slicer usare per questa stampante; può aggiungerlo il manutentore. Gli esempi sono nei file Bambu Lab, Elegoo e Snapmaker già presenti. |
| `measured` | Facoltativo: `true` se i watt vengono da una misura vera (presa smart) o dalla scheda ufficiale, `false` o assente se sono una stima. Con `false` la mascotte dell'app chiede a chi usa quella stampante di misurarla. |
| `contributors` | Facoltativo: il tuo nome utente GitHub in una lista, es. `["il-tuo-utente-github"]` (senza `@`). Il tuo nome compare nella scheda **Grazie a** dell'app e accanto ai watt della stampante, e quando il contributo è integrato hai in regalo la **versione Pro**: nell'app, sotto il preventivo, scegli **Hai contribuito? Accedi con GitHub**. Se il file l'ha fatto qualcun altro, aggiungi il tuo nome dopo il suo. |

I numeri vanno **senza virgolette** e con il **punto** come separatore decimale (`0.15`, non `"0,15"`).

#### Correggere un valore che c'è già

Apri il file della stampante in [data/printers](https://github.com/emanueletech/3d-print-cost/tree/main/data/printers), clicca la matita ✏️, cambia il numero **e** aggiorna `source` dicendo da dove viene il nuovo valore, poi "Propose changes". Molti valori attuali sono stime ereditate dalle versioni precedenti dell'app: una misura vera è benvenuta.

#### Preferisci non toccare file?

La pull request è la strada migliore: si unisce da sola se passa i controlli e il tuo profilo compare tra i contributori del repository su GitHub. Se proprio non puoi, [apri una issue "New printer"](https://github.com/emanueletech/3d-print-cost/issues/new/choose) con i numeri che hai: qualcuno preparerà il file per te. L'app ti ringrazia comunque, ma GitHub non ti elenca tra i contributori.

### Aggiungere o correggere una marca di filamento

I preset dei materiali (l'elenco da cui scegli quando aggiungi un materiale nell'app) vivono in [data/filaments](https://github.com/emanueletech/3d-print-cost/tree/main/data/filaments), un file per marca. Stessi passaggi della stampante: **Add file → Create new file**, nome del file come la marca (es. `sunlu.json`), incolla e compila:

```json
{
  "brand": "Sunlu",
  "source": "Prezzi dallo store Sunlu EU, controllati il 2026-12-01",
  "materials": [
    { "type": "PLA+", "colorName": "Nero", "hex": "#1A1A1A", "costPerKg": 18.99, "density": 1.24 },
    { "type": "PETG", "colorName": "Bianco", "hex": "#F5F5F5", "costPerKg": 19.99, "density": 1.27 }
  ]
}
```

Una riga per materiale: `type` e `colorName` come scritti sulla bobina, `hex` il colore (`#` e 6 cifre), `costPerKg` in **euro** al kg, `density` in g/cm³ (sull'etichetta o sulla scheda tecnica; il PLA è circa 1,24). `source` dice da dove vengono prezzi e densità. Aggiungi `"contributors": ["il-tuo-utente-github"]` per vedere il tuo nome nella scheda **Grazie a** dell'app. Per correggere un prezzo modifica il file della marca e aggiorna `source`. La marca nuova compare dopo quelle esistenti e prima di "Generico".

### Tradurre l'app

Tutti i testi delle due app vivono in [data/i18n](https://github.com/emanueletech/3d-print-cost/tree/main/data/i18n), un file per lingua: `en.json`, `it.json`, `es.json`, `fr.json`.

- **Correggere una traduzione:** apri il file della lingua, clicca la matita ✏️, cambia il testo a destra dei due punti, "Propose changes".
- **Aggiungere una lingua:** apri [en.json](https://github.com/emanueletech/3d-print-cost/blob/main/data/i18n/en.json), copia tutto, crea un file nuovo con il codice della lingua (es. `de.json`, `pt-br.json`), incolla e poi:
  1. compila `_language`: `label` (il nome della lingua nella lingua stessa, es. "Deutsch"), `flag` (un'emoji), `currency` (`eur`, `usd`, `gbp` o `chf`), `locale` (es. `de-DE`, serve per le date);
  2. traduci i **testi**, mai le chiavi a sinistra;
  3. tieni ogni `%@` dove ha senso: l'app ci mette numeri e nomi.

  La lingua nuova compare da sola in entrambe le app. Puoi mandarla anche incompleta: i testi che mancano si vedono in inglese e il controllo automatico li elenca.

Le chiavi che finiscono in `.mac` sono una variante usata solo dall'app Mac (es. "il tuo Mac" invece di "il tuo computer"): traducile come le altre.

Per comparire nei ringraziamenti dell'app, aggiungi il tuo nome utente GitHub dentro `_language`: `"contributors": ["il-tuo-utente-github"]`.

### Regole per i contributi ai soli dati

Se la pull request cambia solo file in `data/`:

- messaggi di commit e testo della pull request possono essere in **inglese** (o in italiano);
- **non** serve tradurre niente nelle altre lingue dell'app;
- **non** serve toccare, compilare o avviare il codice: basta il controllo automatico.

### Altri modi per aiutare

- **Preferisci mandare numeri o traduzioni con una issue?** Vanno bene anche i [modelli](https://github.com/emanueletech/3d-print-cost/issues/new/choose) "New filament brand" e "New language": qualcuno preparerà il file.
- **Segnalare un bug.** Usa il modello "Bug": cosa hai fatto, cosa ti aspettavi, cosa è successo, sistema e versione dell'app (es. macOS 26 / v1.3.0), la stampante selezionata e, se c'entra lo slicing, la versione di Bambu Studio. Su macOS le ultime righe di `~/Library/Logs/3DPrintCost-slicer.log` dicono quasi sempre tutto.
- **Migliorare la documentazione.** Se un passaggio ti ha fatto perdere tempo, scriverlo nel README vale quanto una correzione al codice.

### Modifiche al codice

Queste regole restano quelle di sempre e valgono per tutto ciò che sta fuori da `data/`.

- **Una issue = una richiesta.** Un bug, una proposta, una domanda. Tre idee? Tre issue.
- **Una pull request = una modifica.** Una PR piccola e chiara si integra prima di una grande che tocca dieci cose insieme; quelle verranno rimandate indietro da dividere.
- **Per le modifiche grosse, prima l'issue.** Apri una discussione e aspettane l'esito prima di investire ore nel codice.

Le parti che contano di più sono lo slicing (`app/lib/slicer.js` e `native/Sources/Model.swift`) e la lettura dei 3mf (`app/lib/threemf.js`). Stampanti, preset dei filamenti e tutti i testi vivono in `data/` e li leggono entrambe le app (`app/lib/data.js`, `app/lib/i18n.js`, `native/Sources/Store.swift`, `native/Sources/Loc.swift`). I test girano con `npm test`, solo Node, senza Electron.

#### Ambiente di sviluppo

```bash
# app Windows/Linux (Electron)
cd app
npm install
npm start

# app macOS (SwiftUI nativa) — richiede macOS 26 su Apple Silicon
native/build.sh
```

#### Prima di aprire una pull request

Parti da `main`, tieni la modifica concentrata su una cosa sola e assicurati che:

- `npm test` passi (dalla cartella `app/`): controlla anche i file in `data/`;
- una funzione visibile all'utente sia implementata in **entrambe** le app (renderer Electron *e* viste SwiftUI);
- ogni testo nuovo sia aggiunto a **tutti i file** di `data/i18n` (una chiave, usata da entrambe le app);
- non ci siano **dipendenze nuove**: il progetto non usa librerie esterne e vuole restare così.

Se un controllo non può girare nel tuo ambiente, spiega perché nel corpo della PR.

#### Una nota sul codice

Le convenzioni del repository sono scritte in `AGENTS.md`. Commenti e messaggi di commit delle modifiche al codice sono in italiano, nello stile di quelli esistenti; i numeri mostrati all'utente devono essere veri (se l'app non può calcolare una cosa, lo dice — non la inventa).

---

## Crediti / Credits

App creata da **Emanuele** — se ti è utile, un follow è il modo migliore per dire grazie 🙌

| | |
|---|---|
| 🐙 GitHub | [@emanueletech](https://github.com/emanueletech) |
| 𝕏 X | [@SkorpionBot](https://x.com/SkorpionBot) |
| 📷 Instagram | [@emanuele_tech](https://www.instagram.com/emanuele_tech) |
| 🧊 MakerWorld | [@Emanuele_tech](https://makerworld.com/en/@Emanuele_tech) |
