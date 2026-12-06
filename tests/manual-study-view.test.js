import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {validateChapter} from '../js/catalog.js';
import {createManualStudy} from '../js/manual-study-view.js';
import {manualKey} from '../js/manual-study.js';
const read=async path=>JSON.parse(await readFile(new URL('../'+path,import.meta.url),'utf8'));

test('manuale sempre consultabile, errore di salvataggio, simulazione ripresa e ricomposizione con aiuti',async()=>{
  const previousFetch=globalThis.fetch;
  globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))});
  try{
    const chapter=validateChapter(await read('content/subjects/cdg/01-capitolo.json'));
    const reader=await read('content/readers/cdg-c01.json');
    const {loadReader}=await import('../js/reader.js');await loadReader(chapter.id);
    const settings={},messages=[];let fail=false,html,ui,hash='#/manual/cdg/cdg-c01/3';
    const dependencies={getCatalog:()=>({chapters:[chapter],cards:chapter.cards}),getSettings:()=>settings,getLocation:()=>hash,setLocation:value=>{hash=value;},
      put:async()=>{if(fail)throw new Error('Spazio esaurito');},layout:String,esc:String,rich:String,btn:(label,action)=>`<button data-action="${action}">${label}</button>`,link:(to,label)=>`<a href="${to}">${label}</a>`,readerBlock:block=>`<div>${JSON.stringify(block)}</div>`,toast:message=>messages.push(message),
      render:()=>{html=ui.renderLesson(chapter.id,hash.split('/').at(-1));}};
    ui=createManualStudy(dependencies);html=ui.renderLesson(chapter.id,'3');
    assert.match(html,/Non devi rispondere a domande/);
    assert.match(html,/#page=3/);
    assert.equal(ui.getStudyContext().kind,'learning');
    fail=true;await ui.handleAction('manual-read');
    assert.equal(settings[manualKey(chapter.id)],undefined);assert.match(messages.at(-1),/Spazio esaurito/);
    fail=false;await ui.handleAction('manual-read');
    assert.match(html,/90%/);
    assert.match(html,/data-manual-param="hours"/);
    assert.ok(ui.handleInput({dataset:{manualParam:'hours'},value:'600'}));
    await ui.handleAction('manual-next');
    assert.equal(settings[manualKey(chapter.id)].sections['3'].simulations.efficiency.hours,600);
    await ui.handleAction('manual-back');
    ui=createManualStudy(dependencies);html=ui.renderLesson(chapter.id,'3');
    assert.match(html,/value="600"/);
    assert.match(html,/Variante didattica/);
    await ui.handleAction('manual-reset');assert.match(html,/value="300"/);
    await ui.handleAction('manual-next');
    await ui.handleAction('manual-practice-choose',{choice:'0'});
    assert.match(html,/Confrontiamo il passaggio/);
    for(const block of reader.sections.find(s=>s.id==='3').blocks)assert.ok(html.includes(JSON.stringify(block)));
    await ui.handleAction('manual-next');await ui.handleAction('manual-finish');
    assert.ok(settings[manualKey(chapter.id)].sections['3'].completedAt);
    assert.match(hash,/#\/manual\/cdg\/cdg-c01\//);
    assert.deepEqual(Object.keys(settings),[manualKey(chapter.id)]);
    html=ui.renderLesson(chapter.id,'3');assert.equal(ui.getStudyContext().kind,'review');
  }finally{globalThis.fetch=previousFetch;}
});
