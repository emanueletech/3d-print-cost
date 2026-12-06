# Bot Telegram di 3D Print Cost — lato bot

Dalla **1.4.8** l'app non ha più la schermata di sblocco: si usa subito, gratis, e i
crediti dell'autore restano nella barra laterale. Il bot `@emanueletech_bot` serve a
vendere la **versione Pro**, che toglie filigrana e marchio dai preventivi.

La **chiave privata** Ed25519 vive solo sul server del bot (variabile
`UNLOCK_PRIVATE_KEY`); le app incorporano la sola **chiave pubblica**
(`Author.botPublicKey` in `native/Sources/Store.swift` e in `app/lib/store.js`, identiche).

# Versione Pro — preventivi senza filigrana né marchio

Pagamento **unico**. L'app mostra il pulsante **«Rimuovi il marchio»**, che apre
`https://t.me/emanueletech_bot?start=pro`: il bot propone i tre modi di pagare e,
a pagamento confermato, manda il **codice Pro** firmato con la **stessa chiave privata**
dello sblocco delle vecchie versioni. L'app lo verifica offline e da quel momento i preventivi escono senza
filigrana e senza «Generato con 3D Print Cost».

Prezzo e canali vivono solo nel bot: cambiarli non richiede di ripubblicare le app.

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
1. `/start pro` → se l'utente ha già pagato, rimanda il codice; altrimenti tre pulsanti:
   **⭐ Telegram Stars**, **💳 Carta (Lemon Squeezy)**, **🅿️ PayPal**.
2. Il pagamento parte sempre dal bot, che sa chi è l'utente (`user_id`):
   - **Stars**: fattura dentro Telegram (valuta `XTR`), nessun sito esterno.
   - **Lemon Squeezy**: il bot crea un checkout con l'API e passa `tg=<user_id>` nei dati
     personalizzati; Lemon Squeezy incassa e gestisce l'IVA UE. Il webhook `order_created`
     torna al server del bot con quel `tg`.
   - **PayPal**: il bot crea un ordine (Orders v2) con `custom_id=<user_id>`; dopo
     l'approvazione il server del bot lo cattura e legge di nuovo `custom_id`.
3. A pagamento confermato: registra l'utente fra gli acquirenti e manda il codice.

## Snippet (python-telegram-bot v21+)
```python
import os, json, hmac, hashlib
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from telegram import Update, LabeledPrice, InlineKeyboardButton, InlineKeyboardMarkup

SK = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(os.environ["UNLOCK_PRIVATE_KEY"]))
PRO_STARS = 500                                   # prezzo in Stars (circa 9,99 €)

def pro_code(user_id: int) -> str:
    pid = f"tg-{user_id}"
    return f"PRO-{pid}." + SK.sign(f"printcost:pro:{pid}".encode()).hex()

async def send_pro(bot, user_id: int):
    buyers_add(user_id)                           # salvataggio tuo (file, SQLite…)
    code = pro_code(user_id)
    await bot.send_message(user_id,
        "✅ Grazie! Apri questo link per attivare la versione Pro:\n"
        f"printcost://pro?t={code}\n\n"
        f"Se il link non si apre, incolla questo codice nel Preventivo dell'app:\n{code}")

async def start_pro(update: Update, ctx):          # chiamata da /start quando ctx.args == ["pro"]
    uid = update.effective_user.id
    if buyers_has(uid):
        return await send_pro(ctx.bot, uid)
    await update.message.reply_text("Versione Pro: preventivi senza filigrana né marchio, per sempre.",
        reply_markup=InlineKeyboardMarkup([
            [InlineKeyboardButton("⭐ Telegram Stars", callback_data="pro:stars")],
            [InlineKeyboardButton("💳 Carta", url=lemon_checkout_url(uid))],
            [InlineKeyboardButton("🅿️ PayPal", url=paypal_order_url(uid))]]))

async def stars(update: Update, ctx):              # CallbackQueryHandler(pattern="^pro:stars$")
    await update.callback_query.answer()
    await ctx.bot.send_invoice(update.effective_user.id, "3D Print Cost Pro",
        "Preventivi senza filigrana né marchio, per sempre.", payload="pro",
        currency="XTR", prices=[LabeledPrice("Pro", PRO_STARS)])

async def precheckout(update: Update, ctx):        # PreCheckoutQueryHandler
    await update.pre_checkout_query.answer(ok=True)

async def paid(update: Update, ctx):               # MessageHandler(filters.SUCCESSFUL_PAYMENT)
    await send_pro(ctx.bot, update.effective_user.id)

# Lemon Squeezy: POST https://api.lemonsqueezy.com/v1/checkouts con
#   data.attributes.checkout_data.custom = {"tg": str(user_id)}  → url del checkout.
# Webhook (order_created): verifica X-Signature = HMAC-SHA256(segreto, corpo) e,
#   se data.attributes.status == "paid", chiama send_pro(bot, int(meta.custom_data.tg)).
def lemon_ok(body: bytes, signature: str) -> bool:
    mac = hmac.new(os.environ["LEMON_WEBHOOK_SECRET"].encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(mac, signature)

# PayPal: POST /v2/checkout/orders con purchase_units[0].custom_id = str(user_id) e
#   return_url verso il server del bot → link "payer-action" all'utente. Al ritorno:
#   POST /v2/checkout/orders/{id}/capture; se status == "COMPLETED", legge
#   purchase_units[0].payments.captures[0].custom_id e chiama send_pro.
```

## Note
- Variabili d'ambiente del bot: `UNLOCK_PRIVATE_KEY` (già presente), `LEMON_API_KEY`,
  `LEMON_WEBHOOK_SECRET`, `LEMON_STORE_ID`, `LEMON_VARIANT_ID`, `PAYPAL_CLIENT_ID`,
  `PAYPAL_SECRET`. Mai nel repository.
- Lemon Squeezy e PayPal richiedono un piccolo server HTTPS per webhook e ritorno.
  Le Stars no: bastano gli handler del bot.
- Rimborsi: con Stars `refund_star_payment`; il codice già dato resta valido (non c'è
  revoca offline), quindi rimborsa solo casi reali.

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
