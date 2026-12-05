import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateChapter} from '../js/catalog.js';
import {learningKey, learningUnits, learningState, learningStep, learningExamples, learningActivity,
  learningSummary, advanceLearning} from '../js/learning.js';
import {guidedData, recommendedSubject, makeGuidedPlan} from '../js/guided.js';

const cards=[{id:'a',topicId:'t1',answer:'Il sistema trasforma risorse.',topicTitle:'Sistema',example:'Un esempio svolto.'},
  {id:'b',topicId:'t1',answer:'Il feedback corregge il processo.',topicTitle:'Feedback'},
  {id:'c',topicId:'t2',answer:'Le informazioni dipendono dai dati.',topicTitle:'Informazioni'}];
const chapter={id:'si-c01',subjectId:'si',cards,topics:[{id:'t1',title:'Sistema'},{id:'t2',title:'Informazioni'}]};
const reader={sections:[{id:'intro',title:'Introduzione',topics:[],blocks:[{pageImage:'si-p1.webp'}]},
  {id:'sistema',title:'Sistema',topics:['t1'],blocks:[{text:'Il sistema trasforma risorse.'},
    {worked:[{text:'Primo passo'},{formula:'Una formula'}],label:'Esempio svolto'}]},
  {id:'seguito',title:'La pagina seguente',topics:['t1'],blocks:[{pageImage:'si-p3.webp'}]}]};

test('mantiene tutte le sezioni, assegna ogni scheda una volta e aggiunge gli argomenti non mappati',()=>{
  const units=learningUnits(chapter,reader);
  assert.equal(units.length,4);
  assert.deepEqual(units.flatMap(unit=>unit.cards.map(card=>card.id)),['a','b','c']);
  assert.deepEqual(units[0].blocks,reader.sections[0].blocks);
  assert.equal(units[3].title,'Informazioni');
  assert.equal(learningExamples(units[1]).length,2);
  assert.equal(learningUnits(chapter,null).length,2);
});

test('primo studio con spiegazioni e aiuti, senza assegnare valutazioni o verifiche',()=>{
  const units=learningUnits(chapter,reader), unit=units[1];
  let state=learningState({},chapter);
  assert.throws(()=>advanceLearning(state,unit,units,'finish'),/Completa prima/);
  state=advanceLearning(state,unit,units);
  assert.equal(learningStep(state,unit).phase,'read');
  state=advanceLearning(state,unit,units);
  assert.equal(learningStep(state,unit).phase,'concept');
  state=advanceLearning(state,unit,units);
  assert.equal(learningStep(state,unit).conceptIndex,1);
  state=advanceLearning(state,unit,units);
  assert.equal(learningStep(state,unit).phase,'example');
  state=advanceLearning(state,unit,units);
  assert.equal(learningStep(state,unit).exampleIndex,1);
  state=advanceLearning(state,unit,units);
  assert.equal(learningStep(state,unit).phase,'practice');
  assert.equal(learningStep(state,unit).showAid,true);
  const activity=learningActivity(unit);
  state=advanceLearning(state,unit,units,'choose',activity.answer);
  assert.equal(learningStep(state,unit).correct,true);
  state=advanceLearning(state,unit,units,'aid');
  assert.equal(learningStep(state,unit).showAid,false);
  state=advanceLearning(state,unit,units);
  state=advanceLearning(state,unit,units,'finish');
  assert.equal(learningSummary(state,units).completed,1);
  assert.equal(JSON.stringify(state).includes('verifiedAt'),false);
  assert.equal(JSON.stringify(state).includes('lastRating'),false);
});

test('le pagine senza schede si possono studiare e i nuovi blocchi restano da affrontare',()=>{
  const units=learningUnits(chapter,reader), unit=units[0];
  let state=learningState({},chapter);
  for(let i=0;i<4;i++)state=advanceLearning(state,unit,units,i===3?'finish':'next');
  assert.equal(learningStep(state,unit).completedAt!==undefined,true);
  assert.equal(learningSummary(state,[...units,{unitId:'nuovo'}]).total,5);
  assert.equal(learningSummary(state,[...units,{unitId:'nuovo'}]).completed,1);
  const original=structuredClone(state);
  advanceLearning(state,unit,units,'back');
  assert.deepEqual(state,original);
});

test('ripresa della fase salvata e rotazione bilanciata anche dopo il solo primo studio',()=>{
  const units=learningUnits(chapter,reader);
  const state=advanceLearning(learningState({},chapter),units[0],units);
  const settings={[learningKey(chapter.id)]:state};
  assert.equal(learningStep(learningState(settings,chapter),units[0]).phase,'read');
  const catalog={subjects:[{id:'si'},{id:'mca'}],cards:[]};
  assert.equal(recommendedSubject(catalog,guidedData({}),{[chapter.id]:state}),'mca');
});

test('Studia oggi propone domande solo sui concetti affrontati nel primo studio',()=>{
  const catalog={subjects:[{id:'si'}],cards:cards.map(card=>({...card,subjectId:'si',chapterId:chapter.id})),
    chapters:[{...chapter,local:true}]};
  let plan=makeGuidedPlan(catalog,guidedData({}),'si',120,new Date(),{});
  assert.equal(plan.items.length,0);
  assert.equal(plan.awaitingStudy,3);
  plan=makeGuidedPlan(catalog,guidedData({}),'si',120,new Date(),{[chapter.id]:{
    subjectId:'si',units:{section:{seenCards:['a']}}
  }});
  assert.deepEqual(plan.items.map(item=>item.id),['a']);
  assert.equal(plan.awaitingStudy,2);
});

test('nelle nuove lezioni gli esempi accompagnano i concetti; le vecchie fasi restano riprendibili',()=>{
  const unit=learningUnits(chapter,null)[0],units=[unit];
  let state=learningState({},chapter);
  state=advanceLearning(state,unit,units);
  state=advanceLearning(state,unit,units);
  assert.equal(learningStep(state,unit).examplesInline,true);
  assert.equal(learningExamples(unit,true).length,0);
  for(let i=0;i<unit.cards.length;i++)state=advanceLearning(state,unit,units);
  assert.equal(learningStep(state,unit).phase,'practice');
  const legacy={...state,units:{[unit.unitId]:{phase:'example',exampleIndex:0}}};
  assert.equal(learningStep(legacy,unit).examplesInline,false);
  assert.ok(learningExamples(unit,false).length>0);
});

test('il percorso reale include tutte le sezioni e tutte le schede dei quattro esami',async()=>{
  const manifest=JSON.parse(await readFile(new URL('../content/manifest.json',import.meta.url),'utf8'));
  let chapters=0;
  for(const subject of manifest.subjects){
    for(const entry of subject.chapters){
      const chapter=validateChapter(JSON.parse(await readFile(new URL('../'+entry.file,import.meta.url),'utf8')));
      const reader=JSON.parse(await readFile(new URL('../content/readers/'+chapter.id+'.json',import.meta.url),'utf8'));
      const units=learningUnits(chapter,reader);
      assert.deepEqual(units.slice(0,reader.sections.length).map(unit=>unit.blocks),reader.sections.map(section=>section.blocks),chapter.id);
      assert.deepEqual(units.flatMap(unit=>unit.cards.map(card=>card.id)).sort(),chapter.cards.map(card=>card.id).sort(),chapter.id);
      assert.equal(new Set(units.map(unit=>unit.unitId)).size,units.length,chapter.id);
      chapters++;
    }
  }
  assert.equal(chapters,54);
});
