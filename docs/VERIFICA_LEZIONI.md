# Verifica delle lezioni — versione 1.0

La modalità **Studio dal manuale — CDG**, aggiunta il 6 dicembre, conserva i
blocchi delle 530 sezioni e affianca attività legate al testo: tre esempi con
parametri modificabili, collegamenti da 133 tabelle e 9 schemi, 24 svolgimenti
consultabili e ricostruzioni guidate. Per le altre sezioni propone una traccia
di riformulazione con la fonte disponibile. Non dichiara che ogni concetto abbia
un'attività personalizzata. L'indicizzazione di pagina comprende anche i
glossari dei capitoli 12 e 13, alle pagine 172 e 185.

La verifica comprende dati iniziali dei simulatori, limiti dei parametri,
conservazione del testo del lettore, salvataggio e ripresa, aiuti, leggibilità
mobile e integrazione con piano e timer. Le schede vengono rese disponibili
nei ripassi soltanto dopo le sezioni citate: un riferimento non risolto resta
in attesa del completamento del capitolo. Le attività assistite non assegnano
voti né certificano conoscenza autonoma.

Aggiornamento del 6 dicembre 2026: il riordino dei primi tre capitoli CDG porta
il relativo PDF da 217 a 220 pagine, senza modificare il totale delle schede o
delle sezioni. Le 17 sezioni e le 45 schede spostate sono associate ai capitoli
corretti, con ID conservati. Nel capitolo 3 la numerazione 3.1–3.12 segue ora
teoria, casi, qualità dell'informazione, approfondimenti, verifica e raccordo.
La verifica è stata estesa a migrazione dei progressi, vecchi collegamenti,
scritture atomiche e riferimenti di pagina. Il testo del PDF ricomposto è
controllato rispetto all'originale anche nei numeri; il rendering del corpo
delle 191 pagine successive alla pagina originale 26 è identico pixel per pixel.
I seguenti conteggi descrivono il controllo originario del 5 dicembre.

Verifica del 5 dicembre 2026 sul materiale presente nel repository. La verifica
serve a chiudere la prima versione dell'applicazione; non costituisce una
certificazione scientifica dei manuali o una previsione degli esiti d'esame.

## Copertura verificata

| Materia | Capitoli | Sezioni del lettore | Unità di studio | Schede |
| --- | ---: | ---: | ---: | ---: |
| Controllo di Gestione | 16 | 530 | 530 | 2.842 |
| Marketing e Customer Analytics | 8 | 456 | 456 | 1.395 |
| Fondamenti di Cybersecurity | 14 | 56 | 129 | 2.422 |
| Sistemi Informativi | 16 | 258 | 258 | 3.363 |
| Totale | 54 | 1.300 | 1.373 | 10.022 |

Il controllo automatico attraversa tutto il corpus. Ogni scheda è assegnata una
sola volta; ogni argomento ha schede; tutte le sezioni, comprese quelle senza
schede, sono conservate. Sono controllati identificatori, riferimenti agli
argomenti, collegamenti fra sezioni, immagini, descrizioni delle immagini,
struttura delle tabelle, presenza delle fonti e costruzione delle attività con
aiuto. Nessun errore strutturale o riferimento mancante rilevato.

I 73 argomenti/sezioni aggiuntivi di Cybersecurity usano le schede per insegnare
i temi non associati alle quattro sintesi per capitolo: non vengono omessi.
Le 258 pagine immagine di Sistemi Informativi sono presenti. Sono state inoltre
estratte le pagine dei quattro PDF locali (217, 211, 253 e 258 rispettivamente
per CDG, MCA, Cybersecurity e SI): tutti i riferimenti di pagina delle schede
rientrano nei rispettivi documenti.

## Controllo didattico e confronto con le fonti

Il campione di ricognizione comprende 156 schede: inizio, centro e fine dei 52
capitoli dotati di schede. Il confronto puntuale riguarda definizioni, distinzioni
e casi numerici selezionati con le pagine citate dei manuali. Sono state lette
anche tutte le 56 sintesi di Cybersecurity e controllati obiettivi e contenuti
delle quattro lezioni campione.

Controlli numerici riproducibili includono costo medio/rimanenze, market share,
share of wallet e regressione OLS con residui e R². La verifica delle soluzioni
pratiche include esempi di pareggio, costi differenziali e attualizzazione, senza
estendere l'esito a tutti gli esercizi dei manuali.

CDG capitolo 16 e MCA capitolo 7 non hanno flashcard: contengono revisione,
formulari, consegne, simulazioni e soluzioni nel lettore. Restano nel percorso
di primo studio e nel piano. La loro lettura non viene dichiarata padronanza
verificata né sostituisce lo svolgimento autonomo degli esercizi.

## Correzioni apportate

- **Integrità dei dati:** la sintesi Cybersecurity 1 ora distingue protezione
  dalle alterazioni e correttezza assoluta, come il manuale a pagina PDF 16.
- **Apprendimento Ethernet:** la sintesi Cybersecurity 10 precisa che lo switch
  apprende il MAC sorgente e inoltra secondo la destinazione, come a pagina 170.
- **Fonte CDG:** la scheda `cdg-c08-q190` ora cita le pagine 100–101, includendo
  la continuazione della soluzione E10 e i KPI non finanziari.
- **Carico cognitivo:** nelle sezioni lunghe, fino a 66 schede, una pausa ogni
  sei concetti offre domande e spiegazioni consultabili. Il punto si salva e si
  riprende; nessun concetto viene saltato e la pausa non assegna voti.
- **Ripetizioni:** un esempio identico alla risposta o all'approfondimento non
  viene ristampato come nuovo contenuto. Gli esempi distinti restano disponibili.
- **Orientamento e fonti:** le lezioni con schede presentano obiettivi o domande
  guida prima della lettura. Ogni lezione pubblicata offre un link al PDF; le
  pagine puntuali sono usate quando disponibili, altrimenti l'inizio del capitolo.

Gli ID di capitoli, sezioni e schede restano invariati. I progressi già salvati
sono conservati; le pause sono compatibili con le lezioni esistenti.

## Controlli ripetibili e limiti della versione

Eseguire `npm test` e `npm run audit:lessons`. L'audit dettagliato si ottiene con
`node scripts/audit-lessons.mjs --details`. Il numero di sezioni senza esempi
autonomi è un dato descrittivo: comprende introduzioni, glossari, formulari,
consegne e parti di spiegazioni che proseguono nelle sezioni successive.

Il controllo browser `node scripts/browser-review.mjs --menu --full --contrast`
usa server locale e profilo Chrome isolato. Verifica anche la pausa delle lezioni,
la ripresa dopo ricaricamento e il link alla pagina corretta del manuale, oltre
ai flussi delle altre modalità, ai backup e all'interfaccia mobile/desktop.

Rimangono i limiti dichiarati della versione: valutazione delle risposte affidata
allo studente, nessuna sincronizzazione automatica fra dispositivi, tempi di
studio iniziali stimati e attività pratiche da svolgere anche con gli strumenti
previsti dai manuali. Non sono stati eseguiti tutti i listati SQL/PHP, tutte le
topologie di rete o tutti gli esercizi. La correttezza scientifica di ogni scheda
non è certificata dal controllo strutturale o dal campione.
