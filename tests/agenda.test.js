import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewAgenda,agendaBatch,selectAgendaItems,validAgendaDay} from '../js/agenda.js';
import {GUIDED_KEY} from '../js/guided.js';
import {LAB_KEY} from '../js/lab.js';
import {scoreReview} from '../js/scheduler.js';

const subjects=['cdg','mca','cyber','si'].map(id=>({id,name:id}));
const chapters=subjects.map(subject=>({id:subject.id+'-c01',subjectId:subject.id,title:subject.id,
  topics:[],cards:Array.from({length:15},(_,index)=>({id:subject.id+'-'+index,subjectId:subject.id,chapterId:subject.id+'-c01',
    question:'Domanda '+index,answer:'Prima parte. Seconda parte.',connections:[]}))}));
const catalog={subjects,chapters,cards:chapters.flatMap(ch=>ch.cards)};
const due=(dueOn,lastRating=1)=>({attempts:1,dueOn,lastRating});
const settings={
  'learning:cdg-c01':{subjectId:'cdg',units:{section:{seenCards:chapters[0].cards.map(card=>card.id)}}},
  [GUIDED_KEY]:{cards:{'cdg-0':due('2026-12-03')},exercises:{'mixed:cdg-c01':due('2026-12-05')},sessions:[]},
  [LAB_KEY]:{attempts:{'oral:cdg-0':{subjectId:'cdg',chapterId:'cdg-c01',kind:'oral',result:'partial',dueOn:'2026-12-05'}},sessions:[]}
};

test('agenda unica: aggrega le modalità senza confondere attività e concetti',()=>{
  const reviews={'cdg-0':due('2026-12-02'),'mca-0':due('2026-12-08')};
  const original=structuredClone({reviews,settings});
  const agenda=reviewAgenda(catalog,reviews,settings,'2026-12-05');
  assert.equal(agenda.due,4);
  assert.equal(agenda.overdue,2);
  assert.equal(agenda.todayCount,2);
  assert.deepEqual(agenda.bySource,{flashcards:1,guided:2,lab:1});
  assert.deepEqual(agenda.bySubject,{cdg:4,mca:0,cyber:0,si:0});
  assert.equal(agenda.days.find(day=>day.day==='2026-12-08').count,1);
  assert.deepEqual({reviews,settings},original);
});

test('filtri per materia, percorso e giorno; nessun avvio anticipato di attività future',()=>{
  const agenda=reviewAgenda(catalog,{'mca-0':due('2026-12-06')},settings,'2026-12-05');
  assert.equal(selectAgendaItems(agenda,{source:'guided'}).length,2);
  assert.equal(selectAgendaItems(agenda,{subject:'mca',day:'2026-12-06'}).length,1);
  assert.equal(selectAgendaItems(agenda,{source:'guided',day:'2026-12-05'}).length,1);
  assert.equal(agendaBatch(agenda,'guided',{day:'2026-12-05'})[0].kind,'case');
  assert.equal(agendaBatch(agenda,'flashcards',{day:'2026-12-06'}).length,0);
});

test('gruppi brevi per una materia e ordine delle scadenze conservato',()=>{
  const reviews=Object.fromEntries(catalog.cards.map(card=>[card.id,due(card.id.startsWith('mca')?'2026-12-01':'2026-12-02')]));
  const agenda=reviewAgenda(catalog,reviews,{},'2026-12-05');
  const batch=agendaBatch(agenda,'flashcards');
  assert.equal(batch.length,10);
  assert.ok(batch.every(item=>item.subjectId==='mca'));
  assert.equal(agendaBatch(agenda,'flashcards',{subject:'si'})[0].subjectId,'si');
  const one=agendaBatch(agenda,'flashcards',{key:'flashcards:cdg-3'});
  assert.deepEqual(one.map(item=>item.id),['cdg-3']);
});

test('letture e spunte non generano scadenze; record orfani o non validi restano conservati',()=>{
  const records={'unknown':due('2026-12-04'),'cdg-0':due('2026-02-31'),'cdg-1':{attempts:0,readAt:'2026-12-01'}};
  const original=structuredClone(records);
  const agenda=reviewAgenda(catalog,records,{'completion:cdg':{chapters:{'cdg-c01':true}}},'2026-12-05');
  assert.equal(agenda.due,0);
  assert.equal(agenda.unavailable.length,2);
  assert.equal(agenda.unavailable.filter(item=>item.overdue).length,1);
  assert.deepEqual(records,original);
  assert.equal(validAgendaDay('2026-02-31'),false);
  assert.equal(validAgendaDay('2028-02-29'),true);
  assert.throws(()=>reviewAgenda(catalog,{},{} ,'bad'),/Data/);
});

test('valutare una flashcard aggiorna solo il relativo ripasso nell’agenda',()=>{
  const reviews={'cdg-0':due('2026-12-02')};
  const before=reviewAgenda(catalog,reviews,settings,'2026-12-05');
  reviews['cdg-0']=scoreReview({id:'cdg-0',...reviews['cdg-0']},2,new Date(2026,11,5,20));
  const after=reviewAgenda(catalog,reviews,settings,'2026-12-05');
  assert.equal(after.due,before.due-1);
  assert.equal(after.bySource.guided,before.bySource.guided);
  assert.equal(after.bySource.lab,before.bySource.lab);
});

test('calendario corretto sui cambi di ora legale e a fine anno',()=>{
  const summer=reviewAgenda(catalog,{},{} ,'2027-03-27');
  assert.deepEqual(summer.days.slice(0,3).map(day=>day.day),['2027-03-27','2027-03-28','2027-03-29']);
  const winter=reviewAgenda(catalog,{},{} ,'2026-12-30');
  assert.equal(winter.days[2].day,'2027-01-01');
});
