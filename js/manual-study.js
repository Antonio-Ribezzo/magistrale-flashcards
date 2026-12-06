import {manualSimulations,manualPageTables,simulationValues} from './manual-activities.js';

export const manualKey=chapterId=>'manual-study:'+chapterId;
export const MANUAL_PHASES=['read','explore','practice','recap'];
export function manualState(settings,chapterId){
  return {subjectId:chapterId.split('-c')[0],currentSectionId:null,sections:{},...structuredClone(settings[manualKey(chapterId)] || {})};
}
export function manualStep(state,section){
  return {phase:'read',activityIndex:0,choices:{},practiceChoices:{},revealed:{},...structuredClone(state.sections[section.id] || {})};
}
export function sourceText(block){
  return [block.text,block.heading,block.formula,...(block.bullets || []),...(block.list || []),...(block.solutions || []),
    ...(block.table || []).flat(),...(block.diagram || []).flat(),...(block.worked || []).map(sourceText)].filter(Boolean).join(' ');
}

// Activities keep the original words and values. They support reading, not grading.
export function manualActivities(chapter,section){
  const activities=[],sim=manualSimulations[chapter.id+'/'+section.id];
  if(sim&&section.blocks.some(block=>sourceText(block).includes(sim.anchor)))activities.push({id:sim.id,kind:'simulation',simulation:sim,blockIndex:section.blocks.findIndex(block=>sourceText(block).includes(sim.anchor))});
  section.blocks.forEach((block,blockIndex)=>{
    if(block.pageImage)for(const [index,crop] of (section.readingSlices || [{top:0,bottom:1}]).entries()){
      activities.push({id:'page-'+index,kind:'page',blockIndex,image:block.pageImage,alt:block.alt,crop,ratio:section.pageRatio || 0.7071,label:'Passaggio '+(index+1)});
    }
    if(block.worked?.length)activities.push({id:'worked-'+blockIndex,kind:'worked',blockIndex,steps:block.worked,label:block.label || 'Svolgimento del manuale'});
    const table=block.table || manualPageTables[block.pageImage];
    if(table?.length>=3){
      const rows=table.slice(1).filter(row=>row[0]&&row[1]);
      const unique=rows.filter((row,i)=>rows.findIndex(other=>other[0]===row[0])===i);
      if(unique.length>=2){
        for(const target of block.pageImage?unique.map((_,index)=>index):[Math.floor(unique.length/2)]){
          const selected=unique[target];
          const options=unique.filter((_,i)=>Math.abs(i-target)<=1).map(row=>({id:String(rows.indexOf(row)),label:row[0]}));
          if(options.length>=2)activities.push({id:'table-'+blockIndex+(block.pageImage?'-'+target:''),kind:'table',transcription:Boolean(block.pageImage),blockIndex,prompt:selected.slice(1).join(' · '),columns:table[0],choices:options,answer:String(rows.indexOf(selected)),row:selected,rows:unique});
        }
      }
    }
    if(block.diagram?.length>=2){
      const rows=block.diagram.filter(row=>row.length>1&&row[0]&&row[1]);
      if(rows.length>=2)activities.push({id:'diagram-'+blockIndex,kind:'diagram',blockIndex,prompt:rows[0].slice(1).join(' · '),choices:rows.slice(0,3).map((row,i)=>({id:String(i),label:row[0]})),answer:'0',row:rows[0],rows});
    }
  });
  if(!activities.length){
    const index=section.blocks.findIndex(block=>block.text);
    activities.push({id:'reflect',kind:'reflect',blockIndex:Math.max(0,index),text:index>=0?section.blocks[index].text:''});
  }
  return activities;
}

export function manualPractice(activity){
  const choices=labels=>{
    const items=labels.map((label,i)=>({id:String(i),label}));
    const offset=[...activity.id].reduce((sum,char)=>sum+char.charCodeAt(0),0)%items.length;
    return [...items.slice(offset),...items.slice(0,offset)];
  };
  if(activity.kind==='simulation'){
    const tasks={
      efficiency:{prompt:'Nel caso originale, 18 funzionalità completate su 20 previste: qual è il grado di raggiungimento dell’obiettivo?',labels:['0,06 funzionalità/ora','90%','400 ore'],reference:'18 / 20 × 100 = 90%. La produttività è invece 18 / 300 = 0,06 funzionalità/ora.'},
      depreciation:{prompt:'Nel caso originale, costo 100.000 €, residuo 20.000 €, vita utile 4 anni: qual è la quota annua?',labels:['80.000 €','20.000 €','100.000 €'],reference:'(100.000 − 20.000) / 4 = 20.000 € per anno. 80.000 € è il costo ammortizzabile.'},
      'job-margin':{prompt:'Nel caso originale, ricavo 120.000 € e costi attribuiti 88.000 €: quale margine ottieni?',labels:['88.000 €','32.000 €','120.000 €'],reference:'120.000 − (45.000 + 25.000 + 18.000) = 32.000 €. È il margine nel perimetro considerato, non l’utile netto.'}
    };
    const task=activity.simulation.practice || tasks[activity.id];
    if(!task)return null;
    return {...task,choices:choices(task.labels),answer:'1'};
  }
  if(activity.kind==='worked'&&activity.steps.length>=2){
    const final=activity.steps.at(-1),answer=sourceText(final),others=activity.steps.slice(0,-1).map(sourceText).filter(text=>text&&text!==answer);
    if(!answer||!others.length)return null;
    const labels=[others[0],answer,...others.filter(text=>text!==others[0]).slice(0,1)];
    return {prompt:'Completa l’ultimo passaggio dello svolgimento originale. Puoi consultare il manuale.',preceding:activity.steps.slice(0,-1),
      choices:choices(labels),answer:'1',reference:answer,sourceBlock:final};
  }
  if(activity.row&&activity.rows){
    const answer=activity.row.slice(1).join(' · '),other=[...new Set(activity.rows.map(row=>row.slice(1).join(' · ')))].filter(text=>text&&text!==answer);
    if(!other.length)return null;
    const labels=[other[0],answer,...other.slice(1,2)];
    return {prompt:'Quale contenuto riporta il manuale accanto a «'+activity.row[0]+'»?',choices:choices(labels),answer:'1',reference:activity.row.join(' — ')};
  }
  return null;
}

// Resolve current section numbers from titles, since stable IDs can predate reordering.
export function referenceSections(card,sections){
  const pageReference=card.reference?.match(/pagin[ae] PDF\s+(\d+)(?:\s*[\u2013\u2014-]\s*(\d+))?/i);
  const originalPages=sections.filter(section=>section.blocks.some(block=>block.pageImage));
  if(originalPages.length){
    if(!pageReference)return [];
    const first=Number(pageReference[1]),last=Number(pageReference[2] || first);
    if(last<first||last-first>300)return [];
    const required=Array.from({length:last-first+1},(_,i)=>originalPages.find(section=>section.pages?.includes(first+i))?.id);
    return required.every(Boolean)?[...new Set(required)]:[];
  }
  const lesson=card.reference?.match(/Lezione\s+(\d+)/i)?.[1];
  if(lesson)sections=sections.filter(section=>section.id.startsWith('l'+lesson+'-'));

  const codes=sections.flatMap((section,index)=>{
    const code=section.title.match(/^(\d+(?:\.[\dA-Z]+)*)(?=[\s.—–])/i)?.[1];
    return code?[{code,index,id:section.id}]:[];
  });
  const reference=card.reference?.match(/§([^,;]+)/)?.[1]?.trim();
  if(!reference)return [];
  if(/^Introduzione/i.test(reference))return sections.filter(s=>s.id==='introduzione'||s.id.endsWith('-intro')).map(s=>s.id);
  if(/Approfondimento sul bilancio/i.test(reference))return sections.some(s=>s.id==='bilancio')?['bilancio']:[];
  const parts=reference.match(/\d+(?:\.[\dA-Z]+)*/gi) || [];
  if(!parts.length)return [];
  const matched=parts.map(part=>codes.filter(({code})=>part===code||part.startsWith(code+'.')).sort((a,b)=>b.code.length-a.code.length)[0]);
  if(matched.some(part=>!part))return [];
  const indices=matched.map(part=>part.index);
  // A range can span multiple adjacent source sections; all are required.
  if(/[–—-]/.test(reference)&&indices.length>1)return sections.slice(Math.min(...indices),Math.max(...indices)+1).map(s=>s.id);
  return [...new Set(matched.map(part=>part.id))];
}

export function manualReadyCards(chapter,sections,state){
  const completed=new Set(Object.entries(state.sections).filter(([,step])=>step.completedAt).map(([id])=>id));
  if(!completed.size)return [];
  const complete=id=>completed.has(id);
  const all=sections.length>0&&sections.every(section=>complete(section.id));
  return chapter.cards.filter(card=>{
    if(all)return true;
    const required=referenceSections(card,sections);
    return required.length>0&&required.every(complete);
  }).map(card=>card.id);
}

export function advanceManual(state,chapter,sections,section,action,attributes={},now=new Date()){
  const next=structuredClone(state),step=manualStep(next,section),activities=manualActivities(chapter,section);
  const activity=activities[step.activityIndex];
  next.currentSectionId=section.id;next.sectionIds=sections.map(s=>s.id);next.lastStudiedAt=now.toISOString();
  if(action==='read'){
    if(step.phase!=='read')throw new Error('La lettura è già stata confermata');
    step.readAt=now.toISOString();step.phase='explore';
  }else if(action==='next'){
    const index=MANUAL_PHASES.indexOf(step.phase);
    if(index<1||index>=MANUAL_PHASES.length-1)throw new Error('Passaggio non disponibile');
    step.phase=MANUAL_PHASES[index+1];
  }else if(action==='back'){
    const index=MANUAL_PHASES.indexOf(step.phase);if(index<=0)throw new Error('Sei già alla lettura');
    step.phase=MANUAL_PHASES[index-1];
  }else if(action==='activity'){
    const index=Number(attributes.index);
    if(step.phase!=='explore'||!Number.isInteger(index)||!activities[index])throw new Error('Attività non disponibile');
    step.activityIndex=index;
  }else if(action==='choose'){
    if(step.phase!=='explore'||!activity?.choices?.some(choice=>choice.id===attributes.choice))throw new Error('Scelta non disponibile');
    step.choices[activity.id]=attributes.choice;
  }else if(action==='practice-choose'){
    const task=manualPractice(activity);
    if(step.phase!=='practice'||!task?.choices.some(choice=>choice.id===attributes.choice))throw new Error('Scelta non disponibile');
    step.practiceChoices[activity.id]=attributes.choice;
  }else if(action==='reveal'){
    if(step.phase!=='explore'||activity?.kind!=='worked')throw new Error('Svolgimento non disponibile');
    step.revealed[activity.id]=Math.min(activity.steps.length,(step.revealed[activity.id] || 1)+1);
  }else if(action==='worked-start'){
    if(step.phase!=='explore'||activity?.kind!=='worked')throw new Error('Svolgimento non disponibile');
    step.revealed[activity.id]=1;
  }else if(action==='simulate'){
    if(step.phase!=='explore'||activity?.kind!=='simulation')throw new Error('Esempio non disponibile');
    step.simulations={...step.simulations,[activity.id]:simulationValues(activity.simulation,attributes.values)};
  }else if(action==='finish'){
    if(step.phase!=='recap'||!step.readAt)throw new Error('Completa prima la lettura accompagnata');
    step.completedAt ||= now.toISOString();step.workUnits=attributes.workUnits || 1;
    next.currentSectionId=sections.find(s=>s.id!==section.id&&!next.sections[s.id]?.completedAt)?.id || section.id;
  }else throw new Error('Azione non disponibile');
  next.sections[section.id]=step;
  next.readyCards=manualReadyCards(chapter,sections,next);
  return next;
}
