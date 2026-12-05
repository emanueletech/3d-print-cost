<!--
Thanks for your contribution! English or Italian are both fine.
Grazie del contributo! Va bene sia l'inglese sia l'italiano.
-->

## What does this change?

<!-- One or two sentences. E.g. "Adds the Prusa CORE One" or "Fixes the watts of the Bambu Lab A1 with a smart-plug measurement". -->

## Data (only if you changed files in `data/`)

- [ ] File names are in lower case with dashes (e.g. `prusa-core-one.json`, `sunlu.json`, `de.json`)
- [ ] Printers: `watts` is the **average** power while printing, not the peak
- [ ] Printers and filaments: `source` says where the numbers come from (measurement, link, review, shop)
- [ ] Filaments: prices are in EUR per kg, densities in g/cm³
- [ ] Languages: only the texts are translated, not the keys, and every `%@` is kept
- [ ] Numbers have no quotes and use a dot as decimal separator (`0.15`)
- [ ] The automatic check on this pull request is green

Data-only pull requests don't need translations into other languages or code changes. See [CONTRIBUTING.md](https://github.com/emanueletech/3d-print-cost/blob/main/CONTRIBUTING.md).

## Code changes (only if you changed anything outside `data/`)

- [ ] `npm test` passes (from `app/`)
- [ ] User-visible features are in **both** apps (Electron and SwiftUI)
- [ ] Every new text is added to every file in `data/i18n` (one key, used by both apps)
- [ ] No new dependencies

## How did you check it?

<!-- What you tried, and anything you could not check (e.g. "no Mac to build the native app"). -->
