<!--
Thanks for your contribution! English or Italian are both fine.
Grazie del contributo! Va bene sia l'inglese sia l'italiano.
-->

## What does this change?

<!-- One or two sentences. E.g. "Adds the Prusa CORE One" or "Fixes the watts of the Bambu Lab A1 with a smart-plug measurement". -->

## Printer data (only if you changed files in `data/`)

- [ ] One file per printer, named in lower case with dashes (e.g. `prusa-core-one.json`)
- [ ] `watts` is the **average** power while printing, not the peak
- [ ] `source` says where the watts come from (measurement, link, review)
- [ ] Numbers have no quotes and use a dot as decimal separator (`0.15`)
- [ ] The automatic check on this pull request is green

Data-only pull requests don't need translations or code changes. See [CONTRIBUTING.md](https://github.com/emanueletech/3d-print-cost/blob/main/CONTRIBUTING.md#add-your-printer-in-5-minutes).

## Code changes (only if you changed anything outside `data/`)

- [ ] `npm test` passes (from `app/`)
- [ ] User-visible features are in **both** apps (Electron and SwiftUI)
- [ ] Every new string exists in all **4 languages**, in both apps
- [ ] No new dependencies

## How did you check it?

<!-- What you tried, and anything you could not check (e.g. "no Mac to build the native app"). -->
