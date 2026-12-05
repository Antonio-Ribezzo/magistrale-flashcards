import {localDay,addCalendarDays} from './scheduler.js';
import {guidedData} from './guided.js';
import {labData,labPool,LAB_KINDS} from './lab.js';
import {mixedCases} from './verification.js';

export const AGENDA_SOURCES={flashcards:'Flashcard libere',guided:'Studio guidato',lab:'Laboratorio'};
export const AGENDA_LIMITS={flashcards:10,guided:5,lab:3};
export function validAgendaDay(day){
  return typeof day==='string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && addCalendarDays(day,0)===day;
}

export function reviewAgenda(catalog,reviews,settings,today=localDay()){
  if(!validAgendaDay(today))throw new Error('Data dell’agenda non valida');
  const cards=new Map(catalog.cards.map(card=>[card.id,card]));
  const chapters=new Map(catalog.chapters.map(chapter=>[chapter.id,chapter]));
  const cases=new Map(mixedCases(catalog.chapters).map(item=>[item.id,item]));
  const guided=guidedData(settings),lab=labData(settings),items=[],unavailable=[];
  const add=(source,id,record,content,kind)=>{
    const chapter=chapters.get(content?.chapterId);
    if(!content || !chapter || !validAgendaDay(record.dueOn)){
      unavailable.push({key:source+':'+id,source,id,dueOn:record.dueOn || null,
        overdue:validAgendaDay(record.dueOn) && record.dueOn<=today});
      return;
    }
    items.push({key:source+':'+id,source,id,kind,subjectId:chapter.subjectId,chapterId:chapter.id,
      chapterTitle:chapter.title,title:content.question || content.prompt,
      label:source==='lab'?LAB_KINDS[content.kind]:kind==='case'?'Caso applicativo':AGENDA_SOURCES[source],
      dueOn:record.dueOn,status:record.dueOn<today?'overdue':record.dueOn===today?'today':'upcoming',
      difficult:source==='lab'?record.result!=='ok':record.lastRating<=1});
  };
  for(const [id,record] of Object.entries(reviews))if(record?.attempts>0)add('flashcards',id,record,cards.get(id),'card');
  for(const [id,record] of Object.entries(guided.cards))if(record?.attempts>0)add('guided',id,record,cards.get(id),'card');
  for(const [id,record] of Object.entries(guided.exercises))if(record?.attempts>0)add('guided',id,record,cases.get(id),'case');
  const pools=new Map();
  for(const [id,record] of Object.entries(lab.attempts)){
    if(!record || !['again','partial','ok'].includes(record.result))continue;
    if(!pools.has(record.subjectId))pools.set(record.subjectId,new Map(labPool(catalog,settings,record.subjectId).map(item=>[item.id,item])));
    add('lab',id,record,pools.get(record.subjectId).get(id),record.kind);
  }
  const subjectOrder=new Map(catalog.subjects.map((subject,index)=>[subject.id,index]));
  items.sort((a,b)=>a.dueOn.localeCompare(b.dueOn) || Number(b.difficult)-Number(a.difficult)
    || subjectOrder.get(a.subjectId)-subjectOrder.get(b.subjectId) || a.key.localeCompare(b.key));
  const due=items.filter(item=>item.status!=='upcoming');
  return {today,items,unavailable,due:due.length,overdue:due.filter(item=>item.status==='overdue').length,
    todayCount:due.filter(item=>item.status==='today').length,
    bySource:Object.fromEntries(Object.keys(AGENDA_SOURCES).map(source=>[source,due.filter(item=>item.source===source).length])),
    bySubject:Object.fromEntries(catalog.subjects.map(subject=>[subject.id,due.filter(item=>item.subjectId===subject.id).length])),
    days:Array.from({length:8},(_,index)=>{
      const day=addCalendarDays(today,index);
      return {day,count:items.filter(item=>item.dueOn===day).length};
    })};
}

export function selectAgendaItems(agenda,{subject='',source='',day='due'}={}){
  return agenda.items.filter(item=>(!subject || item.subjectId===subject) && (!source || item.source===source)
    && (day==='due'?item.status!=='upcoming':item.dueOn===day));
}

export function agendaBatch(agenda,source,{subject='',key,day='due'}={}){
  if(!Object.hasOwn(AGENDA_LIMITS,source))throw new Error('Tipo di ripasso non valido');
  const due=selectAgendaItems(agenda,{source,subject,day}).filter(item=>item.status!=='upcoming');
  if(key){
    const item=due.find(item=>item.key===key);
    return item?[item]:[];
  }
  const subjectId=subject || due[0]?.subjectId;
  // A batch stays within one exam, so each scheduler keeps its own context.
  return due.filter(item=>item.subjectId===subjectId).slice(0,AGENDA_LIMITS[source]);
}
