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

Le ricerche con centro nelle tre province usano un archivio OpenStreetMap distribuito insieme al sito. La data dell’estratto è inclusa nei file e visibile nei risultati. Gli elementi OSM sono selezionati entro il raggio sul loro punto rappresentativo. L’archivio comprende anche un margine toscano attorno alle province, senza garantire la copertura oltre il confine regionale. Se il catalogo è indisponibile o il punto è esterno all’area servita, le categorie OSM basate su un singolo tag tentano una ricerca Overpass. Leaflet 1.9.4 è incluso in locale con la sua licenza. Se entrambi gli sfondi stradali falliscono, la mappa visualizza comuni e perimetro delle tre province.

I dati geografici in `dati/coverage.json` e nei tredici file di categoria sono © OpenStreetMap contributors e distribuiti sotto [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). È possibile ricrearli con Python, osmium e shapely:
`python3 _portal/build_catalog.py toscana-latest.osm.pbf dati`.
Fonte: [estratto Toscana di OSM France](https://download.openstreetmap.fr/extracts/europe/italy/toscana-latest.osm.pbf).

Il bacino demografico usa la [griglia nazionale ISTAT del censimento 2021](https://www.istat.it/notizia/statistiche-sulla-popolazione-per-griglia-regolare/). Il portale calcola la quota di ciascuna cella da 1 km² compresa nel cerchio, assume popolazione uniforme nella cella e arrotonda il totale. La base demografica include celle italiane oltre i confini provinciali e regionali. Le celle mancanti impediscono la stima. Le coordinate del centro sono interpolate in EPSG:3035. Il profilo comprende il totale e le stime per 0–14, 15–64 e 65 anni e oltre. La fonte e l’anno restano visibili. Il modulo dell’indice usa questa stima e accetta una fonte alternativa documentata. Gli indicatori qualitativi restano facoltativi. L’indice è sperimentale.

L’estrazione della griglia ufficiale è riproducibile con Python e GDAL:
`python3 _portal/build_population.py dati/popolazione.json`.

Il filtro iniziale unisce le tredici categorie per identificativo OSM. Il registro dei pubblici esercizi del Comune di Firenze si consulta a parte perché contiene anche posizioni senza denominazione commerciale. La sua fonte è il [catalogo open data comunale](https://opendata.comune.fi.it/page_dataset_show?id=5c136300-59a8-4637-a29b-2d53bcf09e4a), CC BY 4.0. Le coordinate EPSG:3003 sono convertite in WGS84.

Il catalogo economico in `dati/fatturati.json` associa ciascuna sede a un dato per esercizio, perimetro, voce contabile e fonte. Le sedi possono condividere lo stesso bilancio. Il collegamento ai punti cartografici usa un identificativo OSM verificato, quando disponibile. Le sedi documentate prive di collegamento cartografico restano consultabili nella sezione Fatturati. Le schede di repertori secondari sono riconoscibili nella descrizione della fonte.

### Attività aggiuntive da Overture Maps Places

La ricerca normale integra le posizioni OSM con le sedi commerciali della release Overture 2026-11-18.0 entro i confini di Pistoia, Prato e Firenze. Il catalogo aggiuntivo comprende sedi con nome, categoria pertinente, stato `open` e confidence di almeno 0,80. Lo stato di apertura è quello della fonte. Il confronto spaziale normalizza i nomi e valuta distanze, somiglianza e, dove disponibile, indirizzo. Possono rimanere duplicati, attività cessate e omissioni. Le schede OSM mantengono gli identificativi usati dai fatturati. Nel registro comunale di Firenze le posizioni continuano a essere consultabili separatamente.

I settori in `dati/esercizi` sono selezionati per intersezione con il bacino e poi filtrati per distanza. Per rigenerarli dalla radice del progetto, installare pyarrow, shapely e rapidfuzz e passare allo script le partizioni GeoParquet del [catalogo Overture](https://stac.overturemaps.org/2026-11-18.0/places/place/collection.json) che intersecano le tre province. Per questa release la partizione è 00009.

```sh
python3 _portal/build_places.py part-00009-*.parquet --release 2026-11-18.0 --data dati
```

Overture Maps Foundation. I dati selezionati provengono da Meta, Microsoft, BrightQuery, OpenTravel Alliance, PinMeTo, Uberall e AllThePlaces. Lo script accetta esclusivamente record con apporti CDLA Permissive 2.0 e CC0 1.0. Il testo CDLA è distribuito con i dati. [Attribuzioni di Overture](https://docs.overturemaps.org/attribution/#places) · [CDLA](dati/esercizi/LICENZA.txt) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/). La compilazione riconciliata con OSM è resa disponibile sotto ODbL 1.0.
