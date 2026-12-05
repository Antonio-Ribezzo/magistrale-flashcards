// Introductory guidance for four pilot sections, using the existing lesson topics.
export const lessonPilots=[
  {chapterId:'cdg-c01',unitId:'section:1',prerequisite:'Puoi iniziare qui senza conoscenze contabili. Parti dall’idea di un’attività che usa risorse e produce beni o servizi.',
    goals:['Riconoscere i quattro elementi dell’attività d’impresa.','Distinguere economicità e ricerca del profitto.','Collegare risorse, attività e risultati al controllo di gestione.']},
  {chapterId:'mca-c00',unitId:'section:l1-1',prerequisite:'Non servono ancora modelli quantitativi. Parti dai bisogni dei clienti e dalle decisioni sull’offerta.',
    goals:['Spiegare perché marketing e pubblicità non coincidono.','Riconoscere le decisioni su clienti, offerta, comunicazione, canali e prezzo.','Capire come le scelte si condizionano fra loro.']},
  {chapterId:'cyber-c01',unitId:'section:1',prerequisite:'Puoi partire da tre domande: chi può leggere, che cosa può essere modificato e quando un servizio deve essere disponibile.',
    goals:['Distinguere riservatezza, integrità e disponibilità.','Separare gli obiettivi dai meccanismi che li proteggono.','Collegare ciascuna proprietà a un esempio del materiale.']},
  {chapterId:'si-c01',unitId:'section:p-2',prerequisite:'Non è richiesta programmazione. Parti da un’attività quotidiana che ha uno scopo e più parti che collaborano.',
    goals:['Descrivere scopo, componenti, relazioni, confine e ambiente.','Spiegare input, trasformazione, output e feedback.','Distinguere un sistema informativo da un semplice insieme di software.']}
];

export function lessonSupport(chapterId,unitId){return lessonPilots.find(pilot=>pilot.chapterId===chapterId&&pilot.unitId===unitId);}
