import test from 'node:test';
import assert from 'node:assert/strict';
import {createGuidedStudy} from '../js/guided-view.js';
import {GUIDED_KEY, guidedData} from '../js/guided.js';

const cards=[0,1].map(n=>({id:'c'+n,chapterId:'cdg-c01',subjectId:'cdg',topicId:'t1',
  question:'Domanda?',answer:'Una definizione. Un esempio.',connections:[]}));
const catalog={subjects:[{id:'cdg',name:'Controllo'}],cards,
  chapters:[{id:'cdg-c01',subjectId:'cdg',title:'Capitolo',local:true,cards,topics:[{id:'t1',title:'Argomento'}]}]};

test('sessione guidata: salvataggio, ripresa, confronto concorrente e recupero da errore',async()=>{
  const previousWindow=globalThis.window, previousDocument=globalThis.document;
  globalThis.window={location:{hash:'#/today'},scrollTo(){},scrollY:0};
  globalThis.document={querySelector(){return null;},getElementById(){return null;}};
  try{
    let settings={'learning:cdg-c01':{subjectId:'cdg',units:{section:{seenCards:cards.map(card=>card.id)}}}};
    let fail=false;
    const errors=[];
    const stored=new Map();
    const deps={getCatalog:()=>catalog,getSettings:()=>settings,
      put:async(_,entry)=>{
        if(fail)throw new Error('Spazio esaurito');
        stored.set(entry.key,structuredClone(entry.value));
      },layout:s=>s,esc:String,rich:s=>s,btn:(label,action,attrs)=>`<button ${attrs||''}>${label}</button>`,
      link:(_,label)=>label,render(){},toast:message=>errors.push(message)};
    let ui=createGuidedStudy(deps);
    assert.match(ui.renderOverview(),/Studia oggi/);
    await ui.handleAction('guided-start');
    assert.equal(window.location.hash,'#/today/session');
    await ui.handleAction('guided-question');
    assert.equal(settings[GUIDED_KEY].active.phase,'question');
    const answer={value:'La mia risposta',dataset:{},matches:s=>s==='[data-guided-answer]'};
    ui.handleInput(answer);
    await ui.handleChange(answer);
    assert.equal(stored.get(GUIDED_KEY).active.answer,'La mia risposta');
    // Recreate both the settings and controller to simulate a page reopening.
    settings={[GUIDED_KEY]:structuredClone(stored.get(GUIDED_KEY))};
    ui=createGuidedStudy(deps);
    assert.match(ui.renderSession(),/La mia risposta/);
    await ui.handleAction('guided-reveal');
    const check=index=>({dataset:{guidedCheck:String(index)},checked:true,
      matches:()=>false,hasAttribute:name=>name==='data-guided-check'});
    await Promise.all([ui.handleChange(check(0)),ui.handleChange(check(1))]);
    assert.deepEqual(settings[GUIDED_KEY].active.checks,[0,1]);
    const before=structuredClone(settings);
    fail=true;
    await ui.handleAction('guided-rate','2');
    assert.deepEqual(settings,before);
    assert.match(errors.at(-1),/Spazio esaurito/);
    fail=false;
    await ui.handleAction('guided-rate','2');
    assert.equal(settings[GUIDED_KEY].active.index,1);
    assert.equal(settings[GUIDED_KEY].active.phase,'break');
    await ui.handleAction('guided-resume');
    await ui.handleAction('guided-question');
    await ui.handleAction('guided-reveal');
    await ui.handleChange(check(0));
    await ui.handleChange(check(1));
    await ui.handleAction('guided-rate','2');
    assert.equal(settings[GUIDED_KEY].active.phase,'done');
    assert.equal(settings[GUIDED_KEY].completedSessions,1);
    assert.match(ui.renderSession(),/Sessione conclusa/);
    await ui.handleAction('guided-finish');
    assert.equal(settings[GUIDED_KEY].active,null);
    assert.equal(guidedData(settings).sessions.length,1);
  }finally{
    globalThis.window=previousWindow;
    globalThis.document=previousDocument;
  }
});

test('consultare il manuale durante una domanda registra l’aiuto',async()=>{
  const previousWindow=globalThis.window;
  globalThis.window={location:{hash:''},scrollTo(){}};
  try{
    const settings={'learning:cdg-c01':{subjectId:'cdg',units:{section:{seenCards:cards.map(card=>card.id)}}}};
    const ui=createGuidedStudy({getCatalog:()=>catalog,getSettings:()=>settings,
      put:async()=>{},render(){},toast:assert.fail});
    await ui.handleAction('guided-start');
    await ui.handleAction('guided-question');
    settings[GUIDED_KEY].active.assisted=false;
    await ui.handleAction('guided-source',undefined,'#/subject/cdg/chapter/cdg-c01/read');
    assert.equal(settings[GUIDED_KEY].active.assisted,true);
    assert.equal(window.location.hash,'#/subject/cdg/chapter/cdg-c01/read');
  }finally{globalThis.window=previousWindow;}
});
