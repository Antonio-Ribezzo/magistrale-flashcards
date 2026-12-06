// Every simulator starts from an example in the indicated manual section.
export const manualSimulations={
  'mca-c01/l2-9':{id:'market-share',title:'Esplora la scomposizione della quota di mercato',anchor:'200/900 litri',
    parameters:[{id:'brand',label:'Acquisti della marca (litri)',min:10,max:360,step:10,value:200},{id:'buyers',label:'Brand buyers (famiglie)',min:1,max:19,step:1,value:7}],
    assumptions:'Caso del vino: 40 famiglie, 20 category buyers, 900 litri totali. Gli acquisti di categoria dei brand buyers restano 360 litri. Per mantenere queste basi, i brand buyers restano meno di 20 e gli acquisti della marca sono positivi. Le varianti ridistribuiscono gli acquisti; non sono previsioni di vendita.',
    question:'Spiega perché la quota di mercato resta uguale cambiando solo il numero dei brand buyers, con gli altri aggregati fissi.',
    explanation:'MS = PS × SOW × HUI. PS = B/20, SOW = V/360 e HUI = (360/B)/(900/20). Con basi coerenti il prodotto coincide con V/900: è un’identità, non una relazione causale.',
    practice:{prompt:'Nel caso originale, 200 litri su 900: qual è la quota di mercato?',labels:['55,56%','22,22%','35%'],reference:'200 / 900 × 100 = 22,22%. 55,56% è la Share of Wallet; 35% è la Penetration Share.'}},
  'cdg-c01/3':{id:'efficiency',title:'Esplora efficienza ed efficacia',
    anchor:'Un gruppo di sviluppo deve completare 20 funzionalità',
    parameters:[{id:'output',label:'Funzionalità completate',min:0,max:30,step:1,value:18},{id:'hours',label:'Ore effettivamente impiegate',min:50,max:600,step:10,value:300}],
    assumptions:'Obiettivo: 20 funzionalità. Il confronto assume funzionalità equivalenti per complessità e qualità. Le 400 ore sono il piano iniziale.',
    question:'Spiega perché puoi migliorare la produttività senza raggiungere l’obiettivo.',
    explanation:'L’efficacia confronta risultato e obiettivo; la produttività confronta output e ore. Cambiare soltanto le ore modifica la produttività, mentre il grado di raggiungimento dipende dalle funzionalità completate.'},
  'cdg-c02/2-7':{id:'depreciation',title:'Segui il consumo di utilità del macchinario',
    anchor:'valore residuo stimato 20.000 €; vita utile 4 anni',
    parameters:[{id:'cost',label:'Costo del macchinario (€)',min:20000,max:200000,step:5000,value:100000},{id:'residual',label:'Valore residuo (€)',min:0,max:100000,step:5000,value:20000},{id:'years',label:'Vita utile (anni)',min:1,max:10,step:1,value:4}],
    assumptions:'Ammortamento lineare, acquisto all’inizio dell’esercizio, quote per anni interi. Nessun altro evento sul valore del bene. Il pagamento al fornitore resta un fenomeno distinto.',
    question:'Spiega perché la quota annua non coincide con il pagamento al fornitore.',
    explanation:'Il costo ammortizzabile è costo meno valore residuo. Dividendo per la vita utile ottieni la quota annua. La ripartizione del consumo di utilità non dipende dalla scadenza del pagamento.'},
  'cdg-c03/3-1':{id:'job-margin',title:'Ricostruisci il margine della commessa',
    anchor:'45.000 € di materiali, 25.000 € di manodopera diretta e 18.000 € di costi indiretti imputati',
    parameters:[{id:'revenue',label:'Ricavo della commessa (€)',min:80000,max:160000,step:1000,value:120000},{id:'indirect',label:'Costi indiretti imputati (€)',min:0,max:40000,step:1000,value:18000}],
    assumptions:'Materiali: 45.000 €. Manodopera diretta: 25.000 €. Il calcolo considera soltanto queste componenti e gli indiretti imputati; non determina l’utile netto aziendale.',
    question:'Spiega perché il margine così calcolato non è automaticamente l’utile netto.',
    explanation:'Prima sommi i costi compresi nel perimetro, poi li sottrai al ricavo. Il manuale precisa che possono mancare costi commerciali, amministrativi, finanziari e imposte.'}
};

export function simulationValues(simulation,values={}){
  const result={};
  for(const parameter of simulation.parameters){
    const value=Number(values[parameter.id] ?? parameter.value);
    result[parameter.id]=Number.isFinite(value)?Math.min(parameter.max,Math.max(parameter.min,Math.round((value-parameter.min)/parameter.step)*parameter.step+parameter.min)):parameter.value;
  }
  if(simulation.id==='depreciation')result.residual=Math.min(result.cost,result.residual);
  return result;
}

export function simulationResult(simulation,values){
  const p=simulationValues(simulation,values);
  if(simulation.id==='efficiency')return {efficacy:p.output/20*100,productivity:p.output/p.hours,plannedProductivity:20/400};
  if(simulation.id==='depreciation'){
    const amount=p.cost-p.residual,annual=amount/p.years;
    return {amount,annual,schedule:Array.from({length:p.years},(_,i)=>({year:i+1,annual,fund:annual*(i+1),net:p.cost-annual*(i+1)}))};
  }
  if(simulation.id==='job-margin'){
    const cost=45000+25000+p.indirect,margin=p.revenue-cost;
    return {cost,margin,percent:margin/p.revenue*100};
  }
  if(simulation.id==='market-share')return {marketShare:p.brand/900*100,ps:p.buyers/20,sow:p.brand/360,hui:(360/p.buyers)/(900/20)};
  throw new Error('Esempio non disponibile');
}

// Transcriptions of specific original pages, checked against the PDF/page image.
// No flashcard answers or invented alternatives are substituted for the source.
export const manualPageTables={
  'cyber-p16.webp':[
    ['Obiettivo','Definizione nella pagina'],
    ['Riservatezza','La riservatezza è la proprietà per cui un’informazione deve essere accessibile solo a soggetti, processi o sistemi autorizzati.'],
    ['Integrità','L’integrità è la proprietà per cui dati e sistemi devono poter essere modificati solo in modi autorizzati, intenzionali e verificabili.'],
    ['Disponibilità','La disponibilità è la proprietà per cui sistemi, servizi e dati devono essere accessibili e utilizzabili entro tempi ragionevoli da parte di chi è autorizzato.']
  ],
  'si-p97.webp':[
    ['Vincolo / azione','Significato pratico','Errore tipico'],
    ['NOT NULL','La colonna è obbligatoria.','Confondere DEFAULT con obbligatorietà.'],
    ['CHECK (x > 0)','Rifiuta x ≤ 0, ma non NULL da solo.','Dimenticare anche NOT NULL.'],
    ['UNIQUE (codice)','Codice univoco.','Ritenere UNIQUE equivalente a PRIMARY KEY.'],
    ['FOREIGN KEY','Il riferimento deve esistere o essere nullo se ammesso.','Referenziare una colonna non univoca.'],
    ['ON DELETE RESTRICT','Blocca cancellazioni con riferimenti attivi.','Cancellare il padre senza considerare i figli.'],
    ['ON DELETE CASCADE','Cancella anche i figli collegati.','Usarlo su dati storici senza valutare la perdita.'],
    ['ON DELETE SET NULL','Azzera il collegamento in tabella figlia.','Applicarlo a una FK con NOT NULL.']
  ]
};
