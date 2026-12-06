import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {validateChapter} from '../js/catalog.js';
import {manualState,manualReadyCards,referenceSections,manualActivities,manualPractice,advanceManual,manualKey} from '../js/manual-study.js';
import {manualSimulations,simulationResult,simulationValues} from '../js/manual-activities.js';
import {learningProgress,learningUnits} from '../js/learning.js';
import {materialIndex,completedLearning} from '../js/planning.js';
import {createManualStudy} from '../js/manual-study-view.js';
const read=async path=>JSON.parse(await readFile(new URL('../'+path,import.meta.url),'utf8'));

test('tutte le materie: fonti complete, immagini presenti, lettura segmentata integra e piano collegato',async()=>{
  const manifest=await read('content/manifest.json'),totals={};
  for(const subject of manifest.subjects){
    let sections=0,cards=0;
    const pdfPages=new Set();
    for(const entry of subject.chapters){
      const chapter=validateChapter(await read(entry.file)),reader=await read('content/readers/'+chapter.id+'.json');
      const units=learningUnits(chapter,reader),state=manualState({},chapter.id);
      assert.equal(state.subjectId,subject.id);
      if(subject.id==='cyber')assert.ok(units.every(unit=>unit.unitId.startsWith('section:')),'Tutti gli argomenti Cyber hanno una pagina originale');
      for(const section of reader.sections){
        sections++;
        assert.ok(section.pages?.length);
        const activities=manualActivities(chapter,section);
        assert.ok(activities.length);
        for(const activity of activities){
          const task=manualPractice(activity);
          if(task)assert.ok(task.choices.some(choice=>choice.id===task.answer));
        }
        const image=section.blocks.find(block=>block.pageImage);
        if(image){
          await access(new URL('../content/readers/'+image.pageImage,import.meta.url));
          pdfPages.add(section.pages[0]);
          assert.equal(section.readingSlices[0].top,0);
          assert.equal(section.readingSlices.at(-1).bottom,1);
          for(let i=0;i<section.readingSlices.length;i++){
            const slice=section.readingSlices[i];assert.ok(slice.bottom>slice.top);
            if(i)assert.equal(slice.top,section.readingSlices[i-1].bottom);
          }
        }
        state.sections[section.id]={completedAt:'2026-12-06',workUnits:1};
      }
      assert.deepEqual(manualReadyCards(chapter,reader.sections,state),chapter.cards.map(card=>card.id));
      state.readyCards=chapter.cards.map(card=>card.id);state.sectionIds=reader.sections.map(s=>s.id);
      const settings={[manualKey(chapter.id)]:state};
      assert.equal(learningProgress(settings)[chapter.id].subjectId,subject.id);
      assert.equal(completedLearning(settings,subject.id).length,reader.sections.length);
      const paths=materialIndex({chapters:[chapter]},{[chapter.id]:reader});
      for(const path of paths.filter(path=>path.unitId.startsWith('section:')))assert.ok(path.path.startsWith('#/manual/'+subject.id+'/'));
      cards+=chapter.cards.length;
    }
    totals[subject.id]={sections,cards};
    if(subject.id==='cyber')assert.equal(pdfPages.size,253);
    if(subject.id==='si')assert.equal(pdfPages.size,258);
  }
  assert.deepEqual(totals,{cdg:{sections:530,cards:2842},mca:{sections:456,cards:1395},cyber:{sections:314,cards:2422},si:{sections:258,cards:3363}});
});

test('Cyber: i riepiloghi precedenti non sbloccano capitoli mai letti; le pagine sbloccano solo i riferimenti coperti',async()=>{
  const chapter=validateChapter(await read('content/subjects/cyber/01-capitolo.json'));
  const {sections}=await read('content/readers/cyber-c01.json'),state=manualState({},chapter.id);
  for(const section of sections.filter(section=>section.sourceRole==='summary'))state.sections[section.id]={completedAt:'2026-12-06'};
  assert.deepEqual(manualReadyCards(chapter,sections,state),[]);
  state.sections['p-15']={completedAt:'2026-12-06'};
  const ready=manualReadyCards(chapter,sections,state);
  assert.ok(ready.length>0&&ready.length<chapter.cards.length);
  assert.ok(chapter.cards.filter(card=>ready.includes(card.id)).every(card=>/pagina PDF 15$/.test(card.reference)));
  const range={reference:'pagine PDF 15–16'};
  assert.deepEqual(referenceSections(range,sections),['p-15','p-16']);
  assert.deepEqual(referenceSections({reference:'pagina PDF 999'},sections),[]);
});

test('Marketing: i numeri di sezione si risolvono dentro la lezione corretta',async()=>{
  const {sections}=await read('content/readers/mca-c01.json');
  assert.deepEqual(sections.find(section=>section.id==='l2-9').pages,[13,14]);
  assert.deepEqual(referenceSections({reference:'Lezione 2, §1, pagina PDF 10'},sections),['l2-1']);
  assert.deepEqual(referenceSections({reference:'Lezione 3, §1, pagina PDF 16'},sections),['l3-1']);
  assert.deepEqual(referenceSections({reference:'Lezione 99, §1'},sections),[]);
  const chapter=validateChapter(await read('content/subjects/mca/01-capitolo.json'));
  const activity=manualActivities(chapter,sections.find(s=>s.id==='l2-9'))[0];
  assert.equal(activity.id,'market-share');
  const simulation=manualSimulations['mca-c01/l2-9'];
  assert.deepEqual(simulationValues(simulation,{brand:0,buyers:20}),{brand:10,buyers:19});
  for(const values of [{},{brand:0},{brand:360,buyers:1},{brand:100,buyers:20}]){
    const result=simulationResult(simulation,values);
    assert.ok(Math.abs(result.marketShare-result.ps*result.sow*result.hui*100)<1e-10);
  }
  assert.ok(Math.abs(simulationResult(simulation,{}).marketShare-22.222222)<.00001);
});

test('altre materie: navigazione, fonte sempre visibile, scelta aiutata e progressi isolati per materia',async()=>{
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))});
  try{
    const manifest=await read('content/manifest.json'),settings={};
    for(const [subjectId,chapterId,sectionId] of [['mca','mca-c01','l2-9'],['cyber','cyber-c01','p-16'],['si','si-c07','p-97']]){
      const entry=manifest.subjects.find(s=>s.id===subjectId).chapters.find(c=>c.id===chapterId),chapter=validateChapter(await read(entry.file));
      const {loadReader}=await import('../js/reader.js');await loadReader(chapterId);
      const reader=await read('content/readers/'+chapterId+'.json'),section=reader.sections.find(s=>s.id===sectionId);
      let html,hash='#/manual/'+subjectId+'/'+chapterId+'/'+sectionId,ui;
      const dependencies={getCatalog:()=>({subjects:manifest.subjects,chapters:[chapter]}),getSettings:()=>settings,getLocation:()=>hash,setLocation:value=>{hash=value;},
        put:async()=>{},layout:String,esc:String,rich:String,btn:(label,action)=>`<button data-action="${action}">${label}</button>`,link:(to,label)=>`<a href="${to}">${label}</a>`,readerBlock:JSON.stringify,toast:assert.fail,
        render:()=>{html=ui.renderLesson(chapterId,sectionId);}};
      ui=createManualStudy(dependencies);
      const overview=ui.renderOverview(subjectId);assert.match(overview,new RegExp('#/manual/'+subjectId+'/'+chapterId));
      html=ui.renderLesson(chapterId,sectionId);
      assert.equal(ui.getStudyContext().subjectId,subjectId);
      await ui.handleAction('manual-read');
      if(subjectId==='mca')assert.match(html,/PS × SOW × HUI/);
      if(subjectId!=='mca'){
        assert.match(html,/manual-page-crop/);
        const activities=manualActivities(chapter,section),index=activities.findIndex(activity=>activity.kind==='table');
        assert.ok(index>=0);await ui.handleAction('manual-activity',{index});
        await ui.handleAction('manual-choose',{choice:activities[index].answer});
        assert.match(html,/corrisponde al manuale/);
      }
      await ui.handleAction('manual-next');await ui.handleAction('manual-next');await ui.handleAction('manual-finish');
      assert.ok(settings[manualKey(chapterId)].sections[sectionId].completedAt);
      ui=createManualStudy(dependencies);html=ui.renderLesson(chapterId,sectionId);
      for(const block of section.blocks)assert.ok(html.includes(JSON.stringify(block)));
      assert.equal(ui.getStudyContext().kind,'review');
      assert.ok(!settings[manualKey(chapterId)].sections[sectionId].grade);
    }
    assert.equal(Object.keys(settings).length,3);
  }finally{globalThis.fetch=originalFetch;}
});
