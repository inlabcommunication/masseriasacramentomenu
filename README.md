# Le Feste in Masseria · Masseria Sacramento

Sito con prenotazione **con acconto online** per:

- **Pranzo di Natale** (25 dicembre)
- **Cenone di San Silvestro** (31 dicembre)
- **Pranzo di Capodanno** (1 gennaio 2027)

Il cliente sceglie la festa e il numero di persone, vede il menù e paga **solo l'acconto**.
Il resto lo salda in masseria il giorno della festa. Lo staff gestisce tutto dalla dashboard.

È nato dal progetto della Festa della Birra: usa la stessa struttura, lo stesso Firebase e
la stessa dashboard. Le prenotazioni della Festa della Birra restano nella scheda **Clienti**.

---

## 1. Struttura

```
index.html            Pagina pubblica: feste, menù, come funziona l'acconto, prenotazione
grazie.html           Conferma / "biglietto" con totale, acconto versato e saldo
admin/login.html      Accesso staff
admin/dashboard.html  Dashboard: capienza per festa, prenotazioni, aggiunta da telefono, impostazioni
api/checkout.js       Crea il pagamento Stripe dell'acconto (importo calcolato dal server)
api/verify.js         Verifica con Stripe che l'acconto sia stato pagato
api/_config.js        Legge prezzi e acconti da Firestore, per il server
assets/js/storage.js  Dati (Firestore + fallback locale), menù e prezzi di partenza
```

Password staff predefinita: **`sacramento2026`**. Cambiala da *Impostazioni → Accesso dashboard*.

---

## 2. Feste, prezzi, acconti e menù

Si modificano tutti da **Dashboard → Impostazioni → Feste e menù**:
nome, data, orario, prezzo adulto e bambino, **acconto** adulto e bambino, capienza e menù.

Scrivi il menù così:

```
# Antipasti
Burrata pugliese con pomodorini secchi
Pettole calde
# Primi
Orecchiette al ragù di braciole
> Acqua, vino della casa e caffè inclusi
```

- `# ...` è il titolo di una portata
- ogni riga è un piatto
- `> ...` è una nota in fondo al menù

> ⚠️ Menù e prezzi di partenza sono **di esempio**: sostituiscili con quelli veri prima di pubblicare.

Ogni festa ha la **sua capienza**. Occupano un posto le prenotazioni con *acconto versato*,
*acconto da versare* e *saldato*. Quelle online *in attesa* (pagamento non completato) non contano.

---

## 3. Pagamento dell'acconto con Stripe

L'importo **lo calcola il server**, leggendo prezzi e acconti dalla dashboard.
Il browser del cliente invia solo la festa scelta e il numero di persone.
Non servono più i Price ID di Stripe.

1. Su Stripe copia la **chiave segreta** (`sk_live_…`, oppure `sk_test_…` per le prove).
2. Su Vercel → progetto → *Settings → Environment Variables* aggiungi
   `STRIPE_SECRET_KEY` = la chiave segreta. Poi fai un nuovo deploy.
3. Apri la dashboard almeno una volta: al primo accesso salva in Firestore la configurazione
   delle feste, che il server usa per calcolare l'acconto.
4. In *Impostazioni → Pagamenti online* spunta **Attiva il pagamento dell'acconto con Stripe**.

Dopo il pagamento Stripe riporta il cliente su `/grazie`. La pagina chiede al server
(`/api/verify`) se il pagamento è andato a buon fine e solo allora segna
**Acconto versato**. Non basta più aprire `/grazie` per risultare pagati.

Le altre due modalità restano:

- **Payment Link**: un link `https://buy.stripe.com/…` a importo fisso. Lo staff deve
  controllare il pagamento.
- **Nessun pagamento online**: la prenotazione viene registrata come **acconto da versare**.

Se un cliente paga ma chiude la pagina prima di tornare su `/grazie`, la prenotazione resta
*in attesa*. In quel caso controlla Stripe e premi **✓ Acconto** in dashboard.

---

## 4. Dashboard

- **Prenotazioni**: capienza separata per ogni festa; numero di prenotazioni per stato;
  acconti incassati e somma ancora da incassare in masseria; filtri; esportazione CSV.
  Su ogni riga ci sono i pulsanti:
  - **✓ Acconto**: l'acconto è arrivato
  - **€ Saldato**: il giorno della festa il cliente ha pagato il resto
  - modifica ed elimina
- **Clienti**: lo storico delle feste passate (compresa la Festa della Birra).
- **+ Aggiungi (telefono)**: prenotazioni prese al telefono o in masseria, con totale e acconto
  calcolati in automatico.
- **Impostazioni**: feste e menù, età dei bambini, telefono, testo delle condizioni
  dell'acconto, pagamenti, Meta Pixel e password.

---

## 5. Prova in locale

```bash
python3 -m http.server 8080
```

Poi apri `http://localhost:8080/index.html`. Pagamenti Stripe e URL brevi (`/grazie`,
`/admin`) funzionano solo su Vercel, oppure con `vercel dev`.

## 6. Deploy su Vercel

Importa la cartella o il repository su Vercel. `vercel.json` gestisce gli URL brevi.
Il pacchetto `stripe` per le funzioni in `api/` si installa automaticamente.

---

## 7. Sicurezza: da sapere

- **Regole Firestore aperte.** Il progetto usa regole aperte (`allow read, write: if true`).
  Chiunque conosca il progetto Firebase può leggere e modificare prenotazioni e configurazione.
  Per le feste ci sono dati personali (nomi, telefoni, note sulle allergie), quindi il passo
  successivo consigliato è aggiungere **Firebase Authentication** per lo staff e chiudere le regole.
- **Password staff.** Ora è salvata come *hash*, non più in chiaro. Il controllo però avviene
  ancora nel browser: protegge dagli sguardi, non da un attacco mirato.
- **Importo dell'acconto pagato.** È registrato in dashboard come *Acconto versato*: se non
  corrisponde a quello atteso, verifica su Stripe.

## 8. Checklist prima di pubblicare

- [ ] Menù, prezzi, acconti, orari e capienze veri in *Feste e menù*.
- [ ] Testo delle condizioni dell'acconto (rimborsi e disdette) deciso dalla masseria.
- [ ] `STRIPE_SECRET_KEY` su Vercel e pagamento online attivato in dashboard.
- [ ] Password staff cambiata.
- [ ] Prova completa con chiave `sk_test_`: prenotazione → pagamento → `/grazie` → riga
      "Acconto versato" in dashboard.
