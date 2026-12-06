import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {GUIDED_KEY, makeGuidedPlan, startGuidedSession, guidedData, markGuidedRead, revealGuidedAnswer} from '../js/guided.js';
import {learningKey,learningState,learningUnits,advanceLearning} from '../js/learning.js';
import {LAB_KEY,LAB_KINDS,labData,labPool,startLab,revealLab} from '../js/lab.js';

test('le pagine esistenti e il centro di controllo mostrano il catalogo reale',async()=>{
  let source=await readFile(new URL('../js/main.js',import.meta.url),'utf8');
  const bindings={};
  for(const match of source.matchAll(/^import \{([^}]+)\} from '([^']+)';$/gm)){
    const module=await import(new URL('../js/'+match[2],import.meta.url));
    for(const name of match[1].split(',').map(s=>s.trim()))bindings[name]=module[name];
  }
  source=source.replace(/^import .*;\r?\n/gm,'');
  source=source.replaceAll('import.meta.url',JSON.stringify(new URL('../js/main.js',import.meta.url).href));
  source=source.slice(0,source.lastIndexOf('(async()=>{'));
  const root={addEventListener(){},querySelector(){return null;},querySelectorAll(){return [];},innerHTML:''};
  const window={location:{hash:'#/control'},addEventListener(){}};
  const document={querySelector:s=>s==='#app'?root:null,documentElement:{dataset:{}},body:{classList:{toggle(){}}}};
  const context=vm.createContext({...bindings,window,document,console,setTimeout,clearTimeout,URLSearchParams,URL});
  vm.runInContext(source,context);
  const manifest=JSON.parse(await readFile(new URL('../content/manifest.json',import.meta.url),'utf8'));
  const chapters=[];
  for(const subject of manifest.subjects){
    for(const chapter of subject.chapters){
      const raw=JSON.parse(await readFile(new URL('../'+chapter.file,import.meta.url),'utf8'));
      chapters.push(bindings.validateChapter(raw,subject.id));
    }
  }
  context.testCatalog=bindings.combineCatalog({subjects:manifest.subjects,chapters,errors:[]},[]);
  vm.runInContext('catalog=testCatalog; render();',context);
  assert.equal((root.innerHTML.match(/data-completion-subject=/g)||[]).length,4);
  assert.equal((root.innerHTML.match(/data-completion-chapter=/g)||[]).length,54);
  vm.runInContext("settings['completion:si']={chapters:{'si-c01':true}}; render();",context);
  assert.match(root.innerHTML,/data-partial="true"/);
  assert.match(root.innerHTML,/data-completion-chapter="si-c01" checked/);
  for(const route of ['#/','#/reviews','#/reviews/flashcards','#/library','#/settings','#/subject/si','#/subject/si/chapter/si-c01','#/today','#/today/session','#/learn','#/lab','#/lab/si','#/lab/session']){
    window.location.hash=route;
    vm.runInContext('render()',context);
    assert.match(root.innerHTML,/<main/);
    assert.doesNotMatch(root.innerHTML,/Pagina non trovata/);
  }
  let saved=guidedData({});
  saved.active=startGuidedSession(makeGuidedPlan(context.testCatalog,saved,'cdg',120));
  window.location.hash='#/today/session';
  const renderSaved=()=>{
    context.testSaved=saved;
    vm.runInContext(`settings[${JSON.stringify(GUIDED_KEY)}]=testSaved; render();`,context);
  };
  renderSaved();
  assert.match(root.innerHTML,/Comprendi il concetto/);
  saved=markGuidedRead(saved);
  renderSaved();
  assert.match(root.innerHTML,/data-guided-answer/);
  assert.doesNotMatch(root.innerHTML,/Risposta di riferimento/);
  saved=revealGuidedAnswer(saved);
  renderSaved();
  assert.match(root.innerHTML,/Risposta di riferimento/);
  assert.match(root.innerHTML,/data-guided-check/);
  window.location.hash='#/today';
  vm.runInContext('render()',context);
  assert.equal((root.innerHTML.match(/class="panel guided-subject-balance"/g)||[]).length,4);
  for(const subject of context.testCatalog.subjects){
    const plan=makeGuidedPlan(context.testCatalog,guidedData({}),subject.id,120);
    assert.ok(plan.newCount>0,subject.name+' ha nuove attività');
    assert.ok(plan.items.every(item=>context.testCatalog.chapters.find(ch=>ch.id===item.chapterId)?.subjectId===subject.id));
  }
  const originalFetch=globalThis.fetch;
  try{
    globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))});
    await vm.runInContext('planning.prepare()',context);
    window.location.hash='#/plan';
    vm.runInContext('render()',context);
    assert.match(root.innerHTML,/planning-stats/);
    assert.equal((root.innerHTML.match(/data-plan-field="exams\.[^.]+\.date"/g)||[]).length,4);
    for(const route of ['#/manual/mca','#/manual/cyber','#/manual/si','#/manual/mca/mca-c01/l2-9','#/manual/cyber/cyber-c01/p-16','#/manual/si/si-c07/p-97','#/manual/cdg','#/manual/cdg/cdg-c01/3','#/manual/cdg/cdg-c02/2-7','#/manual/cdg/cdg-c16']){
      window.location.hash=route;vm.runInContext('render()',context);
      assert.match(root.innerHTML,/<main/);
      assert.doesNotMatch(root.innerHTML,/Pagina non trovata/);
      if(route.split('/').length>3)assert.match(root.innerHTML,/manual-source-body/);
    }
    for(const subject of context.testCatalog.subjects){
      const chapter=context.testCatalog.chapters.find(ch=>ch.subjectId===subject.id);
      await bindings.loadReader(chapter.id);
      const units=learningUnits(chapter,bindings.readerState(chapter.id).data);
      const unit=units.find(unit=>unit.cards.length);
      let state=learningState({},chapter);
      state.currentUnitId=unit.unitId;
      const renderState=()=>{
        context.lessonState=state;
        window.location.hash='#/learn/'+subject.id+'/'+chapter.id;
        vm.runInContext(`settings[${JSON.stringify(learningKey(chapter.id))}]=lessonState; render();`,context);
      };
      renderState();
      assert.match(root.innerHTML,/Orientati/);
      state=advanceLearning(state,unit,units);
      renderState();
      assert.match(root.innerHTML,/learning-material/);
      if(subject.id==='si')assert.match(root.innerHTML,/si-p\d+\.webp/);
      for(let i=0;i<500 && state.units[unit.unitId].phase!=='practice';i++)state=advanceLearning(state,unit,units);
      renderState();
      assert.match(root.innerHTML,/Il testo di aiuto/);
      state=advanceLearning(state,unit,units);
      renderState();
      assert.match(root.innerHTML,/Ricomponi il quadro/);
    }
  }finally{globalThis.fetch=originalFetch;}
  const studied=Object.fromEntries(context.testCatalog.chapters.map(ch=>['learning:'+ch.id,{subjectId:ch.subjectId,units:{all:{seenCards:ch.cards.map(card=>card.id)}}}]));
  for(const subject of context.testCatalog.subjects){
    const pool=labPool(context.testCatalog,studied,subject.id);
    for(const kind of Object.keys(LAB_KINDS)){
      const item=pool.find(item=>item.kind===kind);
      let state={...labData({}),active:startLab({subjectId:subject.id,format:kind,items:[item]})};
      const renderLab=()=>{
        context.labState=state;
        window.location.hash='#/lab/session';
        vm.runInContext(`settings[${JSON.stringify(LAB_KEY)}]=labState; render();`,context);
      };
      renderLab();
      assert.doesNotMatch(root.innerHTML,/id="lab-feedback"/);
      if(kind==='error')assert.match(root.innerHTML,/Affermazione volutamente errata/);
      if(kind==='rebuild')assert.match(root.innerHTML,/data-lab-part=/);
      state=revealLab(state);
      if(kind==='oral'){
        renderLab();
        assert.match(root.innerHTML,/Una domanda in più/);
        state=revealLab(state);
      }
      renderLab();
      assert.match(root.innerHTML,/id="lab-feedback"/);
      assert.match(root.innerHTML,/data-lab-check=/);
    }
  }
});
