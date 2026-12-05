import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {auditLessons} from '../scripts/audit-lessons.mjs';
import {distinctExample,learningUnits,learningState,learningStep,advanceLearning} from '../js/learning.js';

const read=async path=>JSON.parse(await readFile(new URL('../'+path,import.meta.url),'utf8'));

test('qualità strutturale dell’intero corpus: sezioni, schede, immagini, tabelle, fonti e attività',async()=>{
  const audit=await auditLessons();
  assert.deepEqual(audit.errors,[]);assert.deepEqual(audit.warnings,[]);
  assert.equal(audit.subjects.reduce((sum,s)=>sum+s.chapters,0),54);
  assert.equal(audit.subjects.reduce((sum,s)=>sum+s.cards,0),10022);
  assert.equal(audit.subjects.find(s=>s.id==='si').imagePages,258);
});

test('ricomposizione ogni sei concetti: ripresa, indietro e nessuna scheda saltata',()=>{
  const chapter={id:'local',subjectId:'si',topics:[{id:'t',title:'Tema'}],cards:Array.from({length:14},(_,i)=>({id:'c'+i,topicId:'t',answer:'Concetto '+i}))};
  const units=learningUnits(chapter),unit=units[0];
  let state=learningState({},chapter);
  state=advanceLearning(advanceLearning(state,unit,units),unit,units);
  for(let i=0;i<6;i++)state=advanceLearning(state,unit,units);
  assert.equal(learningStep(state,unit).checkpoint,true);
  assert.equal(learningStep(state,unit).conceptIndex,5);
  state=learningState({'learning:local':structuredClone(state)},chapter);
  assert.equal(learningStep(state,unit).checkpoint,true);
  state=advanceLearning(state,unit,units,'back');
  assert.equal(learningStep(state,unit).checkpoint,false);
  assert.equal(learningStep(state,unit).conceptIndex,5);
  for(let i=0;i<25&&learningStep(state,unit).phase==='concept';i++)state=advanceLearning(state,unit,units);
  assert.equal(learningStep(state,unit).phase,'practice');
  assert.deepEqual(learningStep(state,unit).seenCards,chapter.cards.map(card=>card.id));
  assert.equal(learningStep(state,unit).completedAt,undefined);
});

test('le ripetizioni identiche non vengono presentate come nuovi esempi',()=>{
  assert.equal(distinctExample({answer:'Definizione',detail:'Un chiarimento.',example:' Un chiarimento. '}),false);
  assert.equal(distinctExample({answer:'Definizizione',example:'Caso concreto'}),true);
  assert.equal(distinctExample({answer:'Stesso testo',example:'stesso testo'}),false);
});

test('controlli numerici indipendenti su esempi di costi, quote di mercato e regressione',async()=>{
  const cdg=await read('content/subjects/cdg/02-capitolo.json');
  const average=(100*10+100*12)/(100+100),stock=50*average;
  assert.equal(average,11);assert.equal(stock,550);
  assert.ok(cdg.cards.find(card=>card.id==='cdg-c02-q050').example.includes(String(stock)));
  const mca=await read('content/subjects/mca/01-capitolo.json');
  const share=9000/48000,shareOfWallet=9000/18000;
  assert.equal(share,0.1875);assert.equal(shareOfWallet,0.5);
  assert.match(mca.cards.find(card=>card.id==='mca-c01-q083').answer,/18,75%/);
  const regression=await read('content/subjects/mca/06-capitolo.json');
  const x=[1,2,3,4,5,6],y=[12,15,14,19,22,24],mean=a=>a.reduce((s,n)=>s+n,0)/a.length;
  const mx=mean(x),my=mean(y),sxx=x.reduce((s,n)=>s+(n-mx)**2,0),sxy=x.reduce((s,n,i)=>s+(n-mx)*(y[i]-my),0);
  const b=sxy/sxx,a=my-b*mx,sse=y.reduce((s,n,i)=>s+(n-a-b*x[i])**2,0),syy=y.reduce((s,n)=>s+(n-my)**2,0);
  assert.equal(b.toFixed(6),'2.457143');assert.equal(a.toFixed(6),'9.066667');
  assert.equal(sse.toFixed(6),'7.676190');assert.equal((1-sse/syy).toFixed(6),'0.932269');
  const summary=regression.cards.find(card=>card.id==='mca-c06-q192').answer;
  assert.ok(summary.includes(b.toFixed(6).replace('.',',')));
  assert.ok(summary.includes(sse.toFixed(6).replace('.',',')));
});
