import {guidedData, answerChecklist} from './guided.js';
import {learningProgress} from './learning.js';
import {mixedCases} from './verification.js';
import {localDay, addCalendarDays} from './scheduler.js';
import {labErrors} from './lab-errors.js';

export const LAB_KEY='study-lab';
export const LAB_KINDS={method:'Scegli il metodo',error:'Trova e correggi l’errore',rebuild:'Ricostruisci la risposta',oral:'Simulazione orale'};
export const LAB_RUBRICS={
  method:['Ho scelto un procedimento coerente con i dati e l’obiettivo.','Ho motivato i passaggi.','Ho interpretato il risultato e i suoi limiti.'],
  error:['Ho individuato che cosa rende sbagliata l’affermazione.','Ho formulato una correzione coerente con il materiale.','Ho spiegato il motivo della correzione.'],
  rebuild:['Ho ricostruito i punti della risposta.','Ho spiegato i collegamenti fra i punti e motivato l’ordine scelto.'],
  oral:['Ho richiamato gli elementi essenziali e usato termini precisi.','Ho spiegato il significato e un collegamento pertinente.','Ho risposto anche alla richiesta di approfondimento.']
};

export function labData(settings) {
  const saved=settings[LAB_KEY];
  return {active:null,attempts:{},sessions:[],...(saved && typeof saved==='object'?structuredClone(saved):{})};
}

export function labActivity(settings) {
  const dates=new Map();
  for(const entry of Object.values(labData(settings).attempts)){
    if(typeof entry.at!=='string' || !Number.isFinite(Date.parse(entry.at)))continue;
    if(!dates.has(entry.subjectId) || dates.get(entry.subjectId)<entry.at)dates.set(entry.subjectId,entry.at);
  }
  return Object.fromEntries([...dates].map(([subjectId,lastStudiedAt])=>['lab:'+subjectId,{subjectId,lastStudiedAt}]));
}

export function labPool(catalog,settings,subjectId) {
  const guided=guidedData(settings);
  const studied=new Set(Object.values(learningProgress(settings)).flatMap(ch=>
    Object.values(ch.units || {}).flatMap(unit=>unit.seenCards || [])));
  const ready=card=>studied.has(card.id) || guided.cards[card.id]?.readAt || guided.cards[card.id]?.attempts;
  const cards=catalog.cards.filter(card=>card.subjectId===subjectId && ready(card));
  const known=new Map(cards.map(card=>[card.id,card]));
  const base=(card,kind)=>({id:kind+':'+card.id,kind,subjectId,chapterId:card.chapterId,cardId:card.id,
    prompt:card.question,answer:card.answer,reference:card.reference,example:card.example || '',connections:card.connections || []});
  const pool=cards.map(card=>base(card,'oral'));
  for(const card of cards){
    const parts=answerChecklist(card.answer);
    if(parts.length>=2 && parts.length<=6)pool.push({...base(card,'rebuild'),parts});
  }
  for(const error of labErrors){
    const card=known.get(error.cardId);
    if(card)pool.push({...base(card,'error'),statement:error.statement,explanation:error.explanation});
  }
  const chapters=catalog.chapters.filter(ch=>ch.subjectId===subjectId && ch.cards.length && ch.cards.every(ready));
  const cases=mixedCases(chapters);
  for(const item of cases){
    const alternatives=[...new Set(cases.filter(other=>other.id!==item.id).map(other=>other.method))]
      .filter(method=>method!==item.method).slice(0,3);
    pool.push({...item,id:'method:'+item.id,kind:'method',subjectId,
      methods:alternatives.length?[item.method,...alternatives].sort((a,b)=>a.localeCompare(b,'it')):[]});
  }
  return pool;
}

export function planLab(catalog,settings,subjectId,format='mixed',now=new Date()) {
  if(!catalog.subjects.some(subject=>subject.id===subjectId))throw new Error('Materia non disponibile');
  if(!['mixed','retry'].includes(format) && !Object.hasOwn(LAB_KINDS,format))throw new Error('Modalità non disponibile');
  const saved=labData(settings),today=localDay(now);
  const pool=labPool(catalog,settings,subjectId);
  const priority=item=>{
    const attempt=saved.attempts[item.id];
    return !attempt?1:attempt.result!=='ok' && attempt.dueOn<=today?0:attempt.dueOn<=today?2:3;
  };
  const rank=(a,b)=>priority(a)-priority(b)
    || (saved.attempts[a.id]?.at || '').localeCompare(saved.attempts[b.id]?.at || '') || a.id.localeCompare(b.id);
  const picked=[];
  if(format==='mixed'){
    const kinds=Object.keys(LAB_KINDS);
    const offset=saved.sessions.length%kinds.length;
    for(let i=0;i<kinds.length && picked.length<3;i++){
      const candidates=pool.filter(item=>item.kind===kinds[(i+offset)%kinds.length]).sort(rank);
      const unique=candidates.find(item=>!item.cardId || !picked.some(previous=>previous.cardId===item.cardId));
      if(unique)picked.push(unique);
    }
    const remaining=pool.filter(item=>!picked.some(previous=>previous.id===item.id)
      && (!item.cardId || !picked.some(previous=>previous.cardId===item.cardId))).sort(rank);
    picked.push(...remaining.slice(0,3-picked.length));
  }else picked.push(...pool.filter(item=>format==='retry'?saved.attempts[item.id] && saved.attempts[item.id].result!=='ok':item.kind===format).sort(rank).slice(0,3));
  return {subjectId,format,items:picked,available:pool.length,minutes:[picked.length*5,picked.length*7]};
}

function beginItem(active) {
  Object.assign(active,{phase:'challenge',answer:'',followup:'',method:'',checks:[],aided:false,order:[]});
  const item=active.items[active.index];
  if(item?.parts){
    active.order=item.parts.map((_,index)=>index);
    for(let i=active.order.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [active.order[i],active.order[j]]=[active.order[j],active.order[i]];
    }
    if(active.order.every((value,index)=>value===index))[active.order[0],active.order[1]]=[active.order[1],active.order[0]];
  }
}

export function startLab(plan,now=new Date()) {
  if(!plan.items.length)throw new Error('Studia prima i concetti in “Impara da zero” per preparare questa missione.');
  const active={subjectId:plan.subjectId,format:plan.format,items:structuredClone(plan.items),index:0,
    startedAt:now.toISOString(),results:[]};
  beginItem(active);
  return active;
}

export function revealLab(data) {
  const next=structuredClone(data),active=next.active;
  if(!active || !['challenge','followup'].includes(active.phase))throw new Error('Attività non disponibile');
  const item=active.items[active.index];
  active.phase=item.kind==='oral' && active.phase==='challenge'?'followup':'feedback';
  return next;
}

export function moveLabPart(data,index,direction) {
  const next=structuredClone(data),active=next.active;
  if(!active || active.phase!=='challenge' || active.items[active.index]?.kind!=='rebuild')throw new Error('Ricostruzione non disponibile');
  const target=index+direction;
  if(!Number.isInteger(index) || ![-1,1].includes(direction) || index<0 || index>=active.order.length || target<0 || target>=active.order.length)throw new Error('Spostamento non valido');
  [active.order[index],active.order[target]]=[active.order[target],active.order[index]];
  return next;
}

export function rateLab(data,result,now=new Date()) {
  const next=structuredClone(data),active=next.active;
  if(!active || active.phase!=='feedback' || !['again','partial','ok'].includes(result))throw new Error('Confronta prima la risposta');
  const item=active.items[active.index];
  if(result==='ok' && !LAB_RUBRICS[item.kind].every((_,index)=>active.checks.includes(index)))throw new Error('Confronta tutti i criteri prima di indicare una risposta completa');
  const attempt={subjectId:item.subjectId,chapterId:item.chapterId,kind:item.kind,result,at:now.toISOString(),
    dueOn:addCalendarDays(localDay(now),result==='ok'?3:1),aided:active.aided,
    answer:active.answer.slice(0,1000),followup:active.followup.slice(0,1000),method:active.method};
  next.attempts[item.id]=attempt;
  active.results.push({id:item.id,...attempt});
  active.index++;
  if(active.index<active.items.length)beginItem(active);
  else endLab(next,now);
  return next;
}

function endLab(data,now) {
  const active=data.active;
  active.phase='done';
  if(active.results.length)data.sessions=[...data.sessions,{subjectId:active.subjectId,finishedAt:now.toISOString(),
    attempted:active.results.length,complete:active.results.filter(result=>result.result==='ok').length,
    endedEarly:Boolean(active.endedEarly)}].slice(-30);
}

export function stopLab(data,now=new Date()) {
  const next=structuredClone(data);
  if(!next.active || next.active.phase==='done')throw new Error('Nessuna missione in corso');
  next.active.endedEarly=true;
  endLab(next,now);
  return next;
}
