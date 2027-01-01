# Neve: progetto

Data: 1 gennaio 2027. Stato: approvato il 1 gennaio 2027.

## Scopo

Una pagina personale che con un click mostra meteo e neve sui comprensori preferiti, per capire dove e quando andare a sciare o fare snowboard. Si usa su Mac e telefono.

## Cosa si vede

**Elenco.** Una scheda per comprensorio, con:

- meteo di oggi: cielo, temperatura minima e massima, temperatura percepita, vento e raffiche, pioggia, ore di sole;
- neve prevista nelle prossime 48 ore e in 3 giorni, con intervallo tra i modelli e affidabilità;
- striscia dei 7 giorni: cielo, temperature, neve, pioggia, vento;
- giorno migliore evidenziato.

L'ordine iniziale è per neve in arrivo; si può passare a "meteo migliore" o "nome".

**Dettaglio** (click sulla scheda). Ora per ora, con scelta tra paese e cima: cielo, temperatura reale e percepita, pioggia, neve, vento e raffiche, nuvolosità, umidità, visibilità, zero termico, indice UV. Inoltre alba e tramonto, valori dei singoli modelli, link al sito del comprensorio e al bollettino valanghe.

**Dove e quando sciare?** (aggiunta chiesta dall'utente durante la costruzione). Si selezionano i comprensori, con "Seleziona tutti". La pagina confronta ogni comprensorio in ognuno dei 7 giorni e risponde con: la scelta migliore (dove e quale giorno), i giorni consigliati per ogni comprensorio selezionato e il posto migliore giorno per giorno, sempre con il motivo. Si può scegliere una data precisa: in quel caso la risposta riguarda solo quel giorno, con la classifica di tutti i comprensori selezionati. I nomi nei risultati sono cliccabili e aprono la scheda sul giorno indicato; chiudendola si torna ai risultati. Oltre i 3 giorni segnala che è una tendenza.

**Aggiungi e togli.** "+ Aggiungi": si cerca il nome, si sceglie la località, si indica la quota della cima. La quota del paese arriva dalla ricerca. Ogni scheda si può togliere; "Ripristina" riporta la lista di base.

## Comprensori di base

1. Bellamonte – Moena (Alpe Lusia), scheda unica
2. Passo San Pellegrino
3. Obereggen
4. Alpe Cermis
5. Tre Cime (zona Sesto / Monte Elmo)
6. Cervinia
7. Zermatt
8. Plan de Corones
9. Madonna di Campiglio

Coordinate e quote sono verificate su OpenStreetMap.

## Dati

Fonte: Open-Meteo, gratuito per uso non commerciale, senza registrazione.

| Modello | Uso |
|---|---|
| MeteoSvizzera ICON-CH1 | circa 1,5 giorni |
| MeteoSvizzera ICON-CH2 | circa 5 giorni |
| ItaliaMeteo ICON-2I | circa 3 giorni |
| DWD ICON-D2 | circa 2 giorni |
| ECMWF IFS | tutti i 7 giorni |

Regole:

- CH1 e CH2 contano come un solo modello: CH1 finché disponibile, poi CH2.
- Per ogni ora si usa la mediana dei modelli disponibili. Per il simbolo del cielo si usa il modello più dettagliato disponibile, nell'ordine della tabella.
- I totali (neve, pioggia) sono la mediana dei totali dei singoli modelli che coprono tutto il periodo.
- L'intervallo della neve va dal totale più basso al più alto tra i modelli che coprono tutto il periodo.
- Un dato che un modello non fornisce si prende dagli altri. Se manca in tutti, si usa il valore `best_match` di Open-Meteo; se manca anche lì, si mostra "n.d.", mai zero.
- Affidabilità della neve: ALTA se la differenza tra i modelli è al massimo 3 cm o il 30% della mediana; MEDIA fino a 10 cm o al 70%; BASSA oltre. Con un solo modello si scrive "tendenza".
- Giorno migliore: punteggio sulle ore 9-16 in cima. Premia sole e neve fresca delle 24 ore precedenti; con nuvolosità dall'80% in su il sole vale metà ("sole velato"); dalle 11 in poi non propone più il giorno corrente; penalizza raffiche da 40 km/h, pioggia, scarsa visibilità e freddo percepito sotto -20 °C. È un'indicazione, con il motivo scritto accanto. "Sconsigliato" si usa solo per un ostacolo vero (raffiche da 60 km/h, almeno 5 mm di pioggia, visibilità media sotto 1 km, percepiti sotto -25 °C); una giornata grigia ma sciabile è "così così".
- Colore delle raffiche, massime tra le 9 e le 16: verde sotto 40 km/h, arancione da 40 a 59, rosso da 60. Non esiste un limite unico di legge: ogni impianto ha il suo regolamento. Fonti: [SRF](https://www.srf.ch/news/schweiz/gondelabsturz-engelberg-koennte-ursache-sein-wie-seilbahnen-mit-starkem-wind-umgehen) (preavviso a 40, allarme a 60), [esperto altoatesino citato da Heidelberg24](https://www.heidelberg24.de/welt/wind-geschwindigkeit-ratschings-blosegg-sessellift-unfall-sturm-suedtirol-diskussionen-skifahren-zr-92745071.html) (stop da 60), [Levi](https://www.levi.fi/en/news-and-stories/levis-gondolas-and-chairlifts-how-we-ensure-a-safe-lift-ride/) (chiusura a circa 54 con vento sfavorevole). Le fonti non precisano se parlano di vento medio o raffiche: applicarle alle raffiche è una scelta prudente.

**Neve al suolo.** Dati misurati leggibili dalla pagina: Meteotrentino (Trentino) e Provincia di Bolzano (Alto Adige). Lo SLF svizzero non consente la lettura diretta dal browser e per la Valle d'Aosta non c'è una fonte aperta trovata: per Cervinia e Zermatt resta il link ufficiale. Il dato riporta stazione, quota e data; oltre 7 giorni non viene mostrato.

## Approcci considerati

- **Pagina su GitHub Pages (scelta).** Gratis e uguale su Mac e telefono; è visibile a chi ha l'indirizzo.
- **File sul Mac.** Privato e semplice, ma scomodo dal telefono.
- **App per telefono.** Molto più lavoro senza vantaggi per questo uso.

## Vincoli e decisioni tecniche

- HTML, CSS e JavaScript semplici, senza programmi da installare. L'unico server è il piccolo archivio della sincronizzazione.
- Repository GitHub pubblico; nessuna password, chiave o dato personale nei file.
- Preferiti salvati nel browser e, se l'utente collega i dispositivi, sincronizzati con un codice personale (aggiunta del 1 gennaio 2027). Per ogni comprensorio vince la modifica più recente. Nel database c'è solo l'impronta del codice. Chi riceve solo l'indirizzo parte dalla lista di base e ha una lista propria.
- Testi in italiano, leggibile su telefono, tema chiaro e scuro.
- Icona per la schermata Home del telefono.
- Aggiornamento all'apertura (se i dati hanno più di 2 ore) e con un pulsante (se hanno più di 10 minuti). Ora dell'ultimo aggiornamento sempre visibile.
- Senza rete si mostrano gli ultimi dati salvati, con la loro ora. Se un modello non risponde, la pagina funziona con gli altri e lo segnala.

## Fuori dal progetto

Piste e impianti aperti, webcam, notifiche, account, valutazione del rischio valanghe.

## Come si verifica

- Test automatici sui calcoli: mediana, intervallo, dati mancanti, affidabilità, giorno migliore.
- Confronto di alcuni valori con la risposta diretta di Open-Meteo.
- Prova di aggiunta, rimozione, ripristino e assenza di rete.
- Controllo a dimensioni Mac e telefono.

## Aggiunta: catalogo, preferiti e Guidami (approvata il 1 gennaio 2027)

- La pagina iniziale mostra solo i preferiti. "+ Aggiungi" apre il catalogo per zone, con ricerca e stella. I nuovi visitatori partono senza preferiti; chi usava già la pagina conserva i suoi.
- "Dove e quando sciare?" lavora sui preferiti o su una zona intera, scaricando il meteo solo quando serve.
- "Guidami" elenca i parcheggi entro 350 m dalla partenza degli impianti e apre la mappa. Chilometri e tempo li calcola la mappa, perché conosce posizione e traffico: la pagina non chiede la posizione.
- Approcci scartati: caricare il meteo di tutta Italia a ogni apertura (lento, oltre i limiti gratuiti); calcolare km e tempi dentro la pagina (servirebbe un servizio a pagamento o senza traffico, e la posizione dell'utente).
- Dati: OpenStreetMap tramite OpenSkiMap e Overpass, licenza ODbL, citati nella pagina.

## Aggiunta: skipass Dolomiti Superski (chiesta il 1 gennaio 2027)

- Ogni comprensorio può avere un'etichetta: "Dolomiti Superski" (lo skipass vale) o "Convenzione Superski" (fuori dall'area, ma lo stagionale comprende 5 giornate nei comprensori convenzionati; Superski Family escluso). Gli altri non hanno etichetta.
- Si filtra nel catalogo, anche insieme alla ricerca, e in "Dove e quando sciare?". Il filtro non segue le zone: comprende anche Gitschberg Jochtal e Val Casies, che sono in "Alto Adige".
- Convenzionati: Brentonico, Passo Brocon e gli 8 comprensori Skirama (Campiglio, Pinzolo, Folgarida-Marilleva, Pejo, Tonale, Paganella, Bondone, Folgaria-Lavarone).
- Fonti: pagine prezzi di dolomitisuperski.com per il 2026/27 (lette tramite motore di ricerca), [Skirama](https://www.skirama.it/en/info-where-we-are), mappe Dolomiti Superski 2025/26 e siti turistici locali per i comprensori piccoli.

## Aggiunta: meno richieste al servizio meteo (approvata il 1 gennaio 2027)

- Open-Meteo gratuito ammette 600 chiamate al minuto, 5.000 all'ora e 10.000 al giorno. Una richiesta pesa in base a luoghi, variabili e modelli: circa 9 chiamate per ogni quota di un comprensorio (misurato con l'intestazione `X-RateLimit-Cost`).
- La pagina chiede i dati dal dispositivo di chi la usa: le richieste di persone diverse si sommano solo se condividono la connessione.
- Le schede scaricano solo la cima. La quota del paese si scarica aprendo "In basso", quindi senza rete può mancare.
- I dati valgono 2 ore. "Aggiorna" non riscarica dati con meno di 10 minuti e lo scrive accanto all'ora.
- Le ricerche per zona e la quota del paese restano salvate per 2 ore anche chiudendo la pagina; quelle scadute si cancellano all'apertura.
- Il server proprio, scartato in un primo momento, è stato poi adottato con un archivio comune: vedi "Archivio meteo comune".

## Aggiunta: "Cosa conta di più?" (approvata il 1 gennaio 2027)

- In "Dove e quando sciare?" si sceglie come pesare sole e neve fresca. Punti massimi: Equilibrato 50 e 40 (predefinito), Sole 80 e 10, Neve fresca 10 e 80.
- Vento, pioggia, nebbia e gelo tolgono gli stessi punti in tutti i casi. La somma dei pesi resta 90, così con raffiche da 60 km/h il giudizio è sempre "sconsigliato".
- Cambiare scelta ricalcola la classifica senza scaricare altri dati. Le schede usano sempre Equilibrato.

## Aggiunta: tasto "Neve a terra" (chiesta il 1 gennaio 2027)

- Quarta scelta in "Cosa conta di più?": ordina soprattutto secondo la neve già al suolo, misurata dalla stazione del comprensorio o da una vicina. Punti massimi: 80 per la neve al suolo (pieno a 150 cm) e 10 per il sole. Le penalità restano uguali.
- Chi non ha una misura resta fuori dalla classifica ed è elencato a parte: nessun dato non vuol dire zero neve.
- La misura è quella attuale, uguale per tutti i giorni. Accanto si leggono stazione, quota e data, perché quote diverse non sono del tutto confrontabili.
- Le misure arrivano da Meteotrentino e Provincia di Bolzano, quindi non pesano sul limite di Open-Meteo.

## Aggiunta: archivio meteo comune (1 gennaio 2027)

- Problema: "Troppe richieste" anche a chi apriva la pagina per la prima volta. Il limite di Open-Meteo è per indirizzo IP e non dipende dalla pagina (verificato). Ipotesi più probabile, non verificata sui telefoni: reti mobili e Relay privato di iCloud fanno uscire molte persone dallo stesso indirizzo.
- La pagina chiede ogni punto a `GET /meteo?punto=lat,lon,quota` del programma `neve` su Cloudflare. Il server lo scarica una volta e lo dà a tutti per 3 ore (tabella `weather` in D1). I [termini di Open-Meteo](https://open-meteo.com/en/terms) dicono che con Cloudflare Workers il limite è per utente Cloudflare.
- Se Open-Meteo rifiuta, il server dà l'ultima copia fino a 24 ore. "Aggiornato" mostra l'ora vera dei dati.
- Se il server non risponde o rifiuta, la pagina chiede direttamente a Open-Meteo come prima.
- Il limite giornaliero (10.000, 9 per punto) basta per circa 1.100 scaricamenti di un punto al giorno.
- Open-Meteo rifiuta anche troppe richieste nello stesso istante ("Too many concurrent requests"): la pagina chiede 6 punti alla volta e il server riprova fino a 3 volte.
- Il server accetta solo punti in Europa e dintorni e 300 richieste al minuto per connessione.
