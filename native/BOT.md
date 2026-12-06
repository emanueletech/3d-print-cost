# Bot Telegram di 3D Print Cost — lato bot

Dalla **1.4.8** l'app non ha più la schermata di sblocco: si usa subito, gratis, e i
crediti dell'autore restano nella barra laterale. Il bot `@emanueletech_bot` serve a
vendere la **versione Pro**, che toglie filigrana e marchio dai preventivi.

La **chiave privata** Ed25519 vive solo sul server del bot (variabile
`UNLOCK_PRIVATE_KEY`); le app incorporano la sola **chiave pubblica**
(`Author.botPublicKey` in `native/Sources/Store.swift` e in `app/lib/store.js`, identiche).

# Versione Pro — preventivi senza filigrana né marchio

Pagamento **unico**. Nel Preventivo l'app mostra due pulsanti:

- **⭐ Telegram Stars** apre `https://t.me/emanueletech_bot?start=pro` (`Author.telegramProBot`):
  il bot manda la fattura in Stars e, a pagamento confermato, il **codice Pro**.
- **💳 Carta o PayPal** apre la pagina del sito `pro/` (`Author.proCardPage`), che rimanda al
  checkout di **Lemon Squeezy** (carta e PayPal, IVA UE gestita da loro). Il link sta nella
  costante `CHECKOUT` di `pro/index.html`: si cambia senza ripubblicare le app; se è vuota la
  pagina rimanda al bot. Dopo l'acquisto Lemon Squeezy manda per email una **chiave di
  licenza**: l'acquirente la incolla **nell'app**, nello stesso campo del codice Pro, e
  non gli serve Telegram (vedi sotto «Chiave di licenza nell'app»). Il bot accetta la
  stessa chiave, per chi preferisce avere anche il codice Pro.

Il codice del bot è firmato con la **stessa chiave privata** dello sblocco delle vecchie versioni.
L'app lo verifica offline e da quel momento i preventivi escono senza filigrana e senza
«Generato con 3D Print Cost». Prezzo in Stars, negozio e prodotto Lemon Squeezy vivono solo
nel bot.

Chi modifica il sorgente può cambiare i link nella sua copia, ma non ottiene codici validi
(servono la chiave privata) e i soldi arrivano solo al negozio dell'autore: il bot accetta
soltanto chiavi del suo negozio e del suo prodotto.

## Chiave di licenza nell'app (carta o PayPal, senza Telegram)
- `app/lib/lemon.js` (Electron) ed `enum Lemon` in `native/Sources/Store.swift` (Mac) usano
  l'API pubblica delle licenze di Lemon Squeezy, che non vuole chiavi API: nell'app non c'è
  alcun segreto.
- `validate` con la chiave → `meta.store_id` e `meta.product_id` devono essere
  `Author.lemonStoreId` e `Author.lemonProductId` (vuoti = carta e PayPal non attivi, le
  chiavi vengono rifiutate con un messaggio). Poi `activate` con
  `instance_name = "3D Print Cost · <sistema>"` lega la chiave a quel computer.
- Il **limite di attivazioni** del prodotto è il numero di computer per chiave (consigliato
  3). Ogni riscatto nel bot ne usa una.
- All'avvio l'app ricontrolla la chiave (`validate` con `instance_id`). Se Lemon Squeezy
  risponde che non vale più, per esempio dopo un rimborso, una chiave disattivata o
  un'instance cancellata, la Pro si toglie. Senza rete resta.

## Formato del codice
```
messaggio = "printcost:pro:<id>"             # id: lettere, cifre, _ e -, max 40 caratteri
codice    = "PRO-<id>.<firma Ed25519 in hex>"
link      = printcost://pro?t=<codice>
```
- Usa come id l'utente Telegram: `tg-<user_id>`. La firma Ed25519 è deterministica,
  quindi lo stesso utente riceve sempre lo stesso codice: se lo perde, il bot glielo
  rimanda (basta tenere l'elenco di chi ha pagato).
- Il codice **non scade**. Le app (Electron `app/lib/pro.js`, Mac `Verify.validPro`)
  rifiutano id alterati, firme di altre chiavi e i vecchi token di sblocco.

## Flusso nel bot
1. `/start pro` → se l'utente ha già pagato, rimanda il codice; altrimenti spiega le due
   strade e mostra il pulsante della fattura in Stars. Il link per carta e PayPal non sta
   nel bot: Telegram chiede le Stars per i beni digitali venduti dentro i bot.
2. **Stars**: fattura in valuta `XTR`, `PreCheckoutQueryHandler` che controlla payload e
   importo, poi `SUCCESSFUL_PAYMENT` → registra l'acquirente e manda il codice. Attenzione:
   se il bot passa a `run_polling` un elenco di `allowed_updates`, deve contenere
   `pre_checkout_query`, altrimenti Telegram non consegna la conferma del pagamento.
3. **Chiave Lemon Squeezy** (un UUID incollato in chat): API pubblica, senza chiave API né
   webhook, quindi nessun server esposto:
   - `POST https://api.lemonsqueezy.com/v1/licenses/validate` con `license_key` → controlla
     che `meta.store_id` e `meta.product_id` siano i tuoi (chiavi di altri negozi rifiutate);
   - `POST …/v1/licenses/activate` con `license_key` e `instance_name=tg-<user_id>`: con il
     limite di attivazioni del prodotto a **1** la stessa chiave non vale per due persone;
   - registra chiave → utente e manda il codice. Se la stessa persona la rimanda, riceve di
     nuovo il codice senza consumare altre attivazioni.

## Snippet (python-telegram-bot v21+)
```python
import os
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from telegram import LabeledPrice

SK = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(os.environ["UNLOCK_PRIVATE_KEY"]))
PRO_STARS = 500

def pro_code(user_id: int) -> str:
    pid = f"tg-{user_id}"
    return f"PRO-{pid}." + SK.sign(f"printcost:pro:{pid}".encode()).hex()

async def stars(update, ctx):                      # CallbackQueryHandler del pulsante Stars
    uid = update.effective_user.id
    await ctx.bot.send_invoice(uid, "3D Print Cost Pro", "Preventivi senza filigrana né marchio.",
        payload=f"printcost-pro:{uid}", currency="XTR", prices=[LabeledPrice("Pro", PRO_STARS)])

async def precheckout(update, ctx):                # PreCheckoutQueryHandler
    q = update.pre_checkout_query
    await q.answer(ok=q.total_amount == PRO_STARS and q.invoice_payload == f"printcost-pro:{q.from_user.id}")

async def paid(update, ctx):                       # MessageHandler(filters.SUCCESSFUL_PAYMENT)
    code = pro_code(update.effective_user.id)
    await update.message.reply_text(f"printcost://pro?t={code}\n\n{code}")
```

## Note
- Variabili del bot: `UNLOCK_PRIVATE_KEY` (segreta, mai nel repository), prezzo in Stars,
  id del negozio e del prodotto Lemon Squeezy (non segreti).
- Prodotto Lemon Squeezy: chiavi di licenza attive, limite di attivazioni 1, nessuna
  scadenza; nell'email di conferma scrivi di mandare la chiave al bot.
- Rimborsi: con Stars `refund_star_payment` (serve il `telegram_payment_charge_id`), con
  Lemon Squeezy dalla dashboard. Il codice già dato resta valido (non c'è revoca offline),
  quindi rimborsa solo casi reali.
- Ruotare la chiave privata invalida tutti i codici Pro già venduti.

---

# Versioni precedenti

Le installazioni fino alla **1.4.7** hanno ancora la schermata di sblocco e mandano
l'utente a `?start=unlock`: finché ne restano in giro, il bot deve continuare a
rispondere come sotto. Chi aggiorna alla 1.4.8 non ne ha più bisogno.

## Sblocco delle versioni fino alla 1.4.7

L'app "3D Print Cost" si sblocca con un token **firmato Ed25519** che il **bot**
genera solo dopo aver verificato che l'utente è iscritto al canale.

La chiave **privata** vive solo sul server del bot; le app (macOS e Windows)
incorporano la sola chiave **pubblica**. Nel repository e nei binari non c'è
alcun segreto: chi legge il codice non può fabbricare token validi.

### Come funziona
1. In-app l'utente tocca **"Sblocca con Telegram"** → apre `https://t.me/emanueletech_bot?start=unlock`.
2. Il bot su `/start unlock` controlla con `getChatMember` che l'utente sia nel canale.
3. Se iscritto → firma `printcost:unlock:<exp>` con la chiave privata e risponde con:
   - il link `printcost://unlock?t=<exp>.<firma hex>` (aprendolo, l'app si sblocca da sola);
   - lo stesso token come testo, da incollare nel campo della schermata di sblocco
     se il link non si apre (es. Telegram Web).
4. L'app verifica firma e scadenza con la chiave pubblica, offline.

### Formato del token
```
messaggio = "printcost:unlock:<exp>"        # exp = scadenza Unix in secondi
token     = "<exp>.<firma Ed25519 in hex>"  # firma = 64 byte → 128 caratteri hex
```

### Generare (o ruotare) le chiavi
```bash
python3 - <<'PY'
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives import serialization as s
sk = Ed25519PrivateKey.generate()
print("privata :", sk.private_bytes(s.Encoding.Raw, s.PrivateFormat.Raw, s.NoEncryption()).hex())
print("pubblica:", sk.public_key().public_bytes(s.Encoding.Raw, s.PublicFormat.Raw).hex())
PY
```
- **privata** → solo nel bot (variabile d'ambiente, mai committata);
- **pubblica** → `Author.botPublicKey` in `Sources/Store.swift` **e** in `app/lib/store.js`
  (devono essere identiche), poi ricompila/ripubblica le app.
- ⚠️ Ruotare la chiave **invalida tutti i codici Pro già venduti** (e lo sblocco delle
  vecchie versioni): il bot dovrà rimandare i codici nuovi a chi ha pagato. Fallo solo
  se la chiave privata è compromessa.

### Snippet (python-telegram-bot v20+)
```python
import os, time
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from telegram import Update
from telegram.ext import ContextTypes, CommandHandler

SK = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(os.environ["UNLOCK_PRIVATE_KEY"]))
CHANNEL = "@emanueletech"
TOKEN_TTL = 900                                            # 15 min

async def start(update: Update, ctx: ContextTypes.DEFAULT_TYPE):
    args = ctx.args or []
    if not args or args[0] != "unlock":
        await update.message.reply_text("Ciao! Apri l'app e premi «Sblocca con Telegram».")
        return
    uid = update.effective_user.id
    try:
        member = await ctx.bot.get_chat_member(CHANNEL, uid)
        ok = member.status in ("member", "administrator", "creator")
    except Exception:
        ok = False
    if not ok:
        await update.message.reply_text(
            f"Prima iscriviti al canale {CHANNEL}, poi ripremi «Sblocca con Telegram» nell'app."
        )
        return
    exp = int(time.time()) + TOKEN_TTL
    sig = SK.sign(f"printcost:unlock:{exp}".encode()).hex()
    token = f"{exp}.{sig}"
    await update.message.reply_text(
        "✅ Verificato! Apri questo link per sbloccare l'app:\n"
        f"printcost://unlock?t={token}\n\n"
        "Se il link non si apre, incolla questo codice nell'app:\n"
        f"{token}"
    )

# app.add_handler(CommandHandler("start", start))
```

### Note
- Il token **scade in 15 minuti**: un link condiviso ad altri smette di funzionare presto.
- Le build **precedenti** delle app usavano un HMAC condiviso: non accettano i nuovi
  token. Chi ha una vecchia build deve aggiornarla (o usare lo sblocco "onore").
- Solo **Telegram** è verificabile davvero (Instagram/MakerWorld non hanno API sui
  follower): in-app quei due restano come follow + eventuale sblocco "onore"
  (disattivabile con `Author.allowHonorUnlock = false`).
