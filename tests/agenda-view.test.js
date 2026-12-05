import test from 'node:test';
import assert from 'node:assert/strict';
import {createAgenda} from '../js/agenda-view.js';
import {reviewAgenda} from '../js/agenda.js';
import {createGuidedStudy} from '../js/guided-view.js';
import {createLab} from '../js/lab-view.js';
import {GUIDED_KEY} from '../js/guided.js';
import {LAB_KEY} from '../js/lab.js';
import {localDay,addCalendarDays} from '../js/scheduler.js';

const cards=[{id:'one',subjectId:'cdg',chapterId:'cdg-c01'},{id:'two',subjectId:'cdg',chapterId:'cdg-c01'},
  {id:'three',subjectId:'si',chapterId:'si-c01'}].map(card=>({...card,question:'Domanda?',answer:'Una parte. Un esempio.',connections:[]}));
const catalog={subjects:[{id:'cdg',name:'Controllo'},{id:'si',name:'Sistemi'}],cards,
  chapters:['cdg','si'].map(id=>({id:id+'-c01',subjectId:id,title:id,local:true,topics:[],cards:cards.filter(card=>card.subjectId===id)}))};
const due=()=>({attempts:1,dueOn:'2000-01-01',lastRating:1});
const future=()=>({attempts:1,dueOn:'2999-01-01',lastRating:2});
const guidedTask=card=>({source:'guided',subjectId:card.subjectId,chapterId:card.chapterId,kind:'card',id:card.id});
const dependencies=settings=>({getCatalog:()=>catalog,getSettings:()=>settings,put:async()=>{},
  layout:s=>s,esc:String,rich:s=>s,btn:(label,action,attrs)=>`<button ${attrs||''}>${label}</button>`,link:(_,label)=>label,render(){},toast(){}});

test('avvio guidato dall’agenda: solo scaduti della stessa materia, ripresa e ritorno',async()=>{
  const previousWindow=globalThis.window;
  globalThis.window={location:{hash:'#/reviews'},scrollTo(){}};
  try{
    const settings={[GUIDED_KEY]:{cards:{one:due(),two:future(),three:due()},exercises:{},sessions:[]}};
    const originalCards=structuredClone(settings[GUIDED_KEY].cards);
    const ui=createGuidedStudy(dependencies(settings));
    await ui.startReviews([guidedTask(cards[0]),guidedTask(cards[1]),{...guidedTask(cards[2]),subjectId:'cdg'}]);
    assert.deepEqual(settings[GUIDED_KEY].active.items.map(item=>item.id),['one']);
    assert.equal(settings[GUIDED_KEY].active.phase,'question');
    assert.equal(settings[GUIDED_KEY].active.returnTo,'#/reviews');
    const active=structuredClone(settings[GUIDED_KEY].active);
    await ui.startReviews([guidedTask(cards[2])]);
    assert.deepEqual(settings[GUIDED_KEY].active,active);
    assert.deepEqual(settings[GUIDED_KEY].cards,originalCards);
    await ui.handleAction('guided-stop');await ui.handleAction('guided-finish');
    assert.equal(window.location.hash,'#/reviews');
  }finally{globalThis.window=previousWindow;}
});

test('un salvataggio fallito non sostituisce i progressi guidati',async()=>{
  const previousWindow=globalThis.window;
  globalThis.window={location:{hash:'#/reviews'},scrollTo(){}};
  try{
    const settings={[GUIDED_KEY]:{cards:{one:due()},exercises:{},sessions:[]}};
    const before=structuredClone(settings);
    const ui=createGuidedStudy({...dependencies(settings),put:async()=>{throw new Error('Spazio esaurito');}});
    await assert.rejects(ui.startReviews([guidedTask(cards[0])]),/Spazio esaurito/);
    assert.deepEqual(settings,before);
  }finally{globalThis.window=previousWindow;}
});

test('missioni dall’agenda: solo scadenze esistenti, protezione della sessione e aggiornamento dei contatori',async()=>{
  const previousWindow=globalThis.window,previousDocument=globalThis.document;
  globalThis.window={location:{hash:'#/reviews'},scrollTo(){},scrollY:0};
  globalThis.document={querySelector(){return null;},getElementById(){return null;}};
  try{
    const settings={[GUIDED_KEY]:{cards:{one:due(),two:future()},exercises:{},sessions:[]},
      [LAB_KEY]:{attempts:{'oral:one':{subjectId:'cdg',kind:'oral',result:'again',dueOn:'2000-01-01'},
        'oral:two':{subjectId:'cdg',kind:'oral',result:'ok',dueOn:'2999-01-01'}},sessions:[]}};
    const ui=createLab(dependencies(settings));
    const tasks=['one','two'].map(id=>({source:'lab',id:'oral:'+id,subjectId:'cdg'}));
    const before=reviewAgenda(catalog,{},settings).due;
    await ui.startReviews(tasks);
    assert.deepEqual(settings[LAB_KEY].active.items.map(item=>item.id),['oral:one']);
    assert.equal(settings[LAB_KEY].active.returnTo,'#/reviews');
    const active=structuredClone(settings[LAB_KEY].active);
    await ui.startReviews(tasks);assert.deepEqual(settings[LAB_KEY].active,active);
    await ui.handleAction('lab-reveal');await ui.handleAction('lab-reveal');
    for(let i=0;i<3;i++)await ui.handleChange({dataset:{labCheck:String(i)},checked:true,hasAttribute:name=>name==='data-lab-check'});
    await ui.handleAction('lab-rate',{value:'ok'});
    assert.equal(reviewAgenda(catalog,{},settings).due,before-1);
    await ui.handleAction('lab-finish');
    assert.equal(window.location.hash,'#/reviews');
  }finally{globalThis.window=previousWindow;globalThis.document=previousDocument;}
});

test('la vista avvia le flashcard nell’ordine della coda e non sovrascrive una sessione',async()=>{
  const previousWindow=globalThis.window,previousDocument=globalThis.document;
  globalThis.window={location:{hash:'#/reviews'}};
  globalThis.document={querySelector(){return null;},getElementById(){return null;}};
  try{
    const reviews={one:due(),two:{...due(),dueOn:'1999-01-01'},three:{...due(),dueOn:addCalendarDays(localDay(),1)}};
    const starts=[],messages=[];let session=null;
    const ui=createAgenda({...dependencies({}),getAgenda:()=>reviewAgenda(catalog,reviews,{}),
      getFlashcardSession:()=>session,startFlashcards:items=>starts.push(items),guided:{},lab:{},toast:message=>messages.push(message)});
    assert.match(ui.renderOverview(),/Agenda dei ripassi/);
    await ui.handleAction('agenda-start',{source:'flashcards'});
    assert.deepEqual(starts[0].map(card=>card.id),['two','one']);
    session={cards:['one'],index:0};
    await ui.handleAction('agenda-start',{source:'flashcards'});
    assert.equal(starts.length,1);
    assert.equal(window.location.hash,'#/study');
    ui.handleChange({dataset:{agendaFilter:'subject'},value:'si',id:'agenda-subject'});
    await ui.handleAction('agenda-day',{day:addCalendarDays(localDay(),1)});
    assert.match(ui.renderOverview(),/programmate per un giorno successivo/);
    await ui.handleAction('agenda-start',{source:'flashcards'});
    assert.equal(starts.length,1);
    assert.match(messages.at(-1),/non è più in scadenza/);
  }finally{globalThis.window=previousWindow;globalThis.document=previousDocument;}
});
