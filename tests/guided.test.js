import test from 'node:test';
import assert from 'node:assert/strict';
import {GUIDED_KEY, guidedData, recommendedSubject, guidedSubjects, guidedCoverage, makeGuidedPlan, startGuidedSession,
  answerChecklist, revealGuidedAnswer, markGuidedRead, rateGuidedItem, resumeAfterBreak, stopGuidedSession} from '../js/guided.js';

const cards=Array.from({length:35},(_,i)=>({id:'card-'+i,subjectId:'cdg',chapterId:'cdg-c01',
  topicId:'topic-'+Math.floor(i/5),question:'Domanda '+i,answer:'Prima parte. Seconda parte.',connections:[]}));
const catalog={subjects:['cdg','mca','cyber','si'].map(id=>({id})),cards,
  chapters:[{id:'cdg-c01',subjectId:'cdg',local:true,cards,topics:[]}]};
const day1=new Date(2026,11,5,20),day2=new Date(2026,11,6,20);
const empty=()=>guidedData({});
const single=(progress={},mode='learn')=>({...empty(),cards:progress,
  active:startGuidedSession({subjectId:'cdg',minutes:120,items:[{kind:'card',id:'card-0',chapterId:'cdg-c01',mode}]},day1)});
function correct(data, now=day1){
  let next=data.active.phase==='learn'?markGuidedRead(data,now):data;
  next=revealGuidedAnswer(next);
  next.active.checks=[0,1];
  return rateGuidedItem(next,catalog,2,now);
}

test('piano di due ore limitato e progressivo con ripassi prima delle novità',()=>{
  const saved=empty();
  saved.cards['card-0']={attempts:1,lastRating:0,dueOn:'2026-12-05'};
  const plan=makeGuidedPlan(catalog,saved,'cdg',120,day1);
  assert.equal(plan.blocks.reduce((a,b)=>a+b),120);
  assert.equal(plan.items.length,15);
  assert.equal(plan.items[0].mode,'review');
  assert.equal(plan.newCount,14);
  assert.equal(new Set(plan.items.map(item=>item.id)).size,plan.items.length);
  assert.throws(()=>makeGuidedPlan(catalog,saved,'bad',120,day1),/Materia/);
  assert.throws(()=>makeGuidedPlan(catalog,saved,'cdg',1,day1),/Durata/);
});

test('rotazione bilanciata tra i quattro esami e nessuna nuova scheda saltata',()=>{
  const saved=empty();
  const rotation=[];
  for(let i=0;i<8;i++){
    const subjectId=recommendedSubject(catalog,saved);
    rotation.push(subjectId);
    saved.sessions.push({subjectId,finishedAt:new Date(2026,11,5+i,20).toISOString()});
  }
  assert.deepEqual(rotation,['cdg','mca','cyber','si','cdg','mca','cyber','si']);
  for(const card of cards.slice(0,15))saved.cards[card.id]={attempts:1,dueOn:'2026-12-20'};
  assert.equal(makeGuidedPlan(catalog,saved,'cdg',120,day1).items[0].id,'card-15');
});

test('attività parziali e vecchia preferenza per CDG non nascondono gli esami mai iniziati',()=>{
  const saved=empty();
  saved.completedSessions=3;
  saved.cards['card-0']={readAt:day1.toISOString()};
  assert.equal(recommendedSubject(catalog,saved),'mca');
  const overview=guidedSubjects(catalog,saved,'2026-12-05');
  assert.equal(overview.length,4);
  assert.equal(overview.find(s=>s.id==='cdg').read,1);
  assert.equal(overview.find(s=>s.id==='mca').lastStudiedAt,null);
  saved.sessions=[{subjectId:'cdg',finishedAt:day1.toISOString()},
    {subjectId:'mca',finishedAt:day2.toISOString()}];
  assert.equal(recommendedSubject(catalog,saved),'cyber');
  saved.exercises['case-si']={subjectId:'si',lastReviewedAt:day2.toISOString()};
  saved.sessions.push({subjectId:'cyber',finishedAt:day2.toISOString()});
  assert.equal(recommendedSubject(catalog,saved),'cdg');
});

test('tutte le durate rispettano il budget e i ripassi in eccesso sono espliciti',()=>{
  const saved=empty();
  for(const card of cards)saved.cards[card.id]={attempts:1,dueOn:'2026-12-04',lastRating:1};
  for(const minutes of [120,150,180]){
    const plan=makeGuidedPlan(catalog,saved,'cdg',minutes,day1);
    assert.equal(plan.blocks.reduce((a,b)=>a+b),minutes);
    assert.equal(plan.remainingDue+plan.reviewCount,35);
    assert.ok(plan.reviewCount<=25);
  }
});

test('lettura e primo successo non sono una verifica nel tempo',()=>{
  const original=single();
  const read=markGuidedRead(original,day1);
  assert.equal(original.active.phase,'learn');
  assert.equal(read.active.phase,'question');
  assert.equal(guidedCoverage(cards.slice(0,5),read.cards).status,'started');
  const after=correct(read);
  assert.equal(after.active.phase,'done');
  assert.equal(after.cards['card-0'].verifiedAt,null);
  assert.equal(after.cards['card-0'].dueOn,'2026-12-06');
  assert.equal(after.cards['card-0'].id,'card-0');
  assert.equal(after.cards['card-0'].subjectId,'cdg');
  assert.equal(after.completedSessions,1);
});

test('un richiamo completo successivo senza aiuti verifica la scheda',()=>{
  const initial=correct(single());
  const next=correct(single(initial.cards,'review'),day2);
  assert.ok(next.cards['card-0'].verifiedAt);
  assert.equal(guidedCoverage([cards[0]],next.cards).status,'verified');
  assert.notEqual(guidedCoverage(cards.slice(0,5),next.cards).status,'verified');
});

test('stesso giorno, indizio e rilettura impediscono la verifica',()=>{
  const initial=correct(single());
  assert.equal(correct(single(initial.cards,'review'),day1).cards['card-0'].verifiedAt,null);
  const hinted=single(initial.cards,'review');
  hinted.active.hinted=true;
  assert.equal(correct(hinted,day2).cards['card-0'].verifiedAt,null);
  const reread=single(initial.cards,'learn');
  assert.equal(correct(reread,day2).cards['card-0'].verifiedAt,null);
});

test('una risposta incompleta crea un solo recupero e toglie la verifica',()=>{
  const initial=correct(single());
  const verified=correct(single(initial.cards,'review'),day2);
  let retry=revealGuidedAnswer(single(verified.cards,'review'));
  retry=rateGuidedItem(retry,catalog,0,day2);
  assert.equal(retry.cards['card-0'].verifiedAt,null);
  assert.equal(retry.active.items.length,2);
  assert.equal(retry.active.phase,'break');
  retry=resumeAfterBreak(retry);
  const repaired=correct(retry,day2);
  assert.equal(repaired.cards['card-0'].verifiedAt,null);
  assert.equal(repaired.cards['card-0'].assisted,true);
  retry=revealGuidedAnswer(retry);
  retry=rateGuidedItem(retry,catalog,0,day2);
  assert.equal(retry.active.items.length,2);
  assert.equal(retry.active.phase,'done');
});

test('non basta aprire la soluzione per indicare una risposta completa',()=>{
  const next=revealGuidedAnswer(markGuidedRead(single(),day1));
  assert.throws(()=>rateGuidedItem(next,catalog,2,day1),/Confronta tutti/);
  assert.throws(()=>rateGuidedItem(single(),catalog,0,day1),/Mostra prima/);
  assert.deepEqual(answerChecklist('Un valore: 2.5. Secondo punto!\n- Terzo punto'),['Un valore: 2.5.','Secondo punto!','Terzo punto']);
});

test('lo stato si riprende integralmente e non modifica il record salvato',()=>{
  const state=markGuidedRead(single(),day1);
  state.active.answer='Risposta in bozza';
  const settings={[GUIDED_KEY]:structuredClone(state),'completion:cdg':{chapters:{'cdg-c01':true}}};
  const loaded=guidedData(settings);
  assert.deepEqual(loaded,state);
  loaded.active.answer='Modificata';
  assert.equal(settings[GUIDED_KEY].active.answer,'Risposta in bozza');
  assert.equal(settings['completion:cdg'].chapters['cdg-c01'],true);
});

test('un argomento non diventa verificato con una sola scheda o con una spunta manuale',()=>{
  const records=Object.fromEntries(cards.slice(0,5).map(card=>[card.id,{readAt:day1.toISOString(),attempts:1}]));
  records['card-0'].verifiedAt=day2.toISOString();
  assert.equal(guidedCoverage(cards.slice(0,5),records).status,'learning');
  for(const record of Object.values(records))record.verifiedAt=day2.toISOString();
  assert.equal(guidedCoverage(cards.slice(0,5),records).status,'verified');
  assert.equal(guidedCoverage([],records).status,'new');
});

test('terminare prima conserva i progressi e non segna le attività restanti come affrontate',()=>{
  const saved=empty();
  saved.active=startGuidedSession(makeGuidedPlan(catalog,saved,'cdg',120,day1),day1);
  const progressed=correct(saved,day1);
  const stopped=stopGuidedSession(progressed,day1);
  assert.equal(stopped.active.phase,'done');
  assert.equal(stopped.active.endedEarly,true);
  assert.equal(stopped.cards['card-0'].attempts,1);
  assert.equal(stopped.cards['card-1'],undefined);
  assert.equal(stopped.sessions[0].endedEarly,true);
  assert.equal(stopped.completedSessions,1);
  assert.equal(stopGuidedSession(saved,day1).completedSessions,0);
  assert.throws(()=>stopGuidedSession(stopped,day1),/Nessuna sessione/);
});

test('ripassi brevi dell’agenda: niente pause o ripetizioni aggiunte al gruppo scelto',()=>{
  const state=single({},'review');
  state.active.reviewOnly=true;
  const after=rateGuidedItem(revealGuidedAnswer(state),catalog,0,day1);
  assert.equal(after.active.items.length,1);
  assert.equal(after.active.phase,'done');
  assert.equal(after.cards['card-0'].dueOn,'2026-12-06');
});
