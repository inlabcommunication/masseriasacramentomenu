# Le Feste in Masseria · Masseria Sacramento

Prenotazioni con **link di pagamento dell'acconto** per:

- **Pranzo di Natale** (25 dicembre)
- **Cenone di San Silvestro** (31 dicembre)
- **Pranzo di Capodanno** (1 gennaio 2027)

## Come funziona

1. Lo staff entra in **`/admin`**, sceglie la festa, scrive nome, telefono, adulti e menù baby.
   La dashboard calcola totale e acconto (l'acconto si può cambiare a mano) e crea un link.
2. Il link (`/p/<codice>`) si invia al cliente su **WhatsApp** (messaggio già scritto) o si copia.
3. Il cliente apre il link e vede: *"Ciao Mario, stai prenotando il Pranzo di Natale"*,
   quante persone, totale, il **menù** della festa e l'acconto da versare. Preme **Paga**.
4. Paga con carta su Stripe e torna sulla sua pagina, che mostra **Prenotazione confermata**.
   In dashboard la prenotazione diventa **Acconto pagato**. Il giorno della festa si preme **€ Saldato**.

## Struttura

```
index.html            Vetrina: le tre feste, chiama o scrivi su WhatsApp
p.html                Pagina del cliente (riepilogo, menù, pagamento) — servita su /p/<codice>
admin/index.html      Area staff: nuovo link, prenotazioni, feste e menù, impostazioni
api/checkout.js       Crea il pagamento Stripe: l'importo lo legge dalla prenotazione salvata
api/verify.js         Al ritorno da Stripe controlla il pagamento e segna "pagato"
api/_fs.js            Lettura/scrittura delle prenotazioni su Firestore lato server
assets/js/db.js       Accesso a Firestore (API REST)
assets/js/feste.js    Feste, menù e prezzi di partenza, calcoli
assets/js/admin.js    Logica della dashboard
assets/js/cliente.js  Logica della pagina del cliente
assets/js/decor.js    Luci e neve
assets/css/           base.css (colori e decorazioni), admin.css, cliente.css
```

Dati su Firestore (progetto `sacramentoanticipo`, regole in `firestore.rules`):

- `config/natale2026`: feste, prezzi, acconti, capienze, menù, telefono, password (hash).
- `feste2026/<codice>`: una prenotazione per ogni link. Il codice è casuale (22 caratteri).


## Stati di una prenotazione

| Stato | Significato |
|---|---|
| In attesa di pagamento | link creato, il cliente non ha ancora pagato |
| Acconto pagato | pagato online (oppure segnato a mano, es. bonifico) |
| Saldato | il cliente ha pagato il resto in masseria |
| Annullato | il link non permette più di pagare |

## Pagamento con Stripe

1. Su Stripe copia la **chiave segreta** (`sk_live_…`, oppure `sk_test_…` per le prove).
2. Su Vercel → progetto → *Settings → Environment Variables* aggiungi `STRIPE_SECRET_KEY`. Poi fai un nuovo deploy.

Finché la chiave non c'è, il cliente vede il riepilogo e il menù, ma premendo *Paga* gli viene
detto di chiamare la masseria.

Se un cliente paga ma chiude la pagina prima di tornare sul sito, la prenotazione resta
*in attesa*: controlla su Stripe e usa **⋯ → Segna acconto pagato**.

## Password

Predefinita: **`sacramento2026`**. Cambiala da *Impostazioni → Cambia password*.

## Prova in locale

```bash
python3 -m http.server 8080
```

Apri `http://localhost:8080/admin/`. La pagina del cliente in locale si apre con
`http://localhost:8080/p.html?id=<codice>`. I pagamenti funzionano solo su Vercel.

## Sicurezza: da sapere

- **Regole Firestore** (`firestore.rules`, da incollare in Firebase → Firestore → Regole): aperte solo
  sulla configurazione e sulle prenotazioni, tutto il resto è chiuso. Chi conosce il progetto può però
  leggere e modificare prenotazioni e configurazione. Passo consigliato: Firebase Authentication per lo
  staff e regole chiuse (le prenotazioni si leggerebbero solo tramite il server).
- **Password staff** salvata come hash, ma il controllo avviene nel browser.
- Le pagine `/p/…` e `/admin` non vengono indicizzate dai motori di ricerca.
