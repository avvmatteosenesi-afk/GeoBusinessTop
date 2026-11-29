# GeoBusiness

Mappa per valutare la presenza di attività economiche attorno a una possibile sede. La demo pubblica parte da Prato e copre i 20 comuni della provincia di Pistoia, i 7 della provincia di Prato e i 41 della Città metropolitana di Firenze. I punti iniziali provengono dai centroidi comunali pubblicati dalla Regione Toscana al 1° gennaio 2024 (EPSG:3003, convertiti in WGS84). Prato, Agliana e Pistoia mantengono la centratura urbana originaria. La scelta precisa della sede avviene sulla mappa.

Il confronto A/B abbina analisi della stessa categoria e raggio. Individua gli elementi OSM esclusivi e comuni per tipo e ID, considerando il punto rappresentativo delle geometrie. Gli esiti e le ipotesi economiche del confronto restano nella pagina durante la sessione. La soglia di scontrini copre solo la differenza tra i canoni mensili.

[Catalogo dei comuni e dei centroidi della Regione Toscana](https://www.regione.toscana.it/-/codici-istat-e-codici-agenzia-delle-entrate-per-i-comuni-della-toscana). I dati delle attività provengono dall’archivio OpenStreetMap e, fuori copertura, da Overpass. I risultati dipendono dalla copertura dei dati e dalla disponibilità dei servizi esterni.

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


## Cartografia e demografia

Le ricerche con centro nelle tre province usano un archivio OpenStreetMap distribuito insieme al sito. La data dell’estratto è inclusa nei file e visibile nei risultati. Gli elementi OSM sono selezionati entro il raggio sul loro punto rappresentativo. L’archivio comprende anche un margine toscano attorno alle province, senza garantire la copertura oltre il confine regionale. Se il catalogo è indisponibile o il punto è esterno all’area servita, il portale tenta la ricerca Overpass. Leaflet 1.9.4 è incluso in locale con la sua licenza. Se entrambi gli sfondi stradali falliscono, la mappa visualizza comuni e perimetro delle tre province.

I dati geografici in `dati/coverage.json` e nei sette file di categoria sono © OpenStreetMap contributors e distribuiti sotto [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). È possibile ricrearli con Python, osmium e shapely:
`python3 _portal/build_catalog.py toscana-latest.osm.pbf dati`.
Fonte: [estratto Toscana di OSM France](https://download.openstreetmap.fr/extracts/europe/italy/toscana-latest.osm.pbf).

Il bacino demografico usa la [griglia nazionale ISTAT del censimento 2021](https://www.istat.it/notizia/statistiche-sulla-popolazione-per-griglia-regolare/). Il portale calcola la quota di ciascuna cella da 1 km² compresa nel cerchio, assume popolazione uniforme nella cella e arrotonda il totale. La base demografica include celle italiane oltre i confini provinciali e regionali. Le celle mancanti impediscono la stima. Le coordinate del centro sono interpolate in EPSG:3035. Il profilo comprende il totale e le stime per 0–14, 15–64 e 65 anni e oltre. La fonte e l’anno restano visibili. Il modulo dell’indice usa questa stima e accetta una fonte alternativa documentata. Gli indicatori qualitativi restano facoltativi. L’indice è sperimentale.

L’estrazione della griglia ufficiale è riproducibile con Python e GDAL:
`python3 _portal/build_population.py dati/popolazione.json`.
