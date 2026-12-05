import test from 'node:test';
import assert from 'node:assert/strict';
import {PLAN_KEY,TIME_KEY,planConfig,validatePlan,makeStudyPlan,studyPace} from '../js/planning.js';
import {startStudyTime,checkpointStudyTime,pauseStudyTime,resumeStudyTime,finishStudyTime} from '../js/study-time.js';

const catalog={subjects:['a','b','c','d'].map(id=>({id,name:id})),chapters:['a','b','c','d'].map(id=>({id:id+'-1',subjectId:id}))};
const index=catalog.subjects.map(({id})=>({id:id+'-1|u',unitId:'u',chapterId:id+'-1',subjectId:id,title:id,weight:100,path:'#/learn/'+id}));
const today='2026-12-05';

test('default: obiettivo metà gennaio, due ore tutti i giorni, appelli sconosciuti',()=>{
  const config=planConfig({},catalog);
  assert.equal(config.readyBy,'2027-01-15');
  assert.deepEqual(config.weeklyMinutes,Array(7).fill(120));
  assert.ok(Object.values(config.exams).every(exam=>exam.date===''));
  assert.throws(()=>validatePlan({...config,weeklyMinutes:[-1]},catalog));
  assert.throws(()=>validatePlan({...config,readyBy:'2027-02-30'},catalog));
});

test('piano: tutte le materie, budget rispettati, massimo due materie al giorno e margine finale',()=>{
  const plan=makeStudyPlan(catalog,{},index,{today});
  for(const day of plan.days){
    assert.ok(new Set(day.blocks.map(block=>block.subjectId)).size<=2);
    assert.ok(day.newMinutes+day.reviewMinutes<=day.minutes);
    assert.ok(day.blocks.every(block=>block.minutes<=45));
    if(day.day>'2027-01-12')assert.equal(day.newMinutes,0);
  }
  assert.ok(plan.subjects.every(subject=>subject.scheduledMinutes>0));
  assert.equal(plan.shortfallMinutes,plan.estimatedMinutes-plan.subjects.reduce((sum,s)=>sum+s.scheduledMinutes,0));
  assert.equal(makeStudyPlan(catalog,{},index,{today,includeExtra:true}).totalMinutes,plan.totalMinutes*1.5);
});

test('appelli anticipati, giorni liberi e tempo già registrato riducono la disponibilità',()=>{
  const config=planConfig({},catalog);config.weeklyMinutes[0]=0;config.exams.a.date='2026-12-10';
  const settings={[PLAN_KEY]:config,[TIME_KEY]:{logs:[{seconds:1800,days:{[today]:1800}}]}};
  const plan=makeStudyPlan(catalog,settings,index,{today,includeExtra:true});
  assert.equal(plan.days[0].minutes,150);
  assert.ok(plan.days.filter(day=>new Date(day.day+'T12:00:00').getDay()===0).every(day=>day.minutes===0));
  assert.ok(plan.days.filter(day=>day.day>'2026-12-07').every(day=>!day.blocks.some(block=>block.subjectId==='a')));
  assert.ok(plan.subjects[0].shortfallMinutes>0);
  assert.equal(makeStudyPlan(catalog,{[PLAN_KEY]:{...config,readyBy:'2026-12-01'}},index,{today}).days.length,0);
});

test('spunte e sezioni studiate restano distinti, senza doppio conteggio',()=>{
  const settings={'completion:a':{chapters:{'a-1':true}},'learning:b-1':{subjectId:'b',units:{u:{completedAt:'2026-12-01'}}}};
  let plan=makeStudyPlan(catalog,settings,index,{today});
  assert.equal(plan.subjects[0].declared,1);assert.equal(plan.subjects[0].completed,0);
  assert.equal(plan.subjects[1].completed,1);assert.equal(plan.subjects[1].declared,0);
  settings[PLAN_KEY]={useManualCompletion:false};
  plan=makeStudyPlan(catalog,settings,index,{today});
  assert.equal(plan.subjects[0].remainingUnits,1);
});

test('calibrazione: soglie minime, campione per materia e ripiego generale',()=>{
  const log={kind:'learning',subjectId:'a',seconds:600,completedUnits:[{id:'u',weight:1}]};
  const settings={[TIME_KEY]:{logs:[log,log]}};
  assert.equal(studyPace(settings,'a',8).source,'initial');
  settings[TIME_KEY].logs.push(log);
  assert.equal(studyPace(settings,'a',8).source,'subject');
  assert.equal(studyPace(settings,'a',8).minutesPerWeight,10);
  assert.equal(studyPace(settings,'b',8).source,'general');
  settings[TIME_KEY].logs=settings[TIME_KEY].logs.map(log=>({...log,kind:'review'}));
  assert.equal(studyPace(settings,'a',8).source,'initial');
});

test('timer: pausa, ripresa, intervalli lunghi e nuovi completamenti effettivi',()=>{
  const context={subjectId:'a',kind:'learning'},start=new Date('2026-12-05T18:00:00Z');
  const settings={'learning:a-1':{subjectId:'a',units:{old:{completedAt:'x',workUnits:2}}}};
  let state=startStudyTime({active:null,logs:[]},context,settings,start);
  assert.throws(()=>startStudyTime(state,context,settings,start));
  state=pauseStudyTime(state,new Date(+start+10000));
  assert.equal(state.active.seconds,10);
  state=checkpointStudyTime(state,new Date(+start+100000));assert.equal(state.active.seconds,10);
  assert.throws(()=>resumeStudyTime(state,{subjectId:'b',kind:'learning'}));
  state=resumeStudyTime(state,context,new Date(+start+100000));
  state=checkpointStudyTime(state,new Date(+start+200000));
  assert.equal(state.active.seconds,40);assert.equal(state.active.running,false);
  settings['learning:a-1'].units.new={completedAt:'x',workUnits:3};
  state=finishStudyTime(state,settings,new Date(+start+300000));
  assert.equal(state.active,null);assert.equal(state.logs[0].seconds,40);
  assert.deepEqual(state.logs[0].completedUnits,[{id:'a-1|new',weight:3}]);
});

test('timer distribuisce il tempo a cavallo della mezzanotte locale',()=>{
  const start=new Date(2026,11,5,23,59,50);
  let state=startStudyTime({active:null,logs:[]},{subjectId:'a',kind:'review'},{},start);
  state=checkpointStudyTime(state,new Date(+start+20000));
  assert.deepEqual(state.active.days,{'2026-12-05':10,'2026-12-06':10});
  assert.deepEqual(finishStudyTime(state,{} ,new Date(+start+20000)).logs[0].completedUnits,[]);
});
