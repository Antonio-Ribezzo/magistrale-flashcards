import {TIME_KEY,completedLearning} from './planning.js';
import {localDay} from './scheduler.js';

export function timeData(settings){
  return {active:null,logs:[],...structuredClone(settings[TIME_KEY] || {})};
}

export function startStudyTime(data,context,settings,now=new Date()){
  if(data.active)throw new Error('Termina prima la sessione cronometrata in corso');
  if(!context?.subjectId||!['learning','review','lab','flashcards'].includes(context.kind))throw new Error('Apri una lezione o un ripasso per misurare il tempo');
  const next=structuredClone(data);
  next.active={id:globalThis.crypto?.randomUUID?.() || now.toISOString(),...context,seconds:0,running:true,
    days:{},
    startedAt:now.toISOString(),checkpointAt:now.toISOString(),baseline:completedLearning(settings,context.subjectId).map(unit=>unit.id)};
  return next;
}

export function checkpointStudyTime(data,now=new Date(),allowed=true){
  const next=structuredClone(data),active=next.active;
  if(!active?.running)return next;
  const elapsed=Math.max(0,(now.getTime()-Date.parse(active.checkpointAt))/1000);
  const counted=Number.isFinite(elapsed)?Math.min(elapsed,30):0;
  let cursor=Date.parse(active.checkpointAt),end=cursor+counted*1000;
  active.days ||= {};
  while(cursor<end){
    const midnight=new Date(cursor);midnight.setHours(24,0,0,0);
    const until=Math.min(end,midnight.getTime()),seconds=(until-cursor)/1000,day=localDay(new Date(cursor));
    active.days[day]=(active.days[day] || 0)+seconds;cursor=until;
  }
  active.seconds+=counted;
  active.checkpointAt=now.toISOString();
  if(!allowed||elapsed>30){active.running=false;active.pauseReason=elapsed>30?'gap':'context';}
  return next;
}

export function pauseStudyTime(data,now=new Date()){
  const next=checkpointStudyTime(data,now);
  if(next.active)next.active.running=false;
  return next;
}

export function resumeStudyTime(data,context,now=new Date()){
  const next=structuredClone(data);
  if(!next.active || next.active.subjectId!==context?.subjectId || next.active.kind!==context?.kind)throw new Error('Torna alla stessa materia e modalità per riprendere il tempo');
  next.active.running=true;next.active.checkpointAt=now.toISOString();next.active.pauseReason=null;
  return next;
}

export function finishStudyTime(data,settings,now=new Date()){
  const next=checkpointStudyTime(data,now),active=next.active;
  if(!active)throw new Error('Nessuna sessione cronometrata in corso');
  const completedUnits=active.kind==='learning'?completedLearning(settings,active.subjectId).filter(unit=>!active.baseline.includes(unit.id)):[];
  if(active.seconds>0)next.logs=[...next.logs,{id:active.id,subjectId:active.subjectId,kind:active.kind,
    seconds:active.seconds,days:active.days,startedAt:active.startedAt,finishedAt:now.toISOString(),completedUnits}].slice(-300);
  next.active=null;
  return next;
}

export function createStudyClock({getSettings,getContext,getCatalog,put,esc,btn,render,toast}){
  let pending=Promise.resolve(),interval=null,busy=false;
  const saved=()=>timeData(getSettings());
  const allowed=active=>{
    const context=getContext();
    return document.visibilityState!=='hidden'&&context?.subjectId===active?.subjectId&&context?.kind===active?.kind;
  };
  const persist=value=>{
    pending=pending.catch(()=>{}).then(async()=>{
      const state=typeof value==='function'?value(saved()):value;
      await put('settings',{key:TIME_KEY,value:state});getSettings()[TIME_KEY]=state;
    });
    return pending;
  };
  function renderWidget(){
    const data=saved(),active=data.active,context=getContext();
    if(!active)return context?`<div class="study-clock-inner"><div><strong>Misura il tuo ritmo</strong><small>Avvia il tempo quando studi. Le pause e le pagine nascoste non vengono contate.</small></div>${btn('Avvia tempo','clock-start','','btn outline small')}</div>`:'';
    const minutes=Math.floor(active.seconds/60),seconds=Math.floor(active.seconds%60);
    const name=getCatalog().subjects.find(subject=>subject.id===active.subjectId)?.shortName || active.subjectId;
    return `<div class="study-clock-inner"><div><strong>${esc(name)} · <span data-clock-elapsed>${minutes}:${String(seconds).padStart(2,'0')}</span></strong><small>${active.running?'Tempo attivo · salva ogni 10 secondi':'In pausa · riprendi quando sei pronto'}</small></div><div class="reader-nav">${active.running?btn('Pausa','clock-pause','','btn outline small'):btn('Riprendi','clock-resume',!allowed(active)?'disabled':'','btn outline small')}${btn('Termina e salva','clock-finish','','btn primary small')}</div></div>`;
  }
  function refresh(){const element=document.getElementById('study-clock');if(element)element.innerHTML=renderWidget();}
  function run(){
    if(interval)return;
    interval=setInterval(()=>{
      const active=saved().active;if(!active?.running)return;
      const elapsed=Math.max(0,(Date.now()-Date.parse(active.checkpointAt))/1000);
      if(elapsed>=10 || !allowed(active)){
        persist(state=>checkpointStudyTime(state,new Date(),allowed(state.active))).then(()=>{
          if(!saved().active?.running)refresh();
        }).catch(error=>toast('Tempo non salvato: '+error.message,'error'));
      }
      const element=document.querySelector('[data-clock-elapsed]');
      if(element){const seconds=Math.floor(active.seconds+Math.min(elapsed,30));element.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');}
    },1000);
    interval?.unref?.();
  }
  async function restore(){
    const state=saved();
    if(state.active){state.active.running=false;state.active.checkpointAt=new Date().toISOString();await persist(state);run();}
  }
  function checkContext(forcePause=false){
    const state=saved();
    if(state.active?.running&&(forcePause||!allowed(state.active)))persist(current=>pauseStudyTime(current)).then(refresh).catch(error=>toast('Pausa non salvata: '+error.message,'error'));
  }
  async function handleAction(action){
    if(busy)return;busy=true;
    try{
      await pending.catch(()=>{});
      let state=saved();
      if(action==='clock-start'){state=startStudyTime(state,getContext(),getSettings());run();}
      else if(action==='clock-pause')state=pauseStudyTime(state);
      else if(action==='clock-resume')state=resumeStudyTime(state,getContext());
      else if(action==='clock-finish')state=finishStudyTime(state,getSettings());
      await persist(state);
      if(action==='clock-finish'){clearInterval(interval);interval=null;render();toast('Tempo di studio salvato. Il piano userà i campioni sufficienti per la calibrazione.','success');}
      else refresh();
    }catch(error){toast(error.message,'error');}
    finally{busy=false;}
  }
  return {renderWidget,handleAction,checkContext,restore};
}
