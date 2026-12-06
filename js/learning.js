export const learningKey = chapterId => 'learning:' + chapterId;
export const LEARNING_PHASES = ['orient', 'read', 'concept', 'example', 'practice', 'recap'];
export const CONCEPT_BATCH_SIZE=6;

export function distinctExample(card){
  const normalize=text=>(text || '').replace(/\s+/g,' ').trim().toLocaleLowerCase('it-IT');
  const example=normalize(card.example);
  return Boolean(example&&example!==normalize(card.answer)&&example!==normalize(card.detail));
}

export function unitWorkload(unit){
  const textOf=block=>[block.text,block.heading,block.formula,...(block.bullets || []),...(block.list || []),
    ...(block.table || []).flat(),...(block.worked || []).map(textOf)].filter(Boolean).join(' ');
  const text=[...(unit.blocks || []).map(textOf),...(unit.cards || []).map(card=>[card.answer,card.detail,card.example].filter(Boolean).join(' '))].join(' ');
  const words=text.match(/\S+/g)?.length || 0;
  const worked=(unit.blocks || []).reduce((sum,block)=>sum+(block.worked?.length || 0),0);
  return Math.max(1,Math.ceil(words/500),Math.ceil((unit.cards?.length || 0)/6),Math.ceil(worked/4));
}

export function learningProgress(settings) {
  const progress=Object.fromEntries(Object.entries(settings).filter(([key,value])=>
    key.startsWith('learning:') && value && typeof value==='object').map(([key,value])=>[key.slice(9),value]));
  for(const [key,manual] of Object.entries(settings)){
    if(!key.startsWith('manual-study:')||!manual?.sections)continue;
    const id=key.slice('manual-study:'.length),previous=progress[id] || {subjectId:id.split('-c')[0],units:{}};
    const units={...previous.units};
    for(const [sectionId,step] of Object.entries(manual.sections))if(step.completedAt){
      const unitId='section:'+sectionId,old=units[unitId] || {};
      units[unitId]={phase:'recap',...old,completedAt:old.completedAt || step.completedAt,workUnits:old.workUnits || step.workUnits || 1};
    }
    units['manual:seen']={seenCards:[...new Set([...(previous.units?.['manual:seen']?.seenCards || []),...(manual.readyCards || [])])]};
    progress[id]={...previous,units,unitIds:[...new Set([...(manual.sectionIds || []).map(section=>'section:'+section),...(previous.unitIds || [])])],
      lastStudiedAt:[previous.lastStudiedAt,manual.lastStudiedAt].filter(Boolean).sort().at(-1)};
  }
  return progress;
}

export function learningUnits(chapter, reader) {
  const assigned=new Set();
  const sections=(reader?.sections || []).map(section=>{
    const topics=new Set(section.topics || []);
    const cards=chapter.cards.filter(card=>topics.has(card.topicId) && !assigned.has(card.id));
    cards.forEach(card=>assigned.add(card.id));
    return {...section,unitId:'section:'+section.id,cards,blocks:section.blocks || []};
  });
  // Keep every reader section, including introductions and image-only pages.
  // Topics not mapped by the reader are still taught using all their cards.
  for(const topic of chapter.topics){
    const cards=chapter.cards.filter(card=>card.topicId===topic.id && !assigned.has(card.id));
    if(!cards.length)continue;
    cards.forEach(card=>assigned.add(card.id));
    sections.push({id:topic.id,unitId:'topic:'+topic.id,title:topic.title,topics:[topic.id],cards,
      blocks:cards.map(card=>({text:card.answer}))});
  }
  return sections;
}

export function learningExamples(unit,inline=false) {
  const steps=[];
  for(const block of unit.blocks){
    if(block.worked)for(const step of block.worked)steps.push({label:block.label || 'Esempio svolto',block:step});
  }
  if(steps.length)return steps;
  if(inline)return [];
  const seen=new Set();
  for(const card of unit.cards){
    if(card.example && !seen.has(card.example)){
      seen.add(card.example);
      steps.push({label:card.topicTitle || 'Esempio dal materiale',block:{text:card.example}});
    }
  }
  return steps;
}

export function learningActivity(unit) {
  const text=unit.cards[0]?.answer || unit.blocks.find(block=>block.text)?.text || '';
  const words=text.match(/[\p{L}]{5,}/gu) || [];
  const excluded=new Set(['della','delle','dello','degli','dalla','dalle','dallo','nella','nelle','nello','negli','quindi','questo','questa','questi','queste','essere','anche','attraverso']);
  const candidates=[...new Set(words.filter(word=>!excluded.has(word.toLowerCase())))];
  if(!candidates.length)return null;
  const titleWords=(unit.title+' '+(unit.cards[0]?.topicTitle || '')).toLowerCase().match(/[\p{L}]{5,}/gu) || [];
  const answer=candidates.find(word=>titleWords.includes(word.toLowerCase())) || candidates[0];
  const start=text.indexOf(answer);
  return {text,answer,before:text.slice(0,start),after:text.slice(start+answer.length),
    choices:[answer,...candidates.filter(word=>word.toLowerCase()!==answer.toLowerCase()).slice(0,2)].sort((a,b)=>a.localeCompare(b,'it'))};
}

export function learningState(settings, chapter) {
  const saved=learningProgress(settings)[chapter.id];
  return {subjectId:chapter.subjectId,units:{},currentUnitId:null,
    ...(saved && typeof saved==='object'?structuredClone(saved):{})};
}

export function learningStep(state, unit) {
  return {phase:'orient',conceptIndex:0,exampleIndex:0,showAid:true,examplesInline:!state.units[unit.unitId],
    ...(state.units[unit.unitId] || {})};
}

export function advanceLearning(state, unit, units, action='next', choice, now=new Date()) {
  const next=structuredClone(state);
  const step=learningStep(next,unit);
  next.currentUnitId=unit.unitId;
  next.subjectId=state.subjectId;
  next.lastStudiedAt=now.toISOString();
  next.unitIds=units.map(entry=>entry.unitId);
  if(action==='choose'){
    if(step.phase!=='practice')throw new Error('Attività non disponibile');
    const activity=learningActivity(unit);
    if(!activity || !activity.choices.includes(choice))throw new Error('Scelta non valida');
    step.choice=choice;
    step.correct=choice===activity.answer;
  }else if(action==='aid'){
    if(step.phase!=='practice')throw new Error('Aiuto non disponibile');
    step.showAid=!step.showAid;
  }else if(action==='back'){
    const index=LEARNING_PHASES.indexOf(step.phase);
    if(index<=0)throw new Error('Sei già all’inizio della sezione');
    if(step.phase==='concept' && step.checkpoint)step.checkpoint=false;
    else if(step.phase==='concept' && step.conceptIndex>0)step.conceptIndex--;
    else if(step.phase==='example' && step.exampleIndex>0)step.exampleIndex--;
    else{
      step.phase=LEARNING_PHASES[index-1];
      if(step.phase==='example' && !learningExamples(unit,step.examplesInline).length)step.phase=unit.cards.length?'concept':'read';
      if(step.phase==='concept' && !unit.cards.length)step.phase='read';
    }
  }else if(action==='finish'){
    if(step.phase!=='recap')throw new Error('Completa prima la lettura guidata');
    step.completedAt=now.toISOString();
    step.workUnits=unitWorkload(unit);
    const remaining=units.find(entry=>entry.unitId!==unit.unitId && !next.units[entry.unitId]?.completedAt);
    next.currentUnitId=remaining?.unitId || unit.unitId;
  }else if(action==='next'){
    const examples=learningExamples(unit,step.examplesInline);
    if(step.phase==='orient')step.phase='read';
    else if(step.phase==='read'){
      step.readAt=now.toISOString();
      step.examplesInline=true;
      step.phase=unit.cards.length?'concept':examples.length?'example':'practice';
    }else if(step.phase==='concept'){
      if(step.checkpoint){step.checkpoint=false;step.conceptIndex++;}
      else{
        step.seenCards=[...new Set([...(step.seenCards || []),unit.cards[step.conceptIndex].id])];
        if(step.conceptIndex+1<unit.cards.length){
          if((step.conceptIndex+1)%CONCEPT_BATCH_SIZE===0)step.checkpoint=true;
          else step.conceptIndex++;
        }else step.phase=examples.length?'example':'practice';
      }
    }else if(step.phase==='example'){
      if(step.exampleIndex+1<examples.length)step.exampleIndex++;
      else step.phase='practice';
    }else if(step.phase==='practice')step.phase='recap';
    else throw new Error('Passaggio non disponibile');
  }else throw new Error('Azione non valida');
  next.units[unit.unitId]=step;
  return next;
}

export function learningSummary(state, units) {
  return {total:units.length,completed:units.filter(unit=>state.units[unit.unitId]?.completedAt).length};
}
