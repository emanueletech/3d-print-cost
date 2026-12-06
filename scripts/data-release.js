#!/usr/bin/env node
'use strict';
/*
 * Weekly data release (.github/workflows/release-dati.yml).
 *
 * Looks at what changed on the current commit since the last release tag (v*):
 *   - nothing, or nothing in data/        → no release;
 *   - code too (app/, native/, scripts/)   → no release: the owner releases by hand,
 *     with notes written for the app changes;
 *   - only data/ (plus docs, site, README) → bumps the patch version in
 *     app/package.json and native/Info.plist and writes .github/RELEASE_NOTES.md
 *     (IT/EN) with the new printers, brands and languages and the new contributors.
 *
 * Prints a summary and, on GitHub Actions, writes `tag` (empty when there is
 * nothing to release) and `reason` to $GITHUB_OUTPUT.
 * Usage: node scripts/data-release.js [--dry]   (--dry: changes no files)
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DRY = process.argv.includes('--dry');
const CODE = /^(app|native|scripts)\//;

// stderr hidden: `git show` of a file that did not exist yet is expected here
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** a JSON file as it was at a commit (null if it did not exist or is not valid) */
function jsonAt(rev, file) {
  try { return JSON.parse(git('show', `${rev}:${file}`)); } catch { return null; }
}

function output(values) {
  for (const [k, v] of Object.entries(values)) console.log(`${k}: ${v}`);
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(values).map(([k, v]) => `${k}=${v}\n`).join(''));
  }
}

/** contributors of every data file at a commit */
function contributorsAt(rev) {
  const people = new Set();
  let files = [];
  try { files = git('ls-tree', '-r', '--name-only', rev, 'data').split('\n'); } catch { return people; }
  for (const f of files.filter((x) => x.endsWith('.json'))) {
    const j = jsonAt(rev, f);
    const who = j && (j.contributors || (j._language && j._language.contributors));
    if (Array.isArray(who)) who.forEach((u) => people.add(String(u)));
  }
  return people;
}

function main() {
  const last = git('describe', '--tags', '--abbrev=0', '--match', 'v*', 'HEAD');
  const changes = git('diff', '--name-status', `${last}..HEAD`).split('\n').filter(Boolean)
    .map((l) => { const [st, ...p] = l.split('\t'); return { st: st[0], file: p[p.length - 1], old: p[0] }; });
  console.log(`Last release: ${last}, ${changes.length} files changed since`);

  const code = changes.filter((c) => CODE.test(c.file) || CODE.test(c.old));
  if (code.length) {
    output({ tag: '', reason: `code changed since ${last} (${code.slice(0, 5).map((c) => c.file).join(', ')}${code.length > 5 ? ', …' : ''}): release by hand` });
    return;
  }
  const data = changes.filter((c) => c.file.startsWith('data/'));
  if (!data.length) {
    output({ tag: '', reason: `no data changes since ${last}` });
    return;
  }

  const lists = { printersNew: [], printersUpd: [], brandsNew: [], brandsUpd: [], langsNew: [], langsUpd: [], other: false };
  for (const c of data) {
    const now = c.st === 'D' ? null : jsonAt('HEAD', c.file);
    const was = jsonAt(last, c.old);
    const isNew = c.st === 'A' || !was;
    if (c.file.startsWith('data/printers/') && now) (isNew ? lists.printersNew : lists.printersUpd).push(now.name);
    else if (c.file.startsWith('data/filaments/') && now) (isNew ? lists.brandsNew : lists.brandsUpd).push(now.brand);
    else if (c.file.startsWith('data/i18n/') && now && now._language) (isNew ? lists.langsNew : lists.langsUpd).push(now._language.label);
    else lists.other = true;
  }
  const before = contributorsAt(last);
  const thanks = [...contributorsAt('HEAD')].filter((u) => !before.has(u)).sort((a, b) => a.localeCompare(b));

  const pkgFile = path.join(ROOT, 'app/package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  const [maj, min, pat] = pkg.version.split('.').map(Number);
  const version = `${maj}.${min}.${pat + 1}`;

  const notes = releaseNotes(version, lists, thanks);
  if (!DRY) {
    fs.writeFileSync(pkgFile, fs.readFileSync(pkgFile, 'utf8').replace(`"version": "${pkg.version}"`, `"version": "${version}"`));
    const plist = path.join(ROOT, 'native/Info.plist');
    fs.writeFileSync(plist, fs.readFileSync(plist, 'utf8').split(`<string>${pkg.version}</string>`).join(`<string>${version}</string>`));
    fs.writeFileSync(path.join(ROOT, '.github/RELEASE_NOTES.md'), notes);
  } else {
    console.log(`\n${notes}`);
  }
  output({ tag: `v${version}`, reason: `data changes since ${last}` });
}

function releaseNotes(v, l, thanks) {
  const join = (a) => a.map((x) => `**${x}**`).join(', ');
  const people = thanks.map((u) => `@${u}`).join(', ');
  const it = [];
  const en = [];
  if (l.printersNew.length) { it.push(`- Nuove stampanti: ${join(l.printersNew)}.`); en.push(`- New printers: ${join(l.printersNew)}.`); }
  if (l.brandsNew.length) { it.push(`- Nuove marche di filamento: ${join(l.brandsNew)}.`); en.push(`- New filament brands: ${join(l.brandsNew)}.`); }
  if (l.langsNew.length) { it.push(`- Nuove lingue: ${join(l.langsNew)}.`); en.push(`- New languages: ${join(l.langsNew)}.`); }
  if (l.printersUpd.length) { it.push(`- Dati aggiornati per: ${join(l.printersUpd)}.`); en.push(`- Updated data for: ${join(l.printersUpd)}.`); }
  if (l.brandsUpd.length) { it.push(`- Prezzi e colori aggiornati: ${join(l.brandsUpd)}.`); en.push(`- Updated prices and colors: ${join(l.brandsUpd)}.`); }
  if (l.langsUpd.length) { it.push(`- Traduzioni migliorate: ${join(l.langsUpd)}.`); en.push(`- Improved translations: ${join(l.langsUpd)}.`); }
  if (l.other && !it.length) { it.push('- Piccole correzioni ai dati dell\'app.'); en.push('- Small fixes to the app\'s data.'); }

  return `## 🇮🇹 Novità

**Aggiornamento dei dati**, con i contributi della community.

${it.join('\n')}
${people ? `\n**Grazie a** ${people}! I loro nomi compaiono nella scheda **Grazie a** dell'app (Costi & Setup).\n` : ''}
Vuoi aggiungere la tua stampante, una marca di filamento o una lingua? Si fa dal browser, senza programmare: [CONTRIBUTING.md](https://github.com/emanueletech/3d-print-cost/blob/main/CONTRIBUTING.md#-italiano).

### Pacchetti

| Sistema | File |
|---|---|
| **Windows** | \`3D-Print-Cost-Setup-${v}.exe\` (installer) — oppure \`3D-Print-Cost-Portable-${v}.exe\` |
| **macOS** | \`3D-Print-Cost.dmg\` — richiede macOS 26 su Apple Silicon |
| **Linux** | \`3D-Print-Cost-${v}.AppImage\` — oppure \`3D-Print-Cost-${v}.deb\` |

I pacchetti non hanno una firma digitale a pagamento: al primo avvio i sistemi mostrano un avviso; le istruzioni per superarlo sono nel README.

### Aggiornamento dalle versioni precedenti

I dati salvati (materiali, stampanti, storico, impostazioni) restano dove sono. Dalla 1.1.4 l'app segnala da sola le nuove versioni all'avvio.

---

## 🇺🇸 What's new

**Data update**, with contributions from the community.

${en.join('\n')}
${people ? `\n**Thanks to** ${people}! Their names appear in the app's **Thanks to** card (Costs & Setup).\n` : ''}
Want to add your printer, a filament brand or a language? You can do it from your browser, no coding needed: [CONTRIBUTING.md](https://github.com/emanueletech/3d-print-cost/blob/main/CONTRIBUTING.md).

### Packages

| System | File |
|---|---|
| **Windows** | \`3D-Print-Cost-Setup-${v}.exe\` (installer) — or \`3D-Print-Cost-Portable-${v}.exe\` |
| **macOS** | \`3D-Print-Cost.dmg\` — requires macOS 26 on Apple Silicon |
| **Linux** | \`3D-Print-Cost-${v}.AppImage\` — or \`3D-Print-Cost-${v}.deb\` |

The packages carry no paid code-signing certificate: systems show a warning on first launch; the README explains how to get past it.

### Upgrading from previous versions

Your saved data (materials, printers, history, settings) stays where it is. Since 1.1.4 the app announces new versions by itself at startup.
`;
}

main();
