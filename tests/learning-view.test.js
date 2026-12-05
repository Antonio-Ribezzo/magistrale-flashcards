import test from 'node:test';
import assert from 'node:assert/strict';
import {createLearning} from '../js/learning-view.js';
import {learningKey,learningState,learningUnits,learningStep,learningActivity} from '../js/learning.js';

test('lezione: primo studio senza domande, ripresa, errore di salvataggio e attività assistita',async()=>{
  const previousWindow=globalThis.window;
  globalThis.window={location:{hash:'#/learn/cdg/local'},scrollTo(){}};
  try{
    const chapter={id:'local',subjectId:'cdg',title:'Il sistema',local:true,
      topics:[{id:'t1',title:'Sistema'}],cards:[{id:'q1',topicId:'t1',topicTitle:'Sistema',
        question:'Che cosa fa il sistema?',answer:'Il sistema trasforma le risorse.',example:'Le risorse entrano e vengono trasformate.',formulas:[],connections:[]}]};
    const catalog={subjects:[{id:'cdg',name:'Controllo'}],chapters:[chapter],cards:chapter.cards};
    const settings={}, stored=new Map(), errors=[];
    let fail=false,html,ui;
    const deps={getCatalog:()=>catalog,getSettings:()=>settings,put:async(_,entry)=>{
      if(fail)throw new Error('Spazio esaurito');
      stored.set(entry.key,structuredClone(entry.value));
    },layout:s=>s,esc:String,rich:s=>s,btn:(label,action)=>`<button data-action="${action}">${label}</button>`,
      link:(_,text)=>text,readerBlock:block=>`<p>${block.text||''}</p>`,
      render:()=>{html=ui.renderLesson('cdg','local');},toast:message=>errors.push(message)};
    ui=createLearning(deps);
    html=ui.renderLesson('cdg','local');
    assert.match(html,/Non devi rispondere a domande/);
    assert.doesNotMatch(html,/Confronta la risposta/);
    fail=true;
    await ui.handleAction('learning-next');
    assert.equal(settings[learningKey(chapter.id)],undefined);
    assert.match(errors.at(-1),/Spazio esaurito/);
    fail=false;
    await ui.handleAction('learning-next');
    ui=createLearning(deps);
    html=ui.renderLesson('cdg','local');
    assert.match(html,/Il sistema trasforma le risorse/);
    const units=learningUnits(chapter),unit=units[0];
    for(let i=0;i<10 && learningStep(learningState(settings,chapter),unit).phase!=='practice';i++){
      await ui.handleAction('learning-next');
    }
    assert.match(html,/Il testo di aiuto/);
    await ui.handleAction('learning-choose',{choice:learningActivity(unit).answer});
    assert.match(html,/Esatto/);
    await ui.handleAction('learning-next');
    await ui.handleAction('learning-finish');
    assert.ok(stored.get(learningKey(chapter.id)).units[unit.unitId].completedAt);
    assert.deepEqual(Object.keys(settings),[learningKey(chapter.id)]);
    assert.match(html,/tutte le sezioni di questo capitolo/);
  }finally{globalThis.window=previousWindow;}
});

test('lezioni lunghe: guida iniziale, spiegazioni senza doppioni e pausa riprendibile',async()=>{
  const previousWindow=globalThis.window;
  globalThis.window={location:{hash:'#/learn/si/local'},scrollTo(){}};
  try{
    const chapter={id:'local',subjectId:'si',local:true,title:'Sistemi',topics:[{id:'t',title:'Tema'}],
      cards:Array.from({length:7},(_,i)=>({id:'c'+i,topicId:'t',question:'Domanda '+i,answer:'Concetto '+i,detail:'Chiarimento '+i,example:'Chiarimento '+i}))};
    const settings={},catalog={subjects:[{id:'si',name:'Sistemi'}],chapters:[chapter],cards:chapter.cards};
    let html,ui;
    const dependencies={getCatalog:()=>catalog,getSettings:()=>settings,put:async()=>{},layout:String,esc:String,rich:String,
      readerBlock:()=>'',btn:(text,action)=>`<button data-action="${action}">${text}</button>`,link:(to,text)=>`<a href="${to}">${text}</a>`,toast:()=>{},
      render:()=>{html=ui.renderLesson('si','local');}};
    ui=createLearning(dependencies);html=ui.renderLesson('si','local');
    assert.match(html,/Le domande che imparerai a spiegare/);
    await ui.handleAction('learning-next');await ui.handleAction('learning-next');
    assert.equal((html.match(/Chiarimento 0/g)||[]).length,1);
    for(let i=0;i<6;i++)await ui.handleAction('learning-next');
    assert.match(html,/learning-checkpoint/);
    assert.match(html,/6 concetti su 7/);
    ui=createLearning(dependencies);html=ui.renderLesson('si','local');
    assert.match(html,/learning-checkpoint/);
    await ui.handleAction('learning-next');
    assert.match(html,/Concetto 7\/7/);
  }finally{globalThis.window=previousWindow;}
});
