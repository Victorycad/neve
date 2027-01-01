# Stato dei lavori

Aggiornato: 1 gennaio 2027. Pagina online: https://victorycad.github.io/neve/

## Fatto

- Schede con meteo e neve a 7 giorni per 9 comprensori, da quattro gruppi di modelli.
- Dettaglio ora per ora per paese e cima, giorno migliore, ordinamento.
- "Dove e quando sciare?" con selezione dei comprensori e "Seleziona tutti" e scelta della data. I nomi nei risultati aprono la scheda del comprensorio.
- Aggiunta, rimozione e ripristino dei preferiti.
- Sincronizzazione tra dispositivi con codice personale: programma `neve` su Cloudflare Workers e database D1 `neve` (UE), piano gratuito. Codice in `server/`, indirizzo in `js/sync.js`. Il codice personale non va mai scritto in questi file, che sono pubblici.
- Date accanto ai giorni; firma in alto a sinistra.
- Aggiungendo un comprensorio si scarica solo quello.
- Neve misurata al suolo per Trentino e Alto Adige.
- Uso senza rete con gli ultimi dati, icona per il telefono.
- Test automatici e prova in Chrome a misura Mac e telefono.

## Da fare

- Prova su un telefono vero.
- Tarare il punteggio di "Dove e quando sciare?" sui gusti dell'utente.

## Problemi aperti

- Il servizio meteo gratuito ha limiti orari e giornalieri per connessione: durante lo sviluppo usare dati simulati nelle prove ripetute.
- Un codice di sincronizzazione non si può revocare dalla pagina: si scollega e se ne crea uno nuovo.
- Il programma su Cloudflare non si aggiorna da GitHub: dopo una modifica a `server/worker.js` va ripubblicato.
- Cervinia e Zermatt: neve al suolo solo tramite link. Lo SLF svizzero non permette la lettura diretta dal browser; per la Valle d'Aosta non è stata trovata una fonte aperta.
- Cermis e Plan de Corones: la neve al suolo viene da una stazione vicina, non interna al comprensorio.
- I comprensori aggiunti dalla pagina usano le coordinate del paese anche per la cima, e non hanno neve al suolo.
