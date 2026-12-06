import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateChapter} from '../js/catalog.js';
import {manualKey,manualState,manualStep,manualActivities,manualPractice,advanceManual,referenceSections,manualReadyCards} from '../js/manual-study.js';
import {manualSimulations,simulationValues,simulationResult} from '../js/manual-activities.js';
import {learningProgress,learningUnits,learningState} from '../js/learning.js';
import {completedLearning,materialIndex,studyPace,TIME_KEY} from '../js/planning.js';
const read=async path=>JSON.parse(await readFile(new URL('../'+path,import.meta.url),'utf8'));

test('studio dal manuale: tutti i sedici capitoli, 530 sezioni integre e pagine consultabili',async()=>{
  let total=0,worked=0,expectedWorked=0,tables=0,simulations=0,cards=0;
  for(let n=1;n<=16;n++){
    const chapter=validateChapter(await read(`content/subjects/cdg/${String(n).padStart(2,'0')}-capitolo.json`));
    const reader=await read(`content/readers/${chapter.id}.json`),state=manualState({},chapter.id);
    for(const section of reader.sections){
      expectedWorked+=section.blocks.filter(block=>block.worked?.length).length;
      assert.ok(section.pages?.length&&section.pages.every(page=>page>=1&&page<=220),chapter.id+'/'+section.id);
      const activities=manualActivities(chapter,section);
      assert.ok(activities.length>0);
      for(const activity of activities){
        assert.ok(section.blocks[activity.blockIndex]);
        if(activity.kind==='worked'){worked++;assert.deepEqual(activity.steps,section.blocks[activity.blockIndex].worked);}
        if(activity.kind==='table'){tables++;assert.ok(section.blocks[activity.blockIndex].table.includes(activity.row));}
        if(activity.kind==='simulation')simulations++;
        const practice=manualPractice(activity);
        if(practice)assert.ok(practice.choices.some(choice=>choice.id===practice.answer));
      }
      state.sections[section.id]={completedAt:'2026-12-06'};total++;
    }
    assert.deepEqual(manualReadyCards(chapter,reader.sections,state),chapter.cards.map(card=>card.id));
    cards+=chapter.cards.length;
  }
  assert.equal(total,530);assert.equal(cards,2842);assert.equal(simulations,3);
  assert.equal(worked,expectedWorked);assert.ok(worked>0&&tables>0);
});

test('esempi esplorabili: risultati del manuale e limiti dei parametri',()=>{
  const efficiency=manualSimulations['cdg-c01/3'];
  assert.deepEqual(simulationResult(efficiency,{}),{efficacy:90,productivity:0.06,plannedProductivity:0.05});
  assert.equal(simulationResult(efficiency,{hours:600}).efficacy,90);
  const depreciation=manualSimulations['cdg-c02/2-7'],r=simulationResult(depreciation,{});
  assert.equal(r.annual,20000);assert.deepEqual(r.schedule.map(row=>row.net),[80000,60000,40000,20000]);
  assert.equal(simulationValues(depreciation,{cost:20000,residual:100000}).residual,20000);
  assert.equal(simulationValues(depreciation,{years:0}).years,1);
  const margin=simulationResult(manualSimulations['cdg-c03/3-1'],{});
  assert.equal(margin.cost,88000);assert.equal(margin.margin,32000);
});

test('lettura prima delle attività, aiuti persistenti e completamento senza voti',()=>{
  const chapter={id:'cdg-local',cards:[]},section={id:'s',title:'Un procedimento',blocks:[{worked:[{text:'Dati iniziali'},{text:'Calcolo intermedio'},{text:'Risultato finale'}]}]},sections=[section];
  let state=manualState({},chapter.id);
  assert.throws(()=>advanceManual(state,chapter,sections,section,'finish'),/lettura/);
  assert.throws(()=>advanceManual(state,chapter,sections,section,'next'),/Passaggio/);
  state=advanceManual(state,chapter,sections,section,'read');
  const activity=manualActivities(chapter,section)[0];
  assert.equal(manualStep(state,section).revealed[activity.id],undefined);
  state=advanceManual(state,chapter,sections,section,'worked-start');
  state=advanceManual(state,chapter,sections,section,'reveal');
  assert.equal(manualStep(state,section).revealed[activity.id],2);
  state=manualState({[manualKey(chapter.id)]:state},chapter.id);
  state=advanceManual(state,chapter,sections,section,'next');
  const task=manualPractice(activity);
  assert.equal(task.choices.find(choice=>choice.id===task.answer).label,'Risultato finale');
  state=advanceManual(state,chapter,sections,section,'practice-choose',{choice:'0'});
  state=advanceManual(state,chapter,sections,section,'next');
  state=advanceManual(state,chapter,sections,section,'finish',{workUnits:3});
  assert.ok(state.sections.s.completedAt);assert.equal(state.sections.s.workUnits,3);
  assert.doesNotMatch(JSON.stringify(state),/verifiedAt|rating|attempts|successes/);
});

test('ripassi: la sola introduzione al bilancio non sblocca le schede degli approfondimenti',async()=>{
  const chapter=validateChapter(await read('content/subjects/cdg/02-capitolo.json'));
  const reader=await read('content/readers/cdg-c02.json');
  const state=manualState({},chapter.id);state.sections.bilancio={completedAt:'2026-12-06'};
  const ready=manualReadyCards(chapter,reader.sections,state);
  const deep=chapter.cards.find(card=>card.reference.includes('§2.A'));
  assert.ok(ready.length>0&&ready.length<25);
  assert.equal(ready.includes(deep.id),false);
  assert.deepEqual(referenceSections(deep,reader.sections),['2-a']);
  state.sections['2-a']={completedAt:'2026-12-06'};
  assert.ok(manualReadyCards(chapter,reader.sections,state).includes(deep.id));
});

test('numeri riordinati e intervalli: si seguono i titoli attuali e tutte le sezioni richieste',async()=>{
  const reader=await read('content/readers/cdg-c03.json');
  assert.deepEqual(referenceSections({reference:'Manuale, §3.1, pagina PDF 22'},reader.sections),['3-5']);
  assert.deepEqual(referenceSections({reference:'Manuale, §3.9, pagina PDF 26'},reader.sections),['3-1']);
  assert.deepEqual(referenceSections({reference:'Manuale, §3.1–3.3, pagina PDF 22'},reader.sections),['3-5','3-6','3-7']);
  assert.deepEqual(referenceSections({reference:'Manuale, §non risolto, pagina PDF 22'},reader.sections),[]);
});

test('piano e percorso precedente condividono il primo studio senza contare due volte le sezioni',async()=>{
  const chapter=validateChapter(await read('content/subjects/cdg/01-capitolo.json'));
  const reader=await read('content/readers/cdg-c01.json'),section=reader.sections.find(s=>s.id==='1');
  const settings={'learning:cdg-c01':{subjectId:'cdg',units:{'section:1':{phase:'recap',completedAt:'2026-12-05',workUnits:2,seenCards:['legacy']}}},
    [manualKey(chapter.id)]:{subjectId:'cdg',sectionIds:reader.sections.map(s=>s.id),sections:{'1':{completedAt:'2026-12-06',workUnits:3}},readyCards:[chapter.cards[0].id],lastStudiedAt:'2026-12-06'}};
  const before=structuredClone(settings),progress=learningProgress(settings);
  assert.equal(completedLearning(settings,'cdg').length,1);
  assert.equal(learningState(settings,chapter).units['section:1'].completedAt,'2026-12-05');
  assert.deepEqual(progress[chapter.id].units['manual:seen'].seenCards,[chapter.cards[0].id]);
  assert.deepEqual(settings,before);
  const index=materialIndex({chapters:[chapter]},{[chapter.id]:reader});
  assert.ok(index.every(unit=>unit.path.startsWith('#/manual/cdg/')));
  assert.equal(learningUnits(chapter,reader).find(unit=>unit.id===section.id).unitId,'section:1');
  assert.equal(studyPace({...settings,[TIME_KEY]:{logs:[]}},'cdg',8).source,'initial');
});
