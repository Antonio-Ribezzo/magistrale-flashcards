// Every simulator starts from an example in the indicated manual section.
export const manualSimulations={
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
  throw new Error('Esempio non disponibile');
}
