import test from 'node:test';
import assert from 'node:assert/strict';
import {loadReader,readerState,readerImageRatio} from '../js/reader.js';

test('il lettore condivide il caricamento in corso tra manuale e primo studio',async()=>{
  const originalFetch=globalThis.fetch;
  try{
    let resolve,requests=0;
    globalThis.fetch=()=>{
      requests++;
      return new Promise(done=>{resolve=done;});
    };
    const first=loadReader('cdg-c01');
    const second=loadReader('cdg-c01');
    assert.equal(first,second);
    resolve({ok:true,json:async()=>({sections:[{id:'one',pageRatio:.75,blocks:[{pageImage:'test-page.webp'}]}]})});
    await second;
    assert.equal(requests,1);
    assert.equal(readerState('cdg-c01').data.sections[0].id,'one');
    assert.equal(readerImageRatio('test-page.webp'),.75);
  }finally{globalThis.fetch=originalFetch;}
});

test('un errore di rete permette un nuovo tentativo esplicito senza ricaricare la pagina',async()=>{
  const originalFetch=globalThis.fetch;
  try{
    let requests=0;
    globalThis.fetch=async()=>{
      requests++;
      return requests===1?{ok:false,status:503}:{ok:true,json:async()=>({sections:[]})};
    };
    await loadReader('cdg-c02');
    assert.equal(readerState('cdg-c02').failed,true);
    await loadReader('cdg-c02');
    assert.equal(requests,1);
    await loadReader('cdg-c02',{retry:true});
    assert.equal(requests,2);
    assert.deepEqual(readerState('cdg-c02').data.sections,[]);
    assert.equal(readerState('cdg-c02').failed,undefined);
  }finally{globalThis.fetch=originalFetch;}
});
