import {PLAN_KEY,TIME_KEY,planConfig,validatePlan,materialIndex,makeStudyPlan} from './planning.js';
import {hasReader,loadReader,readerState} from './reader.js';
import {lessonPilots} from './lesson-support.js';

const week=['Domenica','Lunedì','Martedì','Mercoledì','Giovedì','Venerdì','Sabato'];
const hours=minutes=>(Math.round(minutes/6)/10).toLocaleString('it-IT')+' h';
const dateLabel=day=>new Date(day+'T12:00:00').toLocaleDateString('it-IT',{weekday:'short',day:'numeric',month:'short'});

export function createPlanning({getCatalog,getSettings,getLocation=()=>window.location.hash,put,layout,esc,btn,link,render,toast}){
  let index=null,indexCatalog=null,errors=[],loading=false,loadTask=null,draft=null,extra=false,shown=7,busy=false;
  function load(retry=false){
    if(loading)return loadTask;
    loading=true;
    loadTask=loadMaterials(retry);
    return loadTask;
  }
  async function loadMaterials(retry){
    const catalog=getCatalog();
    try{
      const chapters=catalog.chapters.filter(hasReader);
      const results=await Promise.allSettled(chapters.map(chapter=>loadReader(chapter.id,{retry})));
      errors=[...(catalog.errors || [])];
      results.forEach((result,i)=>{if(result.status==='rejected'||!readerState(chapters[i].id)?.data)errors.push(chapters[i].title);});
      const readers=Object.fromEntries(chapters.map(ch=>[ch.id,readerState(ch.id)?.data]));
      index=materialIndex(catalog,readers);
      indexCatalog=catalog;
    }catch(error){errors=[error.message];index=[];indexCatalog=catalog;}
    finally{loading=false;if(getLocation().startsWith('#/plan'))render();}
  }
  function form(config){
    const number=(field,label,value,min,max,step=1)=>`<div class="field"><label for="plan-${field}">${label}</label><input id="plan-${field}" type="number" min="${min}" max="${max}" step="${step}" data-plan-field="${field}" value="${esc(value)}"></div>`;
    return `<details class="panel planning-config" ${!getSettings()[PLAN_KEY]?'open':''}><summary>Obiettivo, disponibilità e appelli</summary><p class="mini-label">Salva le modifiche per applicarle alle stime sottostanti.</p>
      <p>Obiettivo iniziale: essere pronto entro metà gennaio. Le date degli appelli possono restare vuote finché non sono confermate.</p>
      <div class="planning-fields"><div class="field"><label for="plan-readyBy">Preparazione entro</label><input id="plan-readyBy" type="date" data-plan-field="readyBy" value="${esc(config.readyBy)}"></div>
        ${number('extraMinutes','Minuti facoltativi per giorno',config.extraMinutes,0,120,15)}
        ${number('reviewPercent','Tempo riservato ai ripassi (%)',config.reviewPercent,10,60,5)}
        ${number('bufferDays','Giorni finali dedicati ai ripassi',config.bufferDays,0,14)}
        ${number('minutesPerWorkUnit','Stima iniziale: minuti per unità di carico',config.minutesPerWorkUnit,2,60)}
      </div><h3>Disponibilità di base, anche nelle vacanze</h3><p>Imposta 0 nei giorni in cui non studi. Il piano ordinario usa queste ore; il tempo facoltativo viene mostrato solo nello scenario aggiuntivo.</p>
      <div class="planning-week">${[1,2,3,4,5,6,0].map(day=>number('weeklyMinutes.'+day,week[day]+' · minuti',config.weeklyMinutes[day],0,360,15)).join('')}</div>
      <h3>I quattro esami</h3><div class="planning-exams">${getCatalog().subjects.map(subject=>`<fieldset><legend>${esc(subject.name)}</legend><div class="field"><label for="plan-date-${subject.id}">Appello confermato (facoltativo)</label><input id="plan-date-${subject.id}" type="date" data-plan-field="exams.${subject.id}.date" value="${esc(config.exams[subject.id].date)}"></div><div class="field"><label for="plan-effort-${subject.id}">Margine di prudenza sulla materia</label><select id="plan-effort-${subject.id}" data-plan-field="exams.${subject.id}.difficulty">${[[1,'Base'],[1.25,'25% di tempo in più'],[1.5,'50% di tempo in più']].map(([value,label])=>`<option value="${value}" ${config.exams[subject.id].difficulty===value?'selected':''}>${label}</option>`).join('')}</select></div></fieldset>`).join('')}</div>
      <label class="completion-check"><input type="checkbox" data-plan-field="useManualCompletion" ${config.useManualCompletion?'checked':''}><span>Escludi dal primo studio i capitoli che ho segnato come completati. Le verifiche e i ripassi restano distinti.</span></label>
      <div class="reader-nav">${btn('Salva e ricalcola','plan-save','','btn primary')}</div></details>`;
  }
  function renderOverview(){
    const catalog=getCatalog(),settings=getSettings(),config=draft || planConfig(settings,catalog);
    if(indexCatalog!==catalog&&!loading)index=null;
    if(index===null&&!loading)load();
    const page=content=>layout(`<div class="eyebrow">QUATTRO ESAMI, UN PIANO SOSTENIBILE</div><h1 class="page-title">Il tuo piano di studio</h1><p class="page-subtitle">Due ore al giorno come base, una terza ora facoltativa. Il calendario si aggiorna con i progressi e con il tempo misurato nell’app.</p>${form(config)}${content}`,'planning','Piano di studio');
    if(index===null)return page('<p role="status">Caricamento dei materiali delle quattro materie…</p>');
    const plan=makeStudyPlan(catalog,settings,index,{includeExtra:extra,missingReaders:errors});
    const logged=(settings[TIME_KEY]?.logs || []),learningLogs=logged.filter(log=>log.kind==='learning');
    const provisional=plan.subjects.some(subject=>subject.pace.source==='initial');
    return page(`<div class="planning-scenario"><div><strong>${extra?'Scenario con tempo facoltativo':'Piano con le sole ore di base'}</strong><p>Il tempo aggiuntivo non è un obbligo quotidiano.</p></div>${btn(extra?'Usa solo le ore di base':'Confronta anche il tempo facoltativo','plan-scenario','','btn outline')}</div>
      <div class="stats-grid planning-stats"><div class="stat-card"><span class="stat-top">Tempo disponibile</span><div class="stat-number">${hours(plan.totalMinutes)}</div><span class="stat-desc">Compresi ripassi e margine finale</span></div><div class="stat-card"><span class="stat-top">Primo studio stimato</span><div class="stat-number">${hours(plan.estimatedMinutes)}</div><span class="stat-desc">${provisional?'Stima iniziale da calibrare':'Basata sui campioni disponibili'}</span></div><div class="stat-card"><span class="stat-top">Primo studio fuori piano</span><div class="stat-number">${hours(plan.shortfallMinutes)}</div><span class="stat-desc">Con le impostazioni attuali</span></div></div>
      ${errors.length?`<div class="note warning planning-notice"><p>Il programma non è caricato interamente (${errors.length} problemi). La stima resta incompleta e non conferma la copertura di tutti i materiali.</p>${btn('Riprova il caricamento','plan-reload')}</div>`:''}
      ${plan.config.readyBy<plan.today?'<p class="note warning planning-notice">La data obiettivo è passata. Aggiornala nella configurazione.</p>':''}
      <div class="note ${plan.shortfallMinutes?'warning':''} planning-notice"><p>${plan.shortfallMinutes?'Con questa stima una parte del primo studio non rientra entro le date impostate. Misura il ritmo reale e confronta le disponibilità prima di considerare il piano sostenibile.':'Il carico stimato di primo studio rientra nel calendario. La preparazione va comunque verificata con richiami ed esercizi.'}</p><p>Le stime non misurano la padronanza. I blocchi pesano testo, concetti ed esempi; dopo almeno tre sessioni di primo studio, 15 minuti e tre blocchi completati possiamo iniziare la calibrazione.</p></div>
      <section><div class="section-heading"><h2>Il carico dei quattro esami</h2></div><div class="planning-subjects">${plan.subjects.map(subject=>`<article class="panel"><h3>${esc(subject.name)}</h3><span class="badge ${subject.shortfallMinutes?'warning':'success'}">${subject.shortfallMinutes?hours(subject.shortfallMinutes)+' fuori piano':'Carico stimato allocato'}</span><p>${subject.completed}/${subject.total} sezioni affrontate${subject.declared?' · '+subject.declared+' escluse per tua indicazione':''}</p><p>${hours(subject.estimatedMinutes)} di primo studio stimato · entro ${esc(dateLabel(subject.deadline))}</p><p class="mini-label">${subject.pace.source==='subject'?'Ritmo misurato in questa materia':subject.pace.source==='general'?'Ritmo generale, da confermare per questa materia':'Ritmo iniziale, ancora da misurare'} · ${subject.pace.sessions} sessioni registrate</p>${link('#/learn/'+subject.id,'Apri il percorso','btn outline small')}</article>`).join('')}</div></section>
      <section><div class="section-heading"><div><h2>Le prossime giornate</h2><p>Al massimo due materie al giorno per il primo studio, con spazio riservato ai ripassi. Le date degli appelli anticipano l’obiettivo se sono precedenti.</p></div></div><div class="planning-days">${plan.days.slice(0,shown).map(day=>{
        const subjects=[...new Set(day.blocks.map(block=>block.subjectId))];
        return `<article class="panel planning-day"><div class="planning-day-heading"><h3>${esc(dateLabel(day.day))}</h3><span class="badge">${day.minutes} min disponibili</span></div>${day.spentMinutes?`<p>${day.spentMinutes} min già registrati oggi.</p>`:''}${!day.minutes?`<p>${day.budgetMinutes?'Disponibilità esaurita.':'Giornata libera.'}</p>`:`<p>${day.newMinutes} min di primo studio · ${day.reviewMinutes} min per ripassi, esercizi e recupero</p>${subjects.map(id=>{
          const blocks=day.blocks.filter(block=>block.subjectId===id),subject=catalog.subjects.find(subject=>subject.id===id);
          return `<details class="planning-day-block"><summary>${esc(subject.name)} · ${blocks.reduce((sum,block)=>sum+block.minutes,0)} min</summary><ul>${blocks.map(block=>`<li>${link(block.path,esc(block.title),'text-link')}<span>${block.minutes} min stimati</span></li>`).join('')}</ul>${link(blocks[0].path,'Inizia questo blocco','btn primary small')}</details>`;
        }).join('')}${link('#/reviews','Apri l’agenda dei ripassi','btn outline small')}`}</article>`;
      }).join('')}</div>${plan.days.length>shown?btn('Mostra altre sette giornate','plan-more','','btn outline full'):''}${plan.horizonLimited?'<p class="note warning">Il calendario mostra al massimo 180 giorni: una parte del periodo scelto è fuori dall’orizzonte di questa stima.</p>':''}</section>
      <section class="panel planning-calibration"><h2>Calibra prima di fidarti delle stime</h2><p>${learningLogs.length} sessioni di primo studio registrate · ${hours(learningLogs.reduce((sum,log)=>sum+log.seconds/60,0))} misurate. Avvia il tempo nelle lezioni e termina la sessione per salvare il campione. Una pagina lasciata aperta non viene considerata una sessione valida di per sé.</p><h3>Lezioni campione delle quattro materie</h3><p>Prova questi blocchi per controllare chiarezza, prerequisiti, esempi e ritmo. Non è una validazione completa dei manuali.</p><div class="reader-nav">${lessonPilots.map(pilot=>{
        const chapter=catalog.chapters.find(ch=>ch.id===pilot.chapterId),subject=chapter&&catalog.subjects.find(subject=>subject.id===chapter.subjectId);
        return chapter?link('#/learn/'+subject.id+'/'+chapter.id+'/'+encodeURIComponent(pilot.unitId),esc(subject.shortName || subject.name),'btn outline'):'';
      }).join('')}</div></section>`);
  }
  function handleInput(target){
    const field=target.dataset.planField;if(!field)return false;
    draft ||= planConfig(getSettings(),getCatalog());
    const parts=field.split('.');let object=draft;
    for(const key of parts.slice(0,-1)){if(!Object.hasOwn(object,key))return true;object=object[key];}
    const key=parts.at(-1);
    if(!Object.hasOwn(object,key))return true;
    object[key]=target.type==='checkbox'?target.checked:target.type==='number'||parts.at(-1)==='difficulty'?Number(target.value):target.value;
    return true;
  }
  async function handleAction(action){
    if(action==='plan-scenario'){extra=!extra;render();return;}
    if(action==='plan-more'){shown+=7;render();return;}
    if(action==='plan-reload'){index=null;await load(true);return;}
    if(action!=='plan-save'||busy)return;busy=true;
    try{
      const value=validatePlan(draft || planConfig(getSettings(),getCatalog()),getCatalog());
      await put('settings',{key:PLAN_KEY,value});getSettings()[PLAN_KEY]=value;draft=null;shown=7;render();toast('Piano salvato e ricalcolato. Le stime restano aggiornabili.','success');
    }catch(error){toast(error.message,'error');}
    finally{busy=false;}
  }
  return {renderOverview,handleInput,handleAction,prepare:load};
}
