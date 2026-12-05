import test from 'node:test';
import assert from 'node:assert/strict';
import {createLab} from '../js/lab-view.js';
import {LAB_KEY} from '../js/lab.js';

test('missione orale: bozze, ripresa, aiuti, checklist e recupero dopo un errore di salvataggio',async()=>{
  const previousWindow=globalThis.window,previousDocument=globalThis.document;
  globalThis.window={location:{hash:'#/lab/cdg'},scrollTo(){},scrollY:0};
  globalThis.document={querySelector(){return null;},getElementById(){return null;}};
  try{
    const cards=[0,1,2].map(n=>({id:'c'+n,chapterId:'local',subjectId:'cdg',topicId:'t'+n,
      question:'Domanda '+n,answer:'RISPOSTA RISERVATA '+n,connections:[],reference:'Fonte'}));
    const catalog={subjects:[{id:'cdg',name:'Controllo'}],cards,chapters:[{id:'local',subjectId:'cdg',title:'Capitolo',cards,topics:[],local:true}]};
    let settings={'learning:local':{subjectId:'cdg',units:{one:{seenCards:cards.map(card=>card.id)}}}},fail=false,ui,html;
    const stored=new Map(),errors=[];
    const deps={getCatalog:()=>catalog,getSettings:()=>settings,put:async(_,entry)=>{
      if(fail)throw new Error('Spazio esaurito');
      stored.set(entry.key,structuredClone(entry.value));
    },layout:s=>s,esc:String,rich:s=>s,btn:(label,action,attrs)=>`<button data-action="${action}" ${attrs||''}>${label}</button>`,link:(_,label)=>label,
      render:()=>{html=window.location.hash==='#/lab/session'?ui.renderSession():ui.renderOverview('cdg');},toast:message=>errors.push(message)};
    ui=createLab(deps);
    await ui.handleChange({hasAttribute:name=>name==='data-lab-format',value:'oral'});
    await ui.handleAction('lab-start',{subject:'cdg'});
    assert.doesNotMatch(html,/RISPOSTA RISERVATA/);
    const field=(name,value)=>({dataset:{labField:name},value,hasAttribute:()=>false});
    ui.handleInput(field('answer','La mia spiegazione'));
    await ui.handleChange(field('answer','La mia spiegazione'));
    settings={...settings,[LAB_KEY]:structuredClone(stored.get(LAB_KEY))};
    ui=createLab(deps);
    assert.match(ui.renderSession(),/La mia spiegazione/);
    await ui.handleAction('lab-reveal');
    assert.equal(settings[LAB_KEY].active.phase,'followup');
    assert.doesNotMatch(html,/RISPOSTA RISERVATA/);
    await ui.handleAction('lab-source',{path:'#/subject/cdg/chapter/local/read'});
    assert.equal(settings[LAB_KEY].active.aided,true);
    window.location.hash='#/lab/session';
    ui.handleInput(field('followup','Un collegamento spiegato'));
    await ui.handleAction('lab-reveal');
    assert.match(html,/RISPOSTA RISERVATA/);
    const check=index=>({dataset:{labCheck:String(index)},checked:true,hasAttribute:name=>name==='data-lab-check'});
    await Promise.all([0,1,2].map(index=>ui.handleChange(check(index))));
    assert.deepEqual(settings[LAB_KEY].active.checks,[0,1,2]);
    const before=structuredClone(settings);
    fail=true;
    await ui.handleAction('lab-rate',{value:'ok'});
    assert.deepEqual(settings,before);
    assert.match(errors.at(-1),/Spazio esaurito/);
    fail=false;
    await ui.handleAction('lab-rate',{value:'ok'});
    assert.equal(settings[LAB_KEY].active.index,1);
    await ui.handleAction('lab-stop');
    assert.match(html,/lavoro della missione è salvato/);
    assert.equal(settings[LAB_KEY].sessions[0].attempted,1);
    assert.deepEqual(Object.keys(settings).sort(),[LAB_KEY,'learning:local'].sort());
  }finally{globalThis.window=previousWindow;globalThis.document=previousDocument;}
});
