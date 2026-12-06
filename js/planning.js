import {localDay,addCalendarDays} from './scheduler.js';
import {validAgendaDay} from './agenda.js';
import {learningProgress,learningUnits,unitWorkload} from './learning.js';
import {isChapterCompleted} from './completion.js';

export const PLAN_KEY='study-plan';
export const TIME_KEY='study-time';
export const READY_BY='2027-01-15';

export function planConfig(settings,catalog){
  const saved=settings[PLAN_KEY] || {};
  return {readyBy:READY_BY,weeklyMinutes:[120,120,120,120,120,120,120],extraMinutes:60,
    reviewPercent:25,bufferDays:3,minutesPerWorkUnit:8,useManualCompletion:true,
    ...structuredClone(saved),exams:Object.fromEntries(catalog.subjects.map(subject=>[subject.id,
      {date:'',difficulty:1,...saved.exams?.[subject.id]}]))};
}

export function validatePlan(config,catalog){
  if(!validAgendaDay(config.readyBy))throw new Error('Inserisci una data obiettivo valida');
  if(!Array.isArray(config.weeklyMinutes)||config.weeklyMinutes.length!==7||config.weeklyMinutes.some(value=>!Number.isInteger(value)||value<0||value>360))throw new Error('La disponibilità deve essere fra 0 e 360 minuti per ogni giorno');
  if(!Number.isInteger(config.extraMinutes)||config.extraMinutes<0||config.extraMinutes>120)throw new Error('Il tempo facoltativo deve essere fra 0 e 120 minuti');
  if(!Number.isInteger(config.reviewPercent)||config.reviewPercent<10||config.reviewPercent>60)throw new Error('Riserva ai ripassi dal 10% al 60% del tempo');
  if(!Number.isInteger(config.bufferDays)||config.bufferDays<0||config.bufferDays>14)throw new Error('Il margine finale deve essere fra 0 e 14 giorni');
  if(!Number.isFinite(config.minutesPerWorkUnit)||config.minutesPerWorkUnit<2||config.minutesPerWorkUnit>60)throw new Error('La stima iniziale deve essere fra 2 e 60 minuti per blocco');
  for(const subject of catalog.subjects){
    const exam=config.exams?.[subject.id];
    if(!exam || exam.date&&!validAgendaDay(exam.date))throw new Error('Controlla la data dell’appello di '+subject.name);
    if(![1,1.25,1.5].includes(exam.difficulty))throw new Error('Impegno della materia non valido');
  }
  return structuredClone(config);
}

export function materialIndex(catalog,readers){
  return catalog.chapters.flatMap(chapter=>learningUnits(chapter,readers[chapter.id]).map(unit=>({
    id:chapter.id+'|'+unit.unitId,unitId:unit.unitId,chapterId:chapter.id,subjectId:chapter.subjectId,
    title:unit.title,chapterTitle:chapter.title,weight:unitWorkload(unit),
    path:!chapter.local&&unit.unitId.startsWith('section:')?'#/manual/'+chapter.subjectId+'/'+chapter.id+'/'+encodeURIComponent(unit.id):'#/learn/'+chapter.subjectId+'/'+chapter.id+'/'+encodeURIComponent(unit.unitId)
  })));
}

export function completedLearning(settings,subjectId){
  return Object.entries(learningProgress(settings)).flatMap(([chapterId,state])=>
    state.subjectId===subjectId?Object.entries(state.units || {}).filter(([,unit])=>unit.completedAt).map(([id,unit])=>({id:chapterId+'|'+id,weight:unit.workUnits || 1})):[]);
}

export function studyPace(settings,subjectId,fallback){
  const logs=(settings[TIME_KEY]?.logs || []).filter(log=>log.kind==='learning'&&log.seconds>0);
  const summarize=entries=>{
    const seconds=entries.reduce((sum,entry)=>sum+entry.seconds,0);
    const weight=entries.reduce((sum,entry)=>sum+(entry.completedUnits || []).reduce((total,unit)=>total+unit.weight,0),0);
    return {sessions:entries.length,minutes:seconds/60,weight};
  };
  const own=summarize(logs.filter(log=>log.subjectId===subjectId));
  const general=summarize(logs);
  const usable=sample=>sample.sessions>=3&&sample.minutes>=15&&sample.weight>=3;
  const sample=usable(own)?own:usable(general)?general:null;
  return {minutesPerWeight:sample?Math.max(2,sample.minutes/sample.weight):fallback,
    source:usable(own)?'subject':sample?'general':'initial',...own};
}

export function makeStudyPlan(catalog,settings,index,{today=localDay(),includeExtra=false,missingReaders=[]}={}){
  const config=validatePlan(planConfig(settings,catalog),catalog);
  const progress=learningProgress(settings),chapters=new Map(catalog.chapters.map(chapter=>[chapter.id,chapter]));
  const subjects=catalog.subjects.map(subject=>{
    const exam=config.exams[subject.id],pace=studyPace(settings,subject.id,config.minutesPerWorkUnit);
    const deadline=exam.date&&exam.date<config.readyBy?exam.date:config.readyBy;
    const cutoff=addCalendarDays(deadline,-config.bufferDays);
    const all=index.filter(unit=>unit.subjectId===subject.id);
    const omitted=all.filter(unit=>config.useManualCompletion&&isChapterCompleted(settings,chapters.get(unit.chapterId)));
    const remaining=all.filter(unit=>!progress[unit.chapterId]?.units?.[unit.unitId]?.completedAt&&!omitted.includes(unit));
    const queue=remaining.map(unit=>({...unit,remaining:Math.ceil(unit.weight*pace.minutesPerWeight*exam.difficulty)}));
    return {...subject,deadline,cutoff,pace,total:all.length,completed:all.length-remaining.length-omitted.filter(unit=>!progress[unit.chapterId]?.units?.[unit.unitId]?.completedAt).length,
      declared:omitted.filter(unit=>!progress[unit.chapterId]?.units?.[unit.unitId]?.completedAt).length,remainingUnits:remaining.length,estimatedMinutes:queue.reduce((sum,unit)=>sum+unit.remaining,0),queue,credit:0};
  });
  const lastDay=subjects.reduce((last,subject)=>subject.deadline>last?subject.deadline:last,'');
  const days=[];
  for(let day=today,i=0;day<=lastDay&&i<180;i++,day=addCalendarDays(day,1)){
    const weekday=new Date(day+'T12:00:00').getDay();
    const base=config.weeklyMinutes[weekday];
    const budgetMinutes=base+(includeExtra&&base?config.extraMinutes:0);
    const time=settings[TIME_KEY] || {};
    const spentSeconds=[...(time.logs || []),...(time.active?[time.active]:[])].reduce((sum,entry)=>sum+(entry.days?.[day] || 0),0);
    const spentMinutes=Math.ceil(spentSeconds/60),minutes=Math.max(0,budgetMinutes-spentMinutes);
    days.push({day,minutes,budgetMinutes,spentMinutes,newCapacity:Math.floor(minutes*(1-config.reviewPercent/100)),blocks:[]});
  }
  for(let i=0;i<days.length;i++){
    const day=days[i],eligible=subjects.filter(subject=>subject.cutoff>=day.day&&subject.queue.length);
    const demand=eligible.map(subject=>{
      const capacity=days.slice(i).filter(entry=>entry.day<=subject.cutoff).reduce((sum,entry)=>sum+entry.newCapacity,0);
      return {subject,rate:capacity?subject.queue.reduce((sum,unit)=>sum+unit.remaining,0)/capacity:0};
    });
    const total=demand.reduce((sum,entry)=>sum+entry.rate,0);
    for(const entry of demand)entry.subject.credit+=total?day.newCapacity*entry.rate/total:0;
    let available=day.newCapacity;const usedSubjects=new Set();
    while(available>0){
      const candidates=eligible.filter(subject=>subject.queue.length&&(usedSubjects.has(subject.id)||usedSubjects.size<2)).sort((a,b)=>b.credit-a.credit||a.deadline.localeCompare(b.deadline));
      const subject=candidates[0];if(!subject)break;
      usedSubjects.add(subject.id);
      let budget=Math.min(45,available);
      while(budget>0&&subject.queue.length){
        const unit=subject.queue[0],minutes=Math.min(budget,unit.remaining);
        day.blocks.push({subjectId:subject.id,minutes,unitId:unit.unitId,chapterId:unit.chapterId,title:unit.title,path:unit.path});
        unit.remaining-=minutes;subject.credit-=minutes;available-=minutes;budget-=minutes;
        if(unit.remaining<=0)subject.queue.shift();
      }
    }
    day.newMinutes=day.newCapacity-available;
    day.reviewMinutes=day.minutes-day.newMinutes;
  }
  const result=subjects.map(({queue,credit,...subject})=>{
    const shortfallMinutes=queue.reduce((sum,unit)=>sum+unit.remaining,0);
    return {...subject,shortfallMinutes,scheduledMinutes:subject.estimatedMinutes-shortfallMinutes};
  });
  return {config,today,includeExtra,days,subjects:result,missingReaders,
    horizonLimited:lastDay>addCalendarDays(today,179),
    totalMinutes:days.reduce((sum,day)=>sum+day.minutes,0),
    estimatedMinutes:result.reduce((sum,subject)=>sum+subject.estimatedMinutes,0),
    shortfallMinutes:result.reduce((sum,subject)=>sum+subject.shortfallMinutes,0)};
}
