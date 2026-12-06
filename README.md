# Magistrale Flashcards

Una piattaforma web **statica, mobile-first, gratuita e senza backend** per la preparazione teorica ai quattro esami del primo semestre della Laurea Magistrale in Ingegneria Gestionale (curriculum Gestione d'Impresa).

## Cosa è già pronto

La verifica della prima versione è documentata in
[Verifica delle lezioni](docs/VERIFICA_LEZIONI.md), con copertura, correzioni e
limiti del controllo. Esegui `npm test` e `npm run audit:lessons` per ripeterne i
controlli automatici.

- Dashboard per **Controllo di Gestione**, **Marketing e Customer Analytics**, **Fondamenti di Cybersecurity**, **Sistemi Informativi**.
- Catalogo materie → capitoli → argomenti → flashcard, costruito da file JSON esterni all'interfaccia.
- Modalità di studio: tutte, nuove, incerte, in scadenza, casuali, singola materia/capitolo/argomento.
- **Studia oggi**: sessioni guidate da 2, 2½ o 3 ore, spiegazioni, indizi, risposte scritte o orali, confronto, casi applicativi e recupero degli errori.
- **Impara da zero**: primo studio per sezioni, concetti spiegati, esempi progressivi, completamenti con aiuti e riepiloghi, senza voti iniziali.
- Pause salvate ogni sei concetti nelle lezioni lunghe, domande guida e collegamenti al manuale originale.
- **Piano di studio**: obiettivo modificabile, ore settimanali, scenari da due o tre ore, calendario per quattro esami e timer per calibrare le stime.
- **Laboratorio a missioni**: scelta del metodo, correzione di errori preparati, ricostruzione delle risposte e simulazione orale con domanda successiva, sui concetti già studiati.
- **Agenda dei ripassi**: scadenze di flashcard, studio guidato e laboratorio, filtri per materia e percorso, prossimi sette giorni e avvio di sessioni brevi.
- Flashcard con **domanda → risposta fondamentale → approfondimento espandibile → esempio → formule → collegamenti → errori → fonte**.
- Autovalutazione in quattro livelli, ripassi basati su intervalli iniziali **1, 3, 7, 14 giorni**, ampliabili dopo ripassi riusciti.
- Progresso per materia e capitolo, distinguendo **copertura** e **padronanza verificata**.
- Salvataggio locale su **IndexedDB**, storico, backup JSON esportabile/importabile, importazione conservativa.
- Importazione **locale** di singoli capitoli JSON come anteprima; la pubblicazione su GitHub Pages è separata.
- Tema chiaro/scuro, responsive per Android e desktop, accessibilità dei controlli.

Il catalogo contiene i capitoli e le flashcard delle quattro materie; i manuali PDF sono in `docs/` e i testi consultabili nell’app in `content/readers/`. Il file `examples/capitolo-template.json` contiene *segnaposto*, non materiale per lo studio; non viene caricato dal catalogo.

## Scelte tecniche

Il 6 dicembre 2026 sono stati riordinati PDF e percorsi dei primi tre capitoli di
Controllo di Gestione: lettura del bilancio in coda al capitolo 2, informazioni
per il management in coda al capitolo 3, teoria prima delle verifiche. La nuova
paginazione è 2–11 per il capitolo 1, 12–21 per il 2 e 22–28 per il 3; il manuale
ha 220 pagine. Fonti delle schede, indice PDF e riferimenti dei casi applicativi
sono aggiornati. Gli ID delle schede e delle sezioni sono conservati; alla
riapertura vengono trasferiti i progressi delle sezioni spostate e aggiornati i
metadati dei ripassi, senza cambiare scadenze o valutazioni. Le spunte manuali
restano come impostate dall'utente. I vecchi link alle sezioni spostate vengono
reindirizzati. La [mappa di provenienza](docs/CDG_RIORDINO_MAP.json) documenta i
frammenti originali e la nuova collocazione.

Per riprodurre il PDF occorre l'originale da 217 pagine della revisione `b9ea974`,
Python con PyMuPDF e i font Calibri di Windows. Eseguire
`python scripts/reorganize-cdg.py --source ORIGINALE.pdf --output NUOVO.pdf --map MAPPA.json`.
Il programma conserva testo e grafici vettoriali, controlla il contenuto testuale
(numeri inclusi, salvo i nuovi numeri di sezione) e ricostruisce i segnalibri.
`python scripts/update-cdg-content.py --map MAPPA.json --revision b9ea974` aggiorna
i JSON e gli ancoraggi dei casi partendo dalla stessa revisione originale.
Non applicare il riordino nuovamente al PDF già riorganizzato.

| Componente | Scelta | Motivo |
|---|---|---|
| Frontend | HTML + CSS + JavaScript ES Modules | Nessuna build, nessun framework e nessuna dipendenza obbligatoria |
| Catalogo | `content/manifest.json` + JSON per capitolo | Modulare e aggiornabile senza toccare il codice UI |
| Persistenza | IndexedDB | Dati locali nel browser, senza account |
| Formule | Notazione TeX + MathJax caricato a richiesta via CDN | Formule leggibili senza appesantire il sito iniziale |
| Hosting | GitHub Pages | Pubblicazione gratuita di file statici |

**Non è una PWA**, non richiede installazione e **non promette funzionamento offline**. La rete è necessaria per caricare il sito e i contenuti (e MathJax quando sono presenti formule TeX). Non è presente alcuna sincronizzazione automatica tra dispositivi.

## Avvio locale (facoltativo)

L'app non richiede installazione di pacchetti.

```bash
cd magistrale-flashcards
python3 -m http.server 8000
```

Apri `http://localhost:8000`. Non aprire direttamente `index.html` con `file://` perché i browser possono bloccare le richieste ai JSON.

Per test automatizzati (Node.js 20+):

```bash
npm test
```

### Revisione dell’interfaccia

`styles.css` contiene i componenti; `ui.css` definisce palette, tipografia,
spaziature e adattamenti responsive condivisi. Il tema non richiede font esterni.
Su mobile la barra ha cinque accessi e il menu completo include tutte le modalità,
le quattro materie, i ripassi e le impostazioni. Tabelle, pagine ingrandite e
formule mantengono lo scorrimento all’interno del proprio contenitore.

Per ripetere la verifica visuale serve Node.js 22+, il server locale sulla porta
8000 e Chrome headless con debug remoto sulla porta 9333, avviato con un
**profilo temporaneo dedicato**. Il comando è:

```bash
node scripts/browser-review.mjs --menu --full --contrast
```

La modalità `--full` inserisce progressi di prova in IndexedDB: va eseguita nel
profilo di test, separato dai dati di studio personali. Verifica viewport da
320 a 1440 pixel, menu, controlli, moduli, lezioni, missioni, temi chiaro/scuro,
zoom delle pagine, tabelle, persistenza delle spunte ed esportazione/importazione
del backup. Salva schermate e report JSON nella cartella temporanea
`magistrale-visual-review`. Il controllo del contrasto riguarda i testi su sfondi
uniformi e non equivale a una certificazione di accessibilità.

Le prove su dispositivi fisici, in particolare Safari iOS con tastiera aperta,
restano necessarie per validare i comportamenti specifici del sistema operativo.

## Pubblicazione su GitHub Pages

1. Crea su GitHub un nuovo repository, ad esempio `magistrale-flashcards`.
2. **Estrai questo ZIP** e carica **tutti i file e le cartelle** nella radice (`/`) del repository (non la cartella contenitore).
3. Nelle impostazioni del repository apri **Settings → Pages**.
4. Sotto **Build and deployment**, scegli **Deploy from a branch**.
5. Seleziona il branch `main`, la cartella **`/(root)`**, poi **Save**.
6. Quando GitHub completa la pubblicazione, visita l'indirizzo indicato nella schermata Pages, generalmente `https://TUO-USERNAME.github.io/magistrale-flashcards/`.

Tutti i percorsi del sito sono **relativi**, quindi funziona anche nella sottocartella di un repository GitHub Pages. Il file `.nojekyll` evita trasformazioni indesiderate di Jekyll.

> Un repository pubblico rende visibili anche **i file JSON dei contenuti didattici**. Le valutazioni e i backup locali NON vengono pubblicati automaticamente. Non inserire informazioni private nei file del catalogo.

## Aggiungere un capitolo senza modificare codice

Leggi [docs/AGGIUNGERE_CAPITOLI.md](docs/AGGIUNGERE_CAPITOLI.md).

Sintesi:

1. Prepara e **valida rispetto al manuale** un JSON conforme a `examples/capitolo-template.json`.
2. Posizionalo ad esempio in `content/subjects/cdg/01-capitolo.json`.
3. Registra il file in `content/manifest.json`, nella materia con ID `cdg`:

```json
"chapters": [
  {"id":"cdg-c01", "file":"content/subjects/cdg/01-capitolo.json"}
]
```

4. Fai commit/push: GitHub Pages pubblica automaticamente il nuovo capitolo.

Gli ID di capitolo, argomento e flashcard devono rimanere **stabili** nei successivi aggiornamenti. Se il contenuto viene corretto senza cambiare concetto, mantieni lo stesso ID per preservare i progressi. Per una domanda *sostanzialmente nuova*, usa un nuovo ID.

### Importazione locale per anteprima

Da **Impostazioni → Carica capitolo JSON** puoi testare un capitolo *soltanto nel browser corrente*. Questo non lo pubblica su GitHub e non lo rende disponibile su altri dispositivi. I contenuti locali vengono inclusi nei backup, ma per distribuirli serve registrare il relativo file nel manifest del repository.

## Backup, privacy e protezione dei progressi

### Centro di controllo

Apri **Centro di controllo** dal menu laterale oppure **Progressi** nella barra mobile.
Le checkbox permettono di segnare un capitolo o tutti i capitoli di un esame come
completati. La selezione dell’esame è parziale quando solo alcuni capitoli sono
completi; togliere la spunta all’esame riapre tutti i suoi capitoli. Puoi cambiare
la spunta anche dalla pagina del capitolo e dalla lettura del manuale.

Il salvataggio è automatico in IndexedDB nel browser corrente. Quando cambi
dispositivo puoi ricostruire il punto raggiunto con poche spunte, senza importare
un JSON. **Non è una sincronizzazione tra dispositivi** e non trasferisce lo storico
delle risposte. Le spunte sono incluse nel backup esistente, con le stesse regole
di importazione conservativa e sovrascrittura esplicita.

Il completamento manuale del programma è distinto da copertura delle flashcard,
padronanza verificata e calendario dei ripassi: non crea valutazioni fittizie né
elimina ripassi. I nuovi capitoli aggiunti al programma partono da completare.

- **Impostazioni → Esporta backup JSON** salva progressi, storico, preferenze e contenuti locali.
- **Ripristina backup** importa i dati assenti. In caso di ID già presenti, **non li sovrascrive** per impostazione predefinita.
- È disponibile una checkbox esplicita, con conferma, per sostituire gli elementi esistenti con quelli importati.
- Il browser può cancellare IndexedDB (pulizia dei dati, navigazione privata, quote). Consigliamo **un backup settimanale** e prima di cambiare dispositivo.
- **Nessuna sincronizzazione cloud automatica**: il passaggio di dati si effettua manualmente con i file JSON.
- L'importazione dei progressi non impone che tutte le flashcard siano già pubblicate: una valutazione può restare conservata fino all'aggiunta del capitolo con lo stesso ID.

## Guida allo studio

### Studia con il manuale: tutte le quattro materie

Dal menu **Studio dal manuale** (`#/manual`), o dal pulsante del capitolo,
scegli la materia: `#/manual/cdg`, `#/manual/mca`, `#/manual/cyber`, `#/manual/si`.
Il percorso comprende tutti i 54 capitoli e 1.558 sezioni del lettore:

| Materia | Capitoli | Materiale nel percorso |
| --- | ---: | --- |
| Controllo di Gestione | 16 | 530 sezioni |
| Marketing e Customer Analytics | 8 | 456 sezioni, comprese appendici e simulazioni |
| Fondamenti di Cybersecurity | 14 | Tutte le 253 pagine originali, poi i 56 riepiloghi tematici |
| Sistemi Informativi | 16 | Tutte le 258 pagine originali |

Cybersecurity contiene 258 occorrenze di pagina: cinque pagine di confine
appartengono a due capitoli e restano disponibili in entrambi. I riepiloghi
precedenti conservano ID e contenuti; non sostituiscono le pagine del manuale.
Il manuale resta la fonte principale: la sezione del lettore è affiancata alle
attività, con un collegamento sempre disponibile alla pagina del PDF originale.
Su mobile testo e attività sono disposti in verticale, con pulsanti per passare
dall'uno all'altra; il materiale rimane consultabile anche durante l'esercizio.
I passaggi successivi aprono il nuovo contenuto nell'area di lettura, sotto
l'intestazione fissa, senza riportare ogni volta al titolo e all'indice della
pagina. Le interazioni nello stesso contenuto conservano posizione, riquadri
scorrevoli, ingrandimenti e dettagli aperti. I pulsanti espliciti per raggiungere
la fonte o l'attività continuano a spostarsi al punto richiesto.

Il percorso è **Leggi → Esplora con aiuto → Ricomponi → Concludi**:

- Tre esempi esplorabili CDG partono dai dati del manuale: efficienza/efficacia
  (cap. 1, sezione 3), ammortamento lineare (cap. 2, sezione 2.7), margine di
  commessa (cap. 3, sezione 3.9, ID stabile `3-1`). I controlli modificano i
  parametri e aggiornano i risultati. Le varianti sono etichettate e si possono
  ripristinare i dati originali.
- In CDG, 133 tabelle e 9 schemi offrono collegamenti guidati fra le voci e il loro
  contenuto, usando esclusivamente le righe originali.
- In CDG, 24 blocchi di svolgimenti mostrano prima l'esempio completo e consentono di
  ripercorrerlo per passaggi. Quando possibile, nella ricomposizione si completa
  l'ultimo passaggio confrontando alternative tratte dallo stesso svolgimento.
- Marketing riusa le proprie tabelle e i propri svolgimenti. Il caso del vino
  (cap. 1, lezione 2, §9) permette di modificare litri e brand buyers e osservare
  l'identità MS = PS × SOW × HUI. Le varianti mantengono esplicite le basi fisse:
  non rappresentano una previsione causale.
- Le pagine illustrate di Cybersecurity e SI si possono esplorare per tratti
  consecutivi, separati negli spazi fra i blocchi originali del PDF. Sono ritagli
  ingrandibili della pagina, senza riscrivere testo, codice o figure. Su mobile
  l'ingrandimento scorre dentro il riquadro; i passaggi sono in una barra scorrevole.
- I collegamenti guidati sulla triade CIA (Cyber, p. 16) e sui vincoli SQL
  (SI, p. 97) utilizzano trascrizioni controllate di quelle pagine. Ogni voce
  della trascrizione ha un collegamento assistito, con la fonte disponibile.
- Le altre sezioni mantengono il testo e una traccia di riformulazione con aiuto.
  La presenza di una sezione nel percorso non implica un'attività personalizzata
  o un simulatore per ciascun suo concetto.

Non vengono generati riassunti o spiegazioni da servizi esterni. Le attività di
ricomposizione non assegnano voti; il confronto di una spiegazione libera resta
affidato allo studente. La conclusione della sezione registra il primo studio,
senza dichiarare padronanza verificata. I ripassi vengono resi disponibili per
le schede le cui sezioni di riferimento risultano affrontate; una sola
introduzione non sblocca tutti gli approfondimenti collegati al suo argomento.
Per Marketing i numeri delle sezioni sono risolti entro la lezione citata;
per le pagine illustrate servono tutte le pagine citate, comprese quelle negli
intervalli. Concludere soltanto i riepiloghi Cyber non sblocca il capitolo.
I riferimenti non risolvibili in modo conservativo attendono il completamento
del capitolo.

Punto, scelte, passaggi e parametri sono salvati in IndexedDB e nei backup, nel
record `manual-study:<capitolo>`. Il piano e il timer condividono il primo studio
con il percorso precedente senza duplicare le sezioni; rileggere una sezione
già affrontata viene conteggiato come ripasso. Gli ID del catalogo sono invariati.

Le pagine del lettore CDG sono indicizzate rispetto al PDF; sono inclusi i
glossari finali alle pagine 172 e 185. Dopo un'eventuale rigenerazione del
materiale, `python scripts/index-cdg-pages.py` completa i riferimenti mancanti
(richiede PyMuPDF, esclusivamente per la manutenzione del corpus).
`python scripts/prepare-manual-readers.py` prepara i riferimenti MCA, le pagine
Cyber e i tratti di lettura Cyber/SI dai PDF locali (PyMuPDF e Pillow, strumenti
di manutenzione: non servono all'app). I PDF originali non vengono modificati.
Alcuni riferimenti MCA rimangono ampi e sono indicati come intervallo del
capitolo anziché come pagina puntuale.

Il progetto didattico riprende esempi svolti e riduzione progressiva degli aiuti
([Sweller e colleghi, 2019](https://link.springer.com/article/10.1007/s10648-019-09465-5)),
senza presumere che aggiungere richieste di spiegazione a ogni passaggio migliori
sempre i risultati
([Barbieri e colleghi, 2023](https://link.springer.com/article/10.1007/s10648-023-09745-1)).
La specifica implementazione non è stata validata in uno studio sperimentale;
tempi di studio e richiami successivi servono a valutarne l'utilità personale.

### Agenda unica dei ripassi

Apri **Agenda ripassi** dal menu oppure **Ripassa** in Studia oggi. La pagina
raccoglie le scadenze delle flashcard libere, delle schede e dei casi dello studio
guidato e delle attività del laboratorio. Mostra prima i ritardi, poi le attività
di oggi, e permette di consultare i prossimi sette giorni con filtri per materia
e percorso. Le attività future sono consultabili ma non avviabili dall’agenda.

I contatori indicano **attività**, non concetti unici: lo stesso concetto può avere
scadenze distinte in più modalità. Il totale dell’agenda è visibile anche nella
panoramica e nel menu. I risultati restano nei registri originali: valutare una
flashcard non modifica automaticamente il risultato di una missione o dello
studio guidato. Letture e spunte manuali non producono scadenze fittizie.

I pulsanti avviano gruppi fino a 10 flashcard, 5 attività guidate o 3 attività del
laboratorio, sempre per una materia alla volta. I risultati già salvati restano
conservati; se esiste una sessione in corso nello stesso percorso, viene ripresa
invece di sostituirla. Dopo una valutazione l’agenda aggiorna le scadenze. Dalle
sessioni avviate nell’agenda puoi tornare direttamente al riepilogo.
I ripassi guidati brevi non aggiungono pause obbligatorie o ripetizioni immediate:
gli errori aggiornano la scadenza successiva senza allungare il gruppo scelto.

I record per contenuti non disponibili, prerequisiti mancanti o date non valide
sono segnalati separatamente e rimangono nel backup. L’agenda è una vista dei
dati locali esistenti: non richiede una migrazione del database né introduce
sincronizzazione fra dispositivi. La precedente vista delle sole flashcard resta
raggiungibile da **Vista flashcard libere** in fondo alla pagina.

### Impara da zero: il primo studio

Apri **Impara da zero** dal menu, dalla pagina del capitolo oppure da **Studia
oggi**, dove è il primo percorso proposto. Scegli una delle quattro materie e un
capitolo. Ogni blocco segue orientamento → lettura → spiegazione dei concetti →
esempi disponibili → attività assistita → riepilogo. Puoi tornare indietro o
consultare liberamente l’indice delle sezioni.

Il percorso conserva tutte le sezioni del lettore, comprese introduzioni,
tabelle e pagine illustrate. Tutte le schede vengono associate una sola volta
alle sezioni; gli argomenti non mappati dal lettore sono aggiunti in fondo usando
le loro spiegazioni. Per Sistemi Informativi si leggono le pagine del manuale
prima di passare ai concetti. Gli esempi svolti presenti nei materiali vengono
rivelati un passaggio alla volta; non vengono inventati svolgimenti mancanti.

Le attività iniziali completano una frase del materiale con parole proposte e
mostrano il testo di aiuto per impostazione predefinita. Puoi nasconderlo,
riprovare oppure proseguire senza svolgere l’attività. Non assegnano voti o
padronanza e non richiedono risposte autonome prima delle spiegazioni.

Il salvataggio avviene ad ogni passaggio in IndexedDB ed è incluso nei backup.
Alla riapertura riprendi la fase e il concetto raggiunti. **Sezione affrontata**,
spunta manuale del capitolo e verifica della memoria restano registri distinti.
Il primo studio conta anche per bilanciare la rotazione dei quattro esami.

In **Studia oggi**, la sezione **Ripassa e mettiti alla prova** è separata e
richiudibile. Le prime domande riguardano le schede già affrontate in questo
percorso o nella precedente modalità guidata; i casi applicativi richiedono che
siano state affrontate le schede del capitolo. Le flashcard libere restano
consultabili dalla biblioteca.

### Studia oggi

Apri **Studia oggi** dal menu o **Studia** dalla barra mobile. Scegli la materia
e un budget di 120, 150 o 180 minuti. Il piano propone prima un gruppo di ripassi
in scadenza, poi nuove schede nell’ordine del catalogo e casi applicativi dai
materiali già presenti. Il numero di attività è una stima iniziale, non un timer:
puoi interrompere e riprendere oppure terminare la serata conservando i risultati.

Le quattro materie hanno pari spazio nella rotazione: prima vengono proposte
quelle ancora da iniziare, poi quella studiata meno di recente. La proposta
considera sessioni, letture e risposte guidate già salvate, anche nelle sessioni
interrotte. A parità di attività l’ordine è CDG → Marketing → Cybersecurity →
Sistemi Informativi. Puoi sempre scegliere manualmente la materia. La pagina
mostra insieme copertura, verifiche, ripassi e data di ultimo studio dei quattro
esami, così le parti trascurate rimangono visibili.

Per una nuova scheda leggi la spiegazione e l’eventuale esempio, poi rispondi
senza il testo visibile. Puoi scrivere o rispondere a voce, chiedere un indizio,
rileggere e confrontare gli elementi della soluzione con ciò che avevi detto.
La valutazione è **manuale**, senza correzione automatica o chiamate a servizi AI.
Le risposte incomplete ritornano una volta nella sessione e poi nei ripassi.

La sessione, le risposte valutate e i progressi guidati si salvano in IndexedDB.
La bozza scritta si salva quando esci dal campo o passi al confronto. Dopo una
riapertura scegli **Riprendi sessione**. Questi dati sono inclusi nei backup JSON
esistenti, con le stesse regole di importazione.

Il registro mostra ogni argomento e le sue schede: da affrontare, in corso,
affrontato, da riprovare o verificato. Una scheda risulta verificata solo dopo una
risposta completa senza aiuti in un giorno successivo a un precedente successo.
La ripetizione immediata di un errore non basta. Un argomento richiede la verifica
di tutte le sue schede. Il registro copre il catalogo, senza attribuire una
verifica ai punti senza schede o sostituire la consultazione del manuale.

I progressi guidati e i loro ripassi sono separati dalle autovalutazioni della
modalità flashcard e dalle spunte manuali del Centro di controllo. Una spunta
non consente al percorso guidato di presumere la padronanza dei contenuti.

### Laboratorio a missioni: ripasso e messa alla prova

Apri **Laboratorio** dal menu o **Prepara una missione** in Studia oggi. Scegli
una delle quattro materie e una missione mista o un formato specifico. Una
missione contiene fino a tre attività diverse, con una durata indicativa di
5–7 minuti per attività. Se hai affrontato pochi concetti, le attività disponibili
possono essere meno di tre. Il laboratorio usa solo le schede già affrontate in
Impara da zero o nella modalità guidata; le spunte manuali non sbloccano attività.

- **Scegli il metodo:** affronta un caso, proponi il procedimento, motivane la
  scelta e interpreta il risultato. I casi completi arrivano dopo aver affrontato
  tutte le schede del capitolo. Le alternative di metodo vengono solo da altri
  casi già disponibili; se ne conosci uno solo, proponi il metodo a parole.
- **Trova e correggi l’errore:** correggi un’affermazione segnalata esplicitamente
  come volutamente errata. Gli esercizi preparati in `js/lab-errors.js` sono
  collegati a schede precise, una per materia nella dotazione iniziale. La
  correzione mostra la risposta originale e una spiegazione del contrasto.
- **Ricostruisci la risposta:** riordina da due a sei parti del testo di riferimento
  con pulsanti utilizzabili anche da tastiera, poi spiega i collegamenti. L’ordine
  originale è un riferimento, non la prova che ogni ordine alternativo sia errato.
- **Simulazione orale:** rispondi a una domanda e a una richiesta successiva di
  esempio, collegamento o riformulazione, prima di vedere la risposta. Puoi
  scrivere oppure parlare a voce: non c’è registrazione o riconoscimento vocale.

Il confronto usa risposta, fonti e criteri espliciti. La valutazione resta manuale;
non c’è correzione semantica tramite AI. La consultazione del materiale viene
indicata come aiuto. Una risposta completa richiede il confronto di tutti i
criteri, senza assegnare automaticamente padronanza o completamento del programma.

Passaggi, scelte, ordine ricostruito e risultati sono salvati in IndexedDB. Le
bozze si salvano quando esci dal campo o passi al confronto. Puoi riprendere dopo
una riapertura, terminare una missione prima della fine e scegliere **Recupera gli
errori**. I risultati incompleti hanno un ripasso dal giorno successivo, quelli
completi dopo tre giorni; puoi esercitarti di nuovo anche prima. Gli errori scaduti
hanno precedenza sulle attività nuove nella stessa modalità. I risultati entrano
nei backup e contano come studio nella rotazione bilanciata dei quattro esami.

### Flashcard libere

1. In una materia, scegli *Schede nuove* per il primo ciclo.
2. Leggi la domanda, **prova a rispondere senza aiuto**, poi mostra la risposta.
3. Apri gli approfondimenti solo quando utili; valuta la risposta con uno dei quattro pulsanti.
4. In **Ripassi di oggi** affronta prima le schede scadute.
5. Non confondere *vista/affrontata* con *consolidata*: la seconda richiede più risposte buone nel tempo.

Il software non sostituisce esercizi numerici, simulazioni pratiche o il progetto EnerPrice, che rimangono attività separate.

## Struttura repository

```text
magistrale-flashcards/
├── index.html
├── styles.css
├── favicon.svg
├── .nojekyll
├── js/
│   ├── main.js          # UI, navigazione, sessioni
│   ├── catalog.js       # caricamento e validazione capitoli
│   ├── scheduler.js     # algoritmo ripassi e statistiche
│   └── db.js            # IndexedDB e backup
├── content/
│   ├── manifest.json
│   └── subjects/        # JSON capitoli da aggiungere
├── examples/
│   └── capitolo-template.json
├── docs/
│   └── AGGIUNGERE_CAPITOLI.md
└── tests/
    └── logic.test.js
```

## Piano di preparazione e misura del tempo

**Piano di studio** nel menu propone come obiettivo il **15 gennaio 2027**:
è una data di preparazione modificabile, non la data presunta di un appello.
Le date effettive dei quattro esami restano vuote finché non vengono inserite.
La disponibilità iniziale è di 120 minuti ogni giorno, vacanze incluse; uno
scenario separato confronta altri 60 minuti facoltativi. Ogni giorno può essere
modificato o impostato a zero.

Il calendario assegna al massimo due materie al giorno al primo studio, riserva
il 25% ai ripassi e tre giorni finali al consolidamento. Include tutte le sezioni
del percorso e divide su più giornate quelle lunghe. Mostra il carico che non
rientra nelle ore disponibili; eventuali materiali non caricati rendono la stima
incompleta. Le spunte manuali possono escludere capitoli dal primo studio, ma
restano distinte dalla conoscenza verificata.

Le durate iniziali sono euristiche: testo, numero di schede e passaggi degli
esempi determinano unità di carico da otto minuti iniziali. Non costituiscono una
garanzia di preparazione, soprattutto per pagine immagine, esercizi e progetti.
**Avvia tempo** nelle lezioni e nelle attività misura solo il tempo nell'app:
pausa esplicita, cambio di materia/modalità, finestra non attiva e pagina nascosta
interrompono il conteggio. Dopo una riapertura il timer resta in pausa; intervalli
senza aggiornamenti oltre 30 secondi non sono contati interamente. La lettura di
PDF esterni non viene misurata. **Termina e salva** registra il campione.

Dopo almeno tre sessioni di primo studio, 15 minuti registrati e tre unità di
carico completate, il piano usa il rapporto fra tempo e nuovi completamenti.
Preferisce il ritmo della materia, altrimenti quello generale; i ripassi non
calibrano il primo studio. Il tempo già registrato viene sottratto dalla
disponibilità giornaliera. Configurazione e registrazioni sono in IndexedDB e nei
backup: non esiste sincronizzazione automatica fra dispositivi.

Quattro lezioni campione, una per materia, hanno indicazioni iniziali e obiettivi.
Nelle nuove lezioni gli esempi delle schede accompagnano subito i concetti;
gli esempi svolti del lettore conservano la propria sequenza. Le sessioni salvate
restano riprendibili. Questo intervento non certifica la correttezza scientifica
di tutti i materiali: resta da validare la qualità didattica delle altre lezioni.

## Versione

**1.0.0** — Struttura multiesame, catalogo dai manuali, sessioni guidate, ripassi, centro di controllo e import/export dei progressi locali.
