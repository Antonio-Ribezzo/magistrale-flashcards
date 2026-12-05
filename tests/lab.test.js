import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateChapter,combineCatalog} from '../js/catalog.js';
import {LAB_KEY,LAB_KINDS,LAB_RUBRICS,labData,labPool,labActivity,planLab,startLab,revealLab,moveLabPart,rateLab,stopLab} from '../js/lab.js';
import {labErrors} from '../js/lab-errors.js';
import {recommendedSubject,guidedData} from '../js/guided.js';

const cards=Array.from({length:5},(_,i)=>({id:'c'+i,topicId:'t'+i,chapterId:'local',subjectId:'cdg',
  question:'Spiega il concetto '+i,answer:'Prima parte della risposta '+i+'. Seconda parte della risposta.',connections:[],reference:'Fonte del manuale'}));
const catalog={subjects:[{id:'cdg'},{id:'mca'}],cards,chapters:[{id:'local',subjectId:'cdg',cards,local:true,topics:[]}]};
const known={'learning:local':{subjectId:'cdg',units:{section:{seenCards:cards.map(card=>card.id)}}}};
const day=new Date(2026,11,5,20);

test('il laboratorio non propone concetti nuovi o completati solo con una spunta',()=>{
  assert.equal(labPool(catalog,{},'cdg').length,0);
  assert.equal(labPool(catalog,{'completion:cdg':{chapters:{local:true}}},'cdg').length,0);
  const partial={'learning:local':{units:{section:{seenCards:['c0']}}}};
  assert.ok(labPool(catalog,partial,'cdg').every(item=>item.cardId==='c0'));
  assert.equal(labPool(catalog,known,'mca').length,0);
  assert.throws(()=>startLab(planLab(catalog,{},'cdg')),/Studia prima/);
});

test('missioni brevi e diversificate senza duplicare la scheda di partenza',()=>{
  const plan=planLab(catalog,known,'cdg','mixed',day);
  assert.equal(plan.items.length,3);
  assert.equal(new Set(plan.items.map(item=>item.cardId)).size,3);
  assert.ok(plan.items.some(item=>item.kind==='oral'));
  assert.ok(plan.items.some(item=>item.kind==='rebuild'));
  assert.deepEqual(plan.minutes,[15,21]);
  assert.throws(()=>planLab(catalog,known,'invalid'),/Materia/);
  assert.throws(()=>planLab(catalog,known,'cdg','invalid'),/Modalità/);
});

test('l’orale richiede il passaggio alla domanda successiva prima del confronto',()=>{
  const initial={...labData({}),active:startLab(planLab(catalog,known,'cdg','oral',day),day)};
  const followup=revealLab(initial);
  assert.equal(initial.active.phase,'challenge');
  assert.equal(followup.active.phase,'followup');
  const feedback=revealLab(followup);
  assert.equal(feedback.active.phase,'feedback');
  assert.throws(()=>rateLab(feedback,'ok',day),/Confronta tutti/);
  feedback.active.checks=[0,1,2];
  const after=rateLab(feedback,'ok',day);
  const attempt=Object.values(after.attempts)[0];
  assert.equal(attempt.dueOn,'2026-12-08');
  assert.equal(attempt.verifiedAt,undefined);
  assert.equal(after.active.index,1);
});

test('ricostruzione: permutazione persistita, movimento da tastiera e limiti',()=>{
  const initial={...labData({}),active:startLab(planLab(catalog,known,'cdg','rebuild',day),day)};
  assert.deepEqual([...initial.active.order].sort(),[0,1]);
  assert.notDeepEqual(initial.active.order,[0,1]);
  const moved=moveLabPart(initial,0,1);
  assert.deepEqual(moved.active.order,[0,1]);
  assert.deepEqual(initial.active.order,[1,0]);
  assert.throws(()=>moveLabPart(initial,0,-1),/Spostamento/);
  assert.throws(()=>moveLabPart(revealLab(initial),0,1),/non disponibile/);
});

test('gli errori si recuperano e una missione interrotta conserva solo i risultati valutati',()=>{
  const initial={...labData({}),active:startLab(planLab(catalog,known,'cdg','oral',day),day)};
  const after=rateLab(revealLab(revealLab(initial)),'again',day);
  const stopped=stopLab(after,day);
  assert.equal(stopped.active.phase,'done');
  assert.equal(stopped.sessions[0].attempted,1);
  assert.equal(Object.keys(stopped.attempts).length,1);
  const settings={...known,[LAB_KEY]:stopped};
  const retry=planLab(catalog,settings,'cdg','retry',day);
  assert.equal(retry.items.length,1);
  assert.equal(retry.items[0].id,initial.active.items[0].id);
  assert.equal(recommendedSubject(catalog,guidedData({}),labActivity(settings)),'mca');
  assert.equal(stopLab(initial,day).sessions.length,0);
});

test('i materiali reali offrono tutti i formati per ognuno dei quattro esami',async()=>{
  const manifest=JSON.parse(await readFile(new URL('../content/manifest.json',import.meta.url),'utf8'));
  const chapters=[];
  for(const subject of manifest.subjects){
    for(const entry of subject.chapters)chapters.push(validateChapter(JSON.parse(await readFile(new URL('../'+entry.file,import.meta.url),'utf8'))));
  }
  const catalog=combineCatalog({subjects:manifest.subjects,chapters,errors:[]},[]);
  const settings=Object.fromEntries(chapters.map(ch=>['learning:'+ch.id,{subjectId:ch.subjectId,units:{all:{seenCards:ch.cards.map(card=>card.id)}}}]));
  for(const subject of catalog.subjects){
    const pool=labPool(catalog,settings,subject.id);
    for(const kind of Object.keys(LAB_KINDS))assert.ok(pool.some(item=>item.kind===kind),subject.id+': '+kind);
    for(const item of pool){
      assert.equal(catalog.chapters.find(ch=>ch.id===item.chapterId).subjectId,subject.id);
      assert.ok(item.answer.trim());
      assert.ok(LAB_RUBRICS[item.kind].length);
      if(item.kind==='method')assert.ok(item.page>0);
      else assert.ok(item.reference);
    }
    const error=pool.find(item=>item.kind==='error');
    assert.equal(error.answer,catalog.cards.find(card=>card.id===error.cardId).answer);
  }
  for(const error of labErrors)assert.ok(catalog.cards.some(card=>card.id===error.cardId));
});
