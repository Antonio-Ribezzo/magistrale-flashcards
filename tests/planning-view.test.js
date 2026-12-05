import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlanning} from '../js/planning-view.js';
import {PLAN_KEY} from '../js/planning.js';

test('piano: caricamento condiviso, bozza conservata e salvataggio fallito senza perdere dati',async()=>{
  const catalog={subjects:[{id:'si',name:'Sistemi'}],chapters:[{id:'local',subjectId:'si',local:true,cards:[],topics:[]}],errors:[]};
  const settings={},messages=[];let fail=true;
  const view=createPlanning({getCatalog:()=>catalog,getSettings:()=>settings,getLocation:()=>'#/plan',
    put:async()=>{if(fail)throw new Error('disco pieno');},layout:html=>html,esc:String,btn:()=>'',link:()=>'',render:()=>{},toast:message=>messages.push(message)});
  const pending=view.prepare();assert.equal(view.prepare(),pending);
  view.handleInput({dataset:{planField:'readyBy'},type:'date',value:'2027-01-14'});
  await pending;
  assert.match(view.renderOverview(),/value="2027-01-14"/);
  await view.handleAction('plan-save');
  assert.equal(settings[PLAN_KEY],undefined);assert.equal(messages.at(-1),'disco pieno');
  fail=false;await view.handleAction('plan-save');
  assert.equal(settings[PLAN_KEY].readyBy,'2027-01-14');
  view.handleInput({dataset:{planField:'weeklyMinutes.1'},type:'number',value:'-2'});
  await view.handleAction('plan-save');
  assert.equal(settings[PLAN_KEY].weeklyMinutes[1],120);
});

test('il piano ricarica il materiale quando cambia il catalogo',async()=>{
  let catalog={subjects:[{id:'si',name:'Sistemi'}],chapters:[],errors:[]};
  const view=createPlanning({getCatalog:()=>catalog,getSettings:()=>({}),getLocation:()=>'#/plan',put:async()=>{},
    layout:html=>html,esc:String,btn:()=>'',link:()=>'',render:()=>{},toast:()=>{}});
  await view.prepare();
  assert.match(view.renderOverview(),/0\/0 sezioni/);
  catalog={...catalog,chapters:[{id:'local',subjectId:'si',local:true,cards:[{id:'a',topicId:'t',answer:'Concetto'}],topics:[{id:'t',title:'Tema'}]}]};
  assert.match(view.renderOverview(),/Caricamento/);
  await view.prepare();
  assert.match(view.renderOverview(),/0\/1 sezioni/);
});
