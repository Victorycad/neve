# Stato dei lavori

Aggiornato: 1 gennaio 2027. Pagina online: https://victorycad.github.io/neve/

## Fatto

- Schede con meteo e neve a 7 giorni dei preferiti, da quattro gruppi di modelli; dettaglio ora per ora in basso e in alto.
- Catalogo di 201 comprensori in 11 zone, con ricerca e preferiti a stella. Chi apre la pagina per la prima volta sceglie i suoi.
- "Dove e quando sciare?" tra i preferiti o in una zona intera, per un giorno preciso o per la settimana. Con "Cosa conta di più?" si sceglie tra Equilibrato, Sole, Neve fresca e Neve a terra (pesi in `js/calc.js`, `PRIORITIES`).
- Giudizio sul vento: raffiche massime tra le 9 e le 16 colorate in verde (sotto 40 km/h), arancione (40–59) e rosso (da 60), in schede, ora per ora e consigli. Con il rosso il giorno è sempre "sconsigliato". Fonti e limiti nel documento di progetto.
- "Sconsigliato" solo per un ostacolo vero, scritto accanto; le giornate grigie ma sciabili sono "così così", con i motivi (poco sole, niente neve fresca).
- Skipass Dolomiti Superski: etichetta su schede, catalogo e dettaglio (31 comprensori inclusi, 11 convenzionati con 5 giornate per chi ha lo stagionale). Filtro nel catalogo e voci "Dolomiti Superski" e "Convenzionati Superski" in "Dove?". Elenchi in `js/resorts.js` (`PASSES`).
- "Guidami": parcheggi vicini alla partenza degli impianti, con indicazioni in Google Maps, Waze o Mappe di Apple (km e tempo li mostra la mappa).
- Sincronizzazione con codice personale: programma `neve` su Cloudflare Workers e database D1 `neve` (UE), piano gratuito. Codice in `server/`, indirizzo in `js/sync.js`. Il codice personale non va mai scritto in questi file, che sono pubblici. Il tasto mostra "Sincronizzato ✓" quando il dispositivo è collegato e "Sincronizza" quando non lo è o lo scambio non riesce.
- Meno richieste al servizio meteo: le schede scaricano solo la cima (il paese quando si apre "In basso"), i dati valgono 2 ore, "Aggiorna" non riscarica dati con meno di 10 minuti, le ricerche per zona restano salvate. Tempi in `js/data.js` (`FRESH`, `JUST_LOADED`).
- Neve misurata al suolo per Trentino e Alto Adige. Uso senza rete. Firma in alto a sinistra.
- Test automatici (`node --test`) e prove in Chrome a misura di Mac e telefono.
- Cartella del progetto spostata dalla Scrivania al disco esterno T9, volume `Progetti`: `/Volumes/Progetti/Claude/Neve`. Per lavorarci il disco deve essere collegato.

## Aggiornare catalogo e parcheggi

`js/catalog.js` e `js/parking.js` sono generati da `tools/catalogo.py` e poi `tools/parcheggi.py`: le istruzioni e i file da scaricare sono all'inizio degli script. I 9 comprensori di partenza sono curati a mano in `js/resorts.js`.

## Da fare

- Prova su un telefono vero.
- Tarare il punteggio dei consigli sui gusti dell'utente.
- Correggere man mano gli errori segnalati nel catalogo.

## Problemi aperti

- Gli elenchi Dolomiti Superski valgono per il 2026/27 e vanno ricontrollati ogni stagione. Il sito ufficiale blocca la lettura automatica: Padola, San Vito di Cadore, Passo Lavazè, Passo Oclini e Val Casies sono confermati da fonti turistiche o mappe 2025/26, non da una pagina ufficiale di quest'anno.
- Il catalogo non sa se un comprensorio o un impianto è aperto quest'anno.
- Parcheggi da OpenStreetMap: tariffe e posti spesso mancano; 11 comprensori non hanno parcheggi noti e portano alla partenza più bassa degli impianti.
- Le soglie del vento sono indicative: ogni impianto ha il suo regolamento, e contano anche direzione ed esposizione. Le fonti non dicono se parlano di vento medio o raffiche.
- Neve al suolo quasi assente fuori da Trentino e Alto Adige: la misura c'è per 41 comprensori su 201, gli altri restano fuori dalla classifica "Neve a terra". Manca una fonte aperta per le altre regioni.
- Il servizio meteo gratuito ha limiti al minuto, all'ora e al giorno per connessione (600, 5.000, 10.000). Un comprensorio pesa circa 9 (stima): cercare in più zone grandi nello stesso minuto può ancora superarli. Nelle prove ripetute usare dati simulati.
- Senza rete, "In basso" si vede solo se è stato aperto nelle ultime 2 ore.
- Un codice di sincronizzazione non si può revocare dalla pagina.
- Il programma su Cloudflare non si aggiorna da GitHub: dopo una modifica a `server/worker.js` va ripubblicato.
