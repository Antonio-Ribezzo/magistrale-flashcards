import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CDG_MOVES,CDG_SECTION_ORDER,cdgSectionDestination,migrateCdgProgress} from '../js/cdg-reorganization.js';
import {validateChapter} from '../js/catalog.js';

const read=async path=>JSON.parse(await readFile(new URL('../'+path,import.meta.url),'utf8'));

test('riordino CDG: sezioni nei capitoli corretti e teoria prima delle verifiche',async()=>{
  const readers=await Promise.all([1,2,3].map(n=>read(`content/readers/cdg-c0${n}.json`)));
  for(let i=0;i<3;i++)assert.deepEqual(readers[i].sections.map(s=>s.id),CDG_SECTION_ORDER['cdg-c0'+(i+1)]);
  const first=new Set(readers[0].sections.map(s=>s.id));
  assert.ok(Object.keys(CDG_MOVES).every(id=>!first.has(id)));
  assert.ok(readers[1].sections.findIndex(s=>s.id==='bilancio')>readers[1].sections.findIndex(s=>s.id==='2-14'));
  const numbered=readers[2].sections.map(s=>s.title.match(/^3\.(\d+)\s/)).filter(Boolean).map(m=>Number(m[1]));
  assert.deepEqual(numbered,Array.from({length:12},(_,i)=>i+1));
  assert.equal(readers[2].sections.at(-2).title,'3.11 Verifica dell’apprendimento — teoria ed esercizi');
  assert.equal(readers[2].sections.at(-1).title,'3.12 Raccordo con i capitoli successivi');
});

test('45 schede spostate con ID invariati e riferimenti coerenti alla nuova paginazione',async()=>{
  const chapters=await Promise.all([1,2,3].map(async n=>validateChapter(await read(`content/subjects/cdg/0${n}-capitolo.json`))));
  assert.deepEqual(chapters.map(c=>c.cards.length),[69,123,108]);
  const expected=[114,98,88].flatMap((count,i)=>Array.from({length:count},(_,n)=>`cdg-c0${i+1}-q${String(n+1).padStart(3,'0')}`));
  assert.deepEqual(chapters.flatMap(c=>c.cards.map(card=>card.id)).sort(),expected.sort());
  assert.equal(chapters[1].cards.filter(c=>c.topicId==='cdg-c01-t15').length,25);
  assert.equal(chapters[2].cards.filter(c=>c.topicId==='cdg-c01-t16').length,20);
  const bounds=[[2,11],[12,21],[22,28]];
  for(let i=0;i<chapters.length;i++)for(const card of chapters[i].cards){
    const match=card.reference.match(/pagin[ae] PDF (\d+)(?:–(\d+))?/);
    assert.ok(match,card.id);
    assert.ok(Number(match[1])>=bounds[i][0]&&Number(match[2] || match[1])<=bounds[i][1],card.id+' '+card.reference);
  }
});

test('migrazione: progressi, cronometro e ripassi conservati; nessuna falsa conclusione del capitolo',()=>{
  const card={id:'cdg-c01-q070',subjectId:'cdg',chapterId:'cdg-c02',topicId:'cdg-c01-t15',reference:'pagina PDF 18'};
  const catalog={cards:[card]};
  const step={phase:'recap',completedAt:'2026-12-05',seenCards:[card.id],workUnits:4};
  const settings={'completion:cdg':{chapters:{'cdg-c01':true}},'reading:cdg-c01':'2-a',
    'learning:cdg-c01':{subjectId:'cdg',currentUnitId:'section:bilancio',unitIds:['section:1','section:bilancio'],units:{'section:1':{phase:'read'},'section:bilancio':step}},
    'study-time':{active:{baseline:['cdg-c01|section:bilancio'],chapterId:'cdg-c01',unitId:'section:bilancio'},logs:[{seconds:600,completedUnits:[{id:'cdg-c01|section:bilancio',weight:4}]}]},
    'guided-study':{cards:{[card.id]:{id:card.id,chapterId:'cdg-c01',attempts:3}},active:{items:[{kind:'card',id:card.id,chapterId:'cdg-c01'}]}},
    'study-lab':{active:{items:[{cardId:card.id,chapterId:'cdg-c01',reference:'pagina PDF 10'}]}}};
  const reviews={[card.id]:{id:card.id,chapterId:'cdg-c01',topicId:card.topicId,attempts:4,dueOn:'2026-12-10',interval:14}};
  const original=structuredClone(settings),result=migrateCdgProgress(settings,catalog,reviews);
  assert.deepEqual(settings,original);
  for(const entry of result.settings)settings[entry.key]=entry.value;
  const target=settings['learning:cdg-c02'];
  assert.deepEqual(target.units['section:bilancio'],step);
  assert.equal(target.unitIds.length,CDG_SECTION_ORDER['cdg-c02'].length);
  assert.ok(target.unitIds.some(id=>!target.units[id]?.completedAt));
  assert.equal(settings['learning:cdg-c01'].units['section:bilancio'],undefined);
  assert.deepEqual(settings['completion:cdg'],original['completion:cdg']);
  assert.equal(settings['reading:cdg-c02'],'2-a');
  assert.equal(settings['reading:cdg-c01'],'13');
  assert.deepEqual(settings['study-time'].active.baseline,['cdg-c02|section:bilancio']);
  assert.equal(settings['study-time'].logs[0].seconds,600);
  assert.equal(settings['guided-study'].active.items[0].chapterId,'cdg-c02');
  assert.equal(settings['study-lab'].active.items[0].reference,card.reference);
  assert.deepEqual(result.reviews,[{...reviews[card.id],chapterId:'cdg-c02'}]);
  for(const review of result.reviews)reviews[review.id]=review;
  assert.deepEqual(migrateCdgProgress(settings,catalog,reviews),{settings:[],reviews:[]});
});

test('migrazione ripetibile dopo import, conflitti conservativi e vecchi collegamenti',()=>{
  const settings={'learning:cdg-c01':{units:{'section:3-a':{phase:'read',seenCards:['old']}}},
    'learning:cdg-c03':{units:{'section:3-a':{phase:'concept',conceptIndex:2,seenCards:['new']},'section:3-3':{phase:'concept',conceptIndex:5}}}};
  const result=migrateCdgProgress(settings,{cards:[]});
  const state=result.settings.find(entry=>entry.key==='learning:cdg-c03').value;
  assert.equal(state.units['section:3-a'].phase,'concept');
  assert.deepEqual(state.units['section:3-a'].seenCards,['old','new']);
  assert.equal(state.units['section:3-3'].conceptIndex,1);
  assert.equal(cdgSectionDestination('cdg-c01','2-a'),'cdg-c02');
  assert.equal(cdgSectionDestination('cdg-c01','3-a'),'cdg-c03');
  assert.equal(cdgSectionDestination('cdg-c03','3-1'),'cdg-c03');
  assert.deepEqual(migrateCdgProgress({}, {cards:[]}),{settings:[],reviews:[]});
});
