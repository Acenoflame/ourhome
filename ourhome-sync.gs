/**
 * OurHome — sincronizzazione
 *
 * Questo script gira sui server di Google, dentro il TUO account.
 * Tiene un file JSON nel tuo Drive e lo unisce con quello che gli mandano
 * i due telefoni. Non serve nessun progetto Google Cloud, nessun OAuth,
 * nessun PC acceso.
 *
 * INSTALLAZIONE
 *  1. script.google.com → Nuovo progetto, incolla questo file.
 *  2. Cambia TOKEN con una stringa lunga a caso, la stessa che metterai
 *     nell'app su tutti e due i telefoni. Cambialo NELL'EDITOR di Apps
 *     Script, non in questo file: se finisce in un repository pubblico
 *     chiunque puo' leggerlo, ed e' l'unica cosa che protegge i dati.
 *  3. Esegui una volta la funzione `setup`: Google ti chiede di autorizzare
 *     l'accesso al tuo Drive. È il tuo account che autorizza se stesso.
 *  4. Distribuisci → Nuova distribuzione → tipo "App web":
 *       Esegui come: Io
 *       Chi ha accesso: Chiunque
 *     Copia l'URL che finisce con /exec e incollalo nell'app.
 *
 * "Chiunque" vuol dire chiunque abbia l'URL: la protezione è il TOKEN.
 * Non pubblicare quell'URL da nessuna parte.
 *
 * Dopo ogni modifica allo script serve una NUOVA distribuzione (oppure
 * Gestisci distribuzioni → Modifica → Versione: nuova), altrimenti l'app
 * continua a parlare con la versione vecchia.
 */

var TOKEN = 'CAMBIAMI-metti-qui-una-stringa-lunga-a-caso';
var FILENAME = 'ourhome-data.json';

/** Eseguila a mano una volta per autorizzare lo script e creare il file. */
function setup() {
  var f = getFile();
  Logger.log('File pronto: ' + f.getName() + ' — ' + f.getUrl());
  Logger.log('Movimenti presenti: ' + Object.keys(readDb(f).mov).length);
}

function doGet(e) { return handle(e); }
function doPost(e) { return handle(e); }

function handle(e) {
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }
    var token = body.token || (e && e.parameter && e.parameter.token) || '';
    if (token !== TOKEN) return out({ error: 'token' });

    var lock = LockService.getScriptLock();
    // se l'altro telefono sta scrivendo proprio adesso, aspetta il suo turno
    if (!lock.tryLock(20000)) return out({ error: 'occupato, riprova' });
    try {
      var file = getFile();
      var db = readDb(file);
      var changed = false;
      if (body.db && body.db.mov) {
        var r = merge(db, body.db);
        changed = (r.added + r.updated) > 0;
        if (changed) file.setContent(JSON.stringify(db));
      }
      return out({ ok: true, db: db, applied: changed });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return out({ error: String(err) });
  }
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function getFile() {
  var it = DriveApp.getFilesByName(FILENAME);
  while (it.hasNext()) {
    var f = it.next();
    if (!f.isTrashed()) return f;
  }
  return DriveApp.createFile(FILENAME, JSON.stringify(blank()), MimeType.PLAIN_TEXT);
}

function blank() {
  return { v: 1, rev: 0, names: { a: 'Persona A', b: 'Persona B' }, cats: [], mov: {}, prj: {} };
}

function readDb(file) {
  try {
    var db = JSON.parse(file.getBlob().getDataAsString());
    if (!db || typeof db !== 'object' || !db.mov) return blank();
    if (!db.names) db.names = blank().names;
    if (!db.cats) db.cats = [];
    if (!db.prj) db.prj = {};
    return db;
  } catch (e) {
    // un file illeggibile non deve cancellare i dati dei telefoni:
    // si riparte da vuoto e il primo push li riporta tutti
    return blank();
  }
}

/** Stessa regola del client: per ogni record vince la revisione piu' recente.
    Due insiemi: mov (movimenti) e prj (progetti). */
function merge(into, from) {
  var added = 0, updated = 0;
  var colls = ['mov', 'prj'];
  for (var c = 0; c < colls.length; c++) {
    var k = colls[c];
    if (!into[k]) into[k] = {};
    var src = from[k] || {};
    var ids = Object.keys(src);
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i], inc = src[id], cur = into[k][id];
      if (!inc || typeof inc !== 'object') continue;
      if (!cur) { into[k][id] = inc; added++; }
      else if ((Number(inc.rev) || 0) > (Number(cur.rev) || 0)) { into[k][id] = inc; updated++; }
    }
  }
  if ((Number(from.rev) || 0) > (Number(into.rev) || 0)) {
    if (from.names) into.names = from.names;
    if (from.cats && from.cats.length) into.cats = from.cats;
    into.rev = Number(from.rev) || 0;
  }
  return { added: added, updated: updated };
}

/** Controllo che la fusione si comporti come deve. Eseguila a mano. */
function testMerge() {
  var a = { rev: 1, names: { a: 'X', b: 'Y' }, cats: ['uno'], mov: { m1: { id: 'm1', rev: 5, amount: 10 } }, prj: {} };
  var b = { rev: 2, names: { a: 'P', b: 'Q' }, cats: ['due'], mov: {
    m1: { id: 'm1', rev: 9, amount: 99 },   // piu' recente: deve vincere
    m2: { id: 'm2', rev: 1, amount: 7 },    // nuovo: deve entrare
    m3: { id: 'm3', rev: 3, del: true }     // cancellazione: deve entrare come tombstone
  }, prj: { p1: { id: 'p1', rev: 1, name: 'Bagno' } } };
  var r = merge(a, b);
  var ok = a.mov.m1.amount === 99 && a.mov.m2 && a.mov.m3.del === true && a.prj.p1 &&
           a.names.a === 'P' && a.cats[0] === 'due' && r.added === 3 && r.updated === 1;
  // la revisione piu' vecchia non deve sovrascrivere la piu' nuova
  merge(a, { rev: 0, mov: { m1: { id: 'm1', rev: 2, amount: 1 } } });
  ok = ok && a.mov.m1.amount === 99;
  Logger.log(ok ? 'testMerge: OK' : 'testMerge: FALLITO — ' + JSON.stringify(a));
}
