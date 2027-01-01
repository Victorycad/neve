# Stato dei lavori

Aggiornato: 1 gennaio 2027. Pagina online: https://victorycad.github.io/neve/

## Fatto

- Schede con meteo e neve a 7 giorni per 9 comprensori, da quattro gruppi di modelli.
- Dettaglio ora per ora per paese e cima, giorno migliore, ordinamento.
- "Dove e quando sciare?" con selezione dei comprensori e "Seleziona tutti" e scelta della data. I nomi nei risultati aprono la scheda del comprensorio.
- Aggiunta, rimozione e ripristino dei preferiti (separati per dispositivo).
- Neve misurata al suolo per Trentino e Alto Adige.
- Uso senza rete con gli ultimi dati, icona per il telefono.
- Test automatici e prova in Chrome a misura Mac e telefono.

## Da fare

- Sincronizzazione automatica dei preferiti tra telefono e Mac: sospesa il 1 gennaio 2027. Richiede che l'utente autorizzi il proprio account Cloudflare (già creato) e l'utente non vuole fare passaggi. Nulla è stato creato su Cloudflare. Nel frattempo i comprensori da vedere su tutti i dispositivi si aggiungono a `js/resorts.js` su richiesta.
- Prova su un telefono vero.
- Tarare il punteggio di "Dove e quando sciare?" sui gusti dell'utente.

## Problemi aperti

- Cervinia e Zermatt: neve al suolo solo tramite link. Lo SLF svizzero non permette la lettura diretta dal browser; per la Valle d'Aosta non è stata trovata una fonte aperta.
- Cermis e Plan de Corones: la neve al suolo viene da una stazione vicina, non interna al comprensorio.
- I comprensori aggiunti dalla pagina usano le coordinate del paese anche per la cima, e non hanno neve al suolo.
