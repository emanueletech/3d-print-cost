# Convenzioni del repository

## Identità dei commit

Tutte le modifiche vanno firmate a nome del proprietario del repository:

```
emanueletech <281643038+emanueletech@users.noreply.github.com>
```

Da impostare all'inizio di ogni sessione di lavoro:

```bash
git config user.name "emanueletech"
git config user.email "281643038+emanueletech@users.noreply.github.com"
git config commit.gpgsign false
```

L'ultima riga è necessaria negli ambienti remoti che firmano i commit con una
chiave propria: quella chiave non è registrabile sull'account del proprietario
e su GitHub produrrebbe il distintivo "Unverified". Meglio commit non firmati
(nessun distintivo) che firme non verificabili.

## Attribuzione

Niente attribuzioni a strumenti o assistenti automatici, in nessun punto visibile
su GitHub: né nei messaggi di commit (trailer `Co-Authored-By`, link di sessione),
né nei titoli o nei corpi delle pull request, né nei commenti, né nei file del
progetto. I messaggi di commit descrivono solo la modifica.

## Lingue

I testi rivolti al pubblico su GitHub — note di release, descrizione del
repository, documenti come il README — vanno scritti **sia in italiano sia in
inglese** (prima IT, poi EN, come già fa il README). I messaggi di commit
restano in italiano.

Eccezioni pensate per chi contribuisce da fuori: `CONTRIBUTING.md` ha l'inglese
per primo e l'italiano sotto; i modelli di issue e di pull request sono in
inglese; i contributi ai soli dati (`data/`) possono avere commit in inglese.

Pull request: titolo in inglese; corpo in inglese per primo e in italiano sotto,
separati da una riga `---`. Vale anche per le PR del proprietario; i messaggi di
commit restano in italiano.

## Struttura

- `index.html` — versione web
- `app/` — app desktop Electron (Windows/macOS/Linux); `npm test` prima di ogni commit
- `native/` — app nativa macOS (SwiftUI)
- `data/printers/` — stampanti predefinite, un JSON ciascuna, lette da entrambe le app
- `scripts/validate-data.js` — controllo dei file in `data/` (in `npm test` e su ogni PR)
- `.github/workflows/` — pacchetti Windows/macOS/Linux e controlli delle PR
