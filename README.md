# GeoBusiness

Mappa per valutare la presenza di attività economiche attorno a una possibile sede. La demo pubblica parte da Prato e copre i 20 comuni della provincia di Pistoia, i 7 della provincia di Prato e i 41 della Città metropolitana di Firenze. I punti iniziali provengono dai centroidi comunali pubblicati dalla Regione Toscana al 1° gennaio 2024 (EPSG:3003, convertiti in WGS84). Prato, Agliana e Pistoia mantengono la centratura urbana originaria. La scelta precisa della sede avviene sulla mappa.

Il confronto A/B abbina analisi della stessa categoria e raggio. Individua gli elementi OSM esclusivi e comuni per tipo e ID, considerando il punto rappresentativo delle geometrie. Gli esiti e le ipotesi economiche del confronto restano nella pagina durante la sessione. La soglia di scontrini copre solo la differenza tra i canoni mensili.

[Catalogo dei comuni e dei centroidi della Regione Toscana](https://www.regione.toscana.it/-/codici-istat-e-codici-agenzia-delle-entrate-per-i-comuni-della-toscana). I dati provengono da OpenStreetMap tramite Overpass. I risultati dipendono dalla copertura dei dati e dalla disponibilità dei servizi esterni.

## Demo e portale

GitHub Pages serve la mappa dalla radice del branch main e la presentazione da `portale/`. La demo si può usare liberamente. I dati dei clienti sono gestiti da un processo Node.js distinto con SQLite, su un server con disco persistente. I file sotto `_portal/` contengono il codice del servizio. Conservare il database fuori dal repository.

La prima versione commerciale prevede una licenza a scadenza per organizzazione e un codice personale distinto per ciascun utente. Gli utenti della stessa organizzazione condividono l’archivio. Uno studio memorizza nome, note, punto selezionato, categoria e raggio. La riapertura ripristina i criteri di ricerca. Il pulsante Analizza interroga nuovamente i dati cartografici. L’attivazione e il rinnovo sono manuali.

## Avvio locale

Richiede Node.js 24 LTS con il modulo integrato node:sqlite. Dalla radice del repository, su un sistema Unix:

```sh
mkdir -p -m 700 "$HOME/geobusiness-data"
export GEOBUSINESS_DB="$HOME/geobusiness-data/portal.sqlite"
export GEOBUSINESS_ORIGIN=http://127.0.0.1:3000
node _portal/manage.mjs license studio-pilota "Studio pilota" 2027-12-31
node _portal/manage.mjs issue studio-pilota "Utente pilota"
node _portal/server.mjs
```

Aprire `http://127.0.0.1:3000/clienti/` e usare il codice appena emesso. L’amministratore lo consegna al singolo destinatario tramite un canale riservato. Il database conserva solo le impronte dei codici e delle sessioni. La data di fine comprende l’intera giornata UTC. Lo stesso comando `license` aggiorna la scadenza e conserva gli studi. Il comando `revoke ID_UTENTE` invalida il codice e le sessioni dell’utente. In caso di smarrimento, revocare il vecchio accesso ed emettere un nuovo codice.

## Esercizio

Eseguire il processo dietro un reverse proxy HTTPS sullo stesso host. Il servizio ascolta su loopback, porta 3000 o quella indicata da `PORT`. Impostare `GEOBUSINESS_ORIGIN` all’origine HTTPS pubblica senza barra finale. Usare un volume con backup SQLite coerente (backup online oppure copia a servizio fermo) e verificare il ripristino. L’URL pubblico dell’area clienti sarà `/clienti/` sul dominio del servizio. A servizio attivo, collegarlo nella sezione Area clienti della presentazione su Pages.

La sessione dura otto ore. Le operazioni private ricontrollano organizzazione e validità della licenza. Il salvataggio rileva modifiche concorrenti. I servizi cartografici esterni ricevono le richieste necessarie a mostrare la zona e a cercare le attività. Prima del lancio a pagamento definire hosting, trattamento dei dati, condizioni di fornitura e servizi cartografici adeguati al volume atteso. Prezzi, incassi e fatturazione restano da definire.

## Verifica

```sh
node --test _portal/portal.test.mjs
```
