import test from 'node:test';
import assert from 'node:assert/strict';
import {completionKey, completionSummary, completionRecord, isChapterCompleted} from '../js/completion.js';
import {initDatabase, put, getAll, exportBackup, importBackup} from '../js/db.js';

const chapters=[{id:'si-c01',subjectId:'si'},{id:'si-c02',subjectId:'si'}];

test('completamento di un esame, stato parziale e riapertura di un capitolo',()=>{
  const settings={};
  assert.deepEqual(completionSummary(chapters,settings),{total:2,completed:0,all:false,partial:false});
  let record=completionRecord(settings,'si',chapters,true);
  settings[record.key]=record.value;
  assert.equal(completionSummary(chapters,settings).all,true);
  record=completionRecord(settings,'si',[chapters[0]],false);
  settings[record.key]=record.value;
  assert.deepEqual(completionSummary(chapters,settings),{total:2,completed:1,all:false,partial:true});
  assert.equal(isChapterCompleted(settings,chapters[1]),true);
});

test('nuovi capitoli rimangono da completare e un esame vuoto non risulta completo',()=>{
  const record=completionRecord({},'si',chapters,true);
  const settings={[record.key]:record.value};
  assert.equal(completionSummary([...chapters,{id:'si-c03',subjectId:'si'}],settings).partial,true);
  assert.equal(completionSummary([],settings).all,false);
});

test('la modifica conserva altri capitoli, preferenze, verifiche e risultati',()=>{
  const settings={theme:'dark','verification-attempt:test':{result:'partial'},
    [completionKey('cdg')]:{chapters:{'cdg-c01':true}},
    [completionKey('si')]:{chapters:{'si-c99':true}}};
  const original=structuredClone(settings);
  const record=completionRecord(settings,'si',chapters,true);
  assert.deepEqual(settings,original);
  assert.equal(record.value.chapters['si-c99'],true);
  assert.throws(()=>completionRecord(settings,'cdg',chapters,true),/non valida/);
  assert.throws(()=>completionRecord(settings,'si',[],true),/non valida/);
});

test('spunte salvate, ricaricate e incluse nei backup compatibili',async()=>{
  globalThis.window={};
  await initDatabase();
  const record=completionRecord({},'si',chapters,true);
  await put('settings',record);
  const load=async()=>Object.fromEntries((await getAll('settings')).map(entry=>[entry.key,entry.value]));
  assert.equal(completionSummary(chapters,await load()).all,true);
  assert.deepEqual(await getAll('reviews'),[]);
  assert.deepEqual(await getAll('history'),[]);
  const backup=await exportBackup();
  const reopened=completionRecord(await load(),'si',[chapters[0]],false);
  await put('settings',reopened);
  await importBackup(backup);
  assert.equal(completionSummary(chapters,await load()).partial,true);
  await importBackup(backup,{overwrite:true});
  assert.equal(completionSummary(chapters,await load()).all,true);
});
