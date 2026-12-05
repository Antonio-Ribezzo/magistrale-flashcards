import {AGENDA_SOURCES,AGENDA_LIMITS,selectAgendaItems,agendaBatch} from './agenda.js';
import {guidedData} from './guided.js';
import {labData} from './lab.js';

export function createAgenda({getCatalog,getSettings,getAgenda,getFlashcardSession,startFlashcards,guided,lab,layout,esc,btn,link,render,toast}){
  let subject='',source='',day='due',limit=60,busy=false;
  const formatDay=day=>new Date(day+'T12:00:00').toLocaleDateString('it-IT',{weekday:'short',day:'numeric',month:'short'});
  function renderOverview(){
    const catalog=getCatalog(),agenda=getAgenda(),settings=getSettings();
    if(subject&&!catalog.subjects.some(s=>s.id===subject))subject='';
    if(day!=='due'&&!agenda.days.some(entry=>entry.day===day))day='due';
    const selected=selectAgendaItems(agenda,{subject,source,day});
    const guidedActive=guidedData(settings).active,labActive=labData(settings).active,flashActive=getFlashcardSession();
    const resumable=[
      flashActive&&flashActive.index<flashActive.cards.length?['Flashcard in corso','#/study']:null,
      guidedActive&&guidedActive.phase!=='done'?['Studio guidato in corso','#/today/session']:null,
      labActive&&labActive.phase!=='done'?['Missione in corso','#/lab/session']:null
    ].filter(Boolean);
    const options=(entries,value)=>entries.map(([key,label])=>`<option value="${esc(key)}" ${key===value?'selected':''}>${esc(label)}</option>`).join('');
    const groups=Object.entries(AGENDA_SOURCES).filter(([key])=>!source||source===key).map(([key,title])=>{
      const batch=agendaBatch(agenda,key,{subject,day});
      const due=selectAgendaItems(agenda,{subject,source:key,day});
      const exam=catalog.subjects.find(s=>s.id===batch[0]?.subjectId);
      return `<article class="panel agenda-batch"><span class="badge">${esc(title)}</span><h3>${due.length} attività da ripassare</h3>
        <p>${batch.length?`${batch.length} attività di ${esc(exam.name)} nella prossima sessione.`:'Nessuna attività in scadenza per questo percorso.'}</p>
        <p class="mini-label">Sessioni fino a ${AGENDA_LIMITS[key]} attività. Le altre restano nell’agenda.</p>
        ${batch.length?btn('Avvia ripasso','agenda-start',`data-source="${key}"`,'btn primary'):''}</article>`;
    }).join('');
    const blocked=agenda.unavailable.filter(item=>item.overdue).length;
    return layout(`<div class="eyebrow">UN SOLO POSTO PER I TUOI RIPASSI</div><h1 class="page-title">Agenda dei ripassi</h1>
      <p class="page-subtitle">Flashcard, studio guidato e laboratorio, con le loro scadenze. Prima recupera i ritardi, poi affronta le attività di oggi.</p>
      <div class="stats-grid agenda-stats"><div class="stat-card"><span class="stat-top">Da affrontare ora</span><div class="stat-number">${agenda.due}</div><span class="stat-desc">Tutte le materie e le modalità</span></div><div class="stat-card"><span class="stat-top">In ritardo</span><div class="stat-number">${agenda.overdue}</div><span class="stat-desc">Scadenza precedente a oggi</span></div><div class="stat-card"><span class="stat-top">In scadenza oggi</span><div class="stat-number">${agenda.todayCount}</div><span class="stat-desc">${esc(formatDay(agenda.today))}</span></div></div>
      ${resumable.length?`<section class="panel agenda-resume"><h2>Riprendi da dove eri rimasto</h2><p>Le sessioni in corso vengono riprese senza sostituire le risposte già salvate.</p><div class="reader-nav">${resumable.map(([title,path])=>link(path,title,'btn outline')).join('')}</div></section>`:''}
      ${agenda.unavailable.length?`<div class="note warning agenda-warning"><p>${agenda.unavailable.length} ripassi salvati non sono avviabili: il contenuto o i prerequisiti non sono disponibili, oppure manca una data valida.${blocked?` ${blocked} sono già in scadenza.`:''} I record sono conservati nel backup.</p></div>`:''}
      <section class="panel agenda-filters" aria-label="Filtra i ripassi"><div class="field"><label for="agenda-subject">Materia</label><select id="agenda-subject" data-agenda-filter="subject">${options([['','Tutti i quattro esami'],...catalog.subjects.map(s=>[s.id,s.name+' · '+agenda.bySubject[s.id]+' da ripassare'])],subject)}</select></div><div class="field"><label for="agenda-source">Percorso</label><select id="agenda-source" data-agenda-filter="source">${options([['','Tutti i percorsi'],...Object.entries(AGENDA_SOURCES)],source)}</select></div></section>
      <nav class="agenda-days" aria-label="Giorni dell’agenda">${btn(`In ritardo e oggi · ${selectAgendaItems(agenda,{subject,source}).length}`,'agenda-day',`data-day="due" aria-pressed="${day==='due'}"`,'btn outline')}${agenda.days.map(({day:date})=>btn(`${date===agenda.today?'Oggi':esc(formatDay(date))} · ${selectAgendaItems(agenda,{subject,source,day:date}).length}`,'agenda-day',`data-day="${date}" aria-pressed="${day===date}"`,'btn outline')).join('')}</nav>
      ${day==='due'||day<=agenda.today?`<section aria-labelledby="agenda-batches-title"><div class="section-heading"><h2 id="agenda-batches-title">Ripassa in sessioni brevi</h2></div><div class="agenda-batches">${groups}</div></section>`:'<p class="note">Queste attività sono programmate per un giorno successivo. I pulsanti di ripasso diventano disponibili alla scadenza.</p>'}
      <section aria-labelledby="agenda-list-title"><div class="section-heading"><div><h2 id="agenda-list-title">${selected.length} attività ${day==='due'?'da affrontare':esc(formatDay(day))}</h2><p>Il numero indica attività, non concetti unici: una stessa scheda può avere ripassi distinti in più percorsi.</p></div></div>
        ${selected.length?`<ol class="agenda-task-list">${selected.slice(0,limit).map(item=>`<li class="panel agenda-task"><div><div class="agenda-task-meta"><span class="badge ${item.status==='overdue'?'warning':''}">${item.status==='overdue'?'In ritardo · ':''}${esc(formatDay(item.dueOn))}</span><span class="badge">${esc(item.label)}</span></div><h3>${esc(item.title)}</h3><p>${esc(catalog.subjects.find(s=>s.id===item.subjectId)?.name)} · ${esc(item.chapterTitle)}</p></div>${item.status!=='upcoming'?btn('Ripassa','agenda-start',`data-source="${item.source}" data-key="${esc(item.key)}"`,'btn outline small'):'<span class="mini-label">Programmato</span>'}</li>`).join('')}</ol>${selected.length>limit?btn(`Mostra altre attività (${selected.length-limit} rimanenti)`,'agenda-more','','btn outline full'):''}`:
          `<section class="panel agenda-empty"><h3>${day==='due'?'Nessun ripasso da affrontare con questi filtri':'Nessuna attività programmata per questo giorno'}</h3><p>${agenda.due?'Puoi cambiare materia o percorso per vedere gli altri ripassi.':'Puoi dedicarti alle spiegazioni iniziali o consultare i prossimi giorni.'}</p>${link(subject?'#/learn/'+subject:'#/learn','Impara da zero','btn primary')}</section>`}
      </section><div class="info-strip"><div><strong>Un’agenda condivisa, progressi distinti</strong><p>Ogni ripasso aggiorna il proprio percorso. La lettura non crea valutazioni e una missione non completa automaticamente l’esame.</p></div>${link('#/reviews/flashcards','Vista flashcard libere','text-link')}</div>`,'reviews','Agenda ripassi');
  }

  async function handleAction(action,attributes={}){
    if(action==='agenda-day'){
      if(attributes.day!=='due'&&!getAgenda().days.some(entry=>entry.day===attributes.day))return;
      day=attributes.day;limit=60;render();
      document.querySelector('.agenda-days [aria-pressed="true"]')?.focus({preventScroll:true});return;
    }
    if(action==='agenda-more'){limit+=60;render();return;}
    if(action!=='agenda-start'||busy)return;
    busy=true;
    try{
      const batch=agendaBatch(getAgenda(),attributes.source,{subject,key:attributes.key,day});
      if(!batch.length)throw new Error('Questa attività non è più in scadenza. Aggiorna i filtri.');
      if(attributes.source==='guided')await guided.startReviews(batch);
      else if(attributes.source==='lab')await lab.startReviews(batch);
      else{
        const active=getFlashcardSession();
        if(active&&active.index<active.cards.length){window.location.hash='#/study';toast('Riprendi prima la sessione di flashcard in corso.');return;}
        const cards=batch.map(item=>getCatalog().cards.find(card=>card.id===item.id));
        startFlashcards(cards,batch[0].subjectId);
      }
    }catch(error){toast('Ripasso non avviato: '+error.message,'error');}
    finally{busy=false;}
  }

  function handleChange(target){
    if(target.dataset.agendaFilter==='subject')subject=target.value;
    else if(target.dataset.agendaFilter==='source')source=target.value;
    limit=60;render();
    document.getElementById(target.id)?.focus({preventScroll:true});
  }
  return {renderOverview,handleAction,handleChange};
}
