# OurHome

Le finanze di due persone che vivono insieme: movimenti condivisi e personali,
quote di competenza, saldo di chi deve cosa a chi.

App a pagina singola, senza build e senza dipendenze. I dati stanno sul telefono
e si sincronizzano attraverso uno script che gira su Google e tiene un file su Drive.

## File

| File | Cosa fa |
|---|---|
| `index.html` | tutta l'app: interfaccia, modello dati, calcolo del saldo |
| `ourhome-sync.gs` | lo script da incollare su Apps Script, con le istruzioni in cima |
| `manifest.webmanifest`, `sw.js`, `icon-*.png` | quello che serve per installarla come app sul telefono |

## Pubblicare su GitHub Pages

```powershell
gh repo create ourhome --public --source . --push
```

Poi nel repository: **Settings → Pages → Source: Deploy from a branch → main / (root)**.
Dopo un minuto l'app è su `https://<tuo-utente>.github.io/ourhome/`.

Il repository va **pubblico**: GitHub Pages sui repository privati richiede un piano a
pagamento. Nel codice non c'è niente di segreto — indirizzo dello script e token si
inseriscono dentro l'app e restano nel telefono.

> **Non committare mai il token vero dentro `ourhome-sync.gs`.** Quel valore va
> cambiato nell'editor di Apps Script, non nel file qui. In un repository pubblico
> chiunque lo leggerebbe, e il token è l'unica cosa che protegge i vostri dati.

## Sincronizzazione

Istruzioni complete in cima a `ourhome-sync.gs`. In breve:

1. script.google.com → nuovo progetto → incolla il file.
2. Cambia `TOKEN` con una stringa lunga a caso.
3. Esegui `setup` (autorizza l'accesso al tuo Drive) e poi `testMerge` (deve loggare `OK`).
4. Distribuisci → App web → *Esegui come: Io*, *Chi ha accesso: Chiunque* → copia l'URL `/exec`.
5. Nell'app: **Altro → Sincronizzazione**, incolla URL e token. Stessi valori sui due telefoni.

Dopo ogni modifica allo script serve una **nuova distribuzione**, altrimenti l'app
continua a parlare con la versione vecchia.

Come funziona: scambio di stato completo a ogni sincronizzazione. Il telefono manda
tutto, lo script unisce nel file e restituisce l'unione, il telefono unisce a sua volta.
Per ogni movimento vince la revisione più recente; le cancellazioni viaggiano come
lapidi, quindi quello che cancelli non resuscita al giro dopo. Una sincronizzazione
persa non lascia buchi: la successiva recupera.

L'app sincronizza all'apertura, quando torna in primo piano, ogni minuto mentre resta
aperta davanti, e qualche secondo dopo ogni modifica. Il pulsante **↻** in alto la forza
a mano. Non c'e' niente da scaricare o reimportare: quello che inserisce un telefono
compare sull'altro da solo.

## Installare sul telefono

Android, Chrome: apri l'indirizzo → menu **⋮** → *Installa app* (o *Aggiungi a schermata Home*).
Poi **Altro → Impostazioni** per mettere i due nomi e dire chi sei su quel telefono.

## Importare ed esportare

**Altro → Importa estratto conto** legge un CSV della banca o della carta. Indovina il
delimitatore, le tre colonne che servono (data, descrizione, importo), il formato di data
e il formato dei numeri, e la categoria dalla descrizione. Poi mostra le righe una per una:
si spunta cosa importare e si dice riga per riga se è condivisa o personale, perché quella
è l'unica cosa che il file non può sapere.

Ogni movimento importato porta con sé un'impronta (`src`: data, importo, inizio della
descrizione). Reimportando lo stesso file le righe già presenti vengono riconosciute e
partono spente, quindi non si raddoppia niente.

Se nel file non c'è nessun importo negativo, tutte le righe diventano uscite; altrimenti
il segno decide: negativo uscita, positivo entrata.

**Altro → Backup e trasferimento** scarica due file: `.json` è il backup completo che si
può reincollare nello stesso riquadro per rimettere tutto a posto, `.csv` è il foglio di
calcolo con una riga per movimento e le quote già divise fra i due (punto e virgola e BOM,
così Excel in italiano lo apre in colonne senza chiedere niente).

## Modello dati

Le due persone sono `a` e `b` in modo assoluto: "io" e "l'altra persona" sono solo
etichette a schermo, perché lo stesso archivio viene letto da due telefoni diversi.

Due insiemi di record si sincronizzano con la stessa regola: `mov` e `prj`.

```js
mov[id] = {
  id, rev, del,                       // sincronizzazione: id stabile, revisione, lapide
  type: "expense"|"income"|"settlement"|"allocation",
  date: "YYYY-MM-DD", desc, amount, cat,
  scope: "shared"|"personal",
  payer: "a"|"b",                     // chi paga
  shareA: 0..100,                     // solo se condiviso: quota di competenza di A
  owner: "a"|"b",                     // solo se personale: di chi e'
  project }                           // facoltativo, obbligatorio sugli accantonamenti

prj[id] = { id, rev, del, name, budget, monthly, due, note, done }
```

**L'accantonamento** sono soldi messi via davvero, quindi non e' una uscita: sul saldo
pesa come una spesa — chi mette via piu' della sua quota diventa creditore — ma resta
fuori dalle uscite del conto personale, perche' quei soldi ci sono ancora.

I numeri di un progetto (speso, accantonato, disponibile) si ricavano dai suoi movimenti
a ogni render: nessun totale memorizzato, quindi nessun totale che va fuori sincrono.

Il saldo lo calcola `delta()`: chi paga anticipa l'intero importo, la parte che non gli
compete diventa credito. Un rimborso è un movimento la cui competenza è al 100% di chi
riceve. All'avvio l'app verifica il saldo, i conti personali, quelli di progetto e l'unione
dei dati, e protesta in console se qualcosa sbaglia.

## Cosa manca

Risparmi, Previsioni, Ricorrenze e l'importazione delle ricevute dalla posta.
Nella schermata Altro sono segnaposto dichiarati.
