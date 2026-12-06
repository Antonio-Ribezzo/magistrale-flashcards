import {GUIDED_KEY, STUDY_MINUTES, guidedData, recommendedSubject, guidedSubjects, guidedCoverage, makeGuidedPlan,
  startGuidedSession, guidedItem, answerChecklist, revealGuidedAnswer, markGuidedRead,
  rateGuidedItem, resumeAfterBreak, stopGuidedSession} from './guided.js';
import {learningProgress} from './learning.js';
import {labActivity} from './lab.js';
import {isDue} from './scheduler.js';

const statusNames={new:'Da affrontare',started:'In corso',learning:'Affrontato',retry:'Da riprovare',verified:'Verificato'};

export function createGuidedStudy({getCatalog,getSettings,getAgenda,put,layout,esc,rich,btn,link,render,toast}) {
  let subject = '';
  let minutes = 120;
  let busy = false;
  let draft = null;
  let pending = Promise.resolve();
  const draftKey = active => active ? `${active.startedAt}:${active.index}:${active.phase}` : '';
  const data = () => {
    const saved=guidedData(getSettings());
    if(draft && saved.active?.phase==='question' && draft.key===draftKey(saved.active))saved.active.answer=draft.answer;
    return saved;
  };
  // Serialize draft and step writes: older drafts must never replace a newer step.
  const persist = value => {
    pending = pending.catch(()=>{}).then(async()=>{
      const snapshot = typeof value==='function'?value(data()):structuredClone(value);
      await put('settings',{key:GUIDED_KEY,value:snapshot});
      getSettings()[GUIDED_KEY] = snapshot;
    });
    return pending;
  };
  const source = (item, chapter) => {
    const path='#/subject/'+chapter.subjectId+'/chapter/'+chapter.id;
    return `<div class="guided-source">${item.reference?`<p>${esc(item.reference)}</p>`:''}
      ${item.page?`<p>Fonte: manuale della materia · pagina PDF ${item.page}</p>`:''}
      ${btn('Consulta il manuale','guided-source',`data-path="${esc(path+'/read')}"`,'btn outline small')}</div>`;
  };
  function renderOverview() {
    const catalog=getCatalog(), saved=data();
    const learning={...learningProgress(getSettings()),...labActivity(getSettings())};
    const selected=catalog.subjects.some(s=>s.id===subject)?subject:recommendedSubject(catalog,saved,learning);
    const plan=makeGuidedPlan(catalog,saved,selected,minutes,undefined,learning);
    const sub=catalog.subjects.find(s=>s.id===selected);
    const total=guidedCoverage(catalog.cards.filter(card=>card.subjectId===selected),saved.cards);
    const active=saved.active && saved.active.phase!=='done';
    const names=['Recupero delle domande precedenti','Nuovi argomenti guidati','Pausa','Domande autonome ed esercizi','Correzione e prossimo passo'];
    const chapters=catalog.chapters.filter(ch=>ch.subjectId===selected).map(ch=>{
      const progress=guidedCoverage(ch.cards,saved.cards);
      return `<details class="panel guided-chapter"><summary><strong>${esc(ch.title)}</strong><span>${progress.read}/${progress.total} schede affrontate · ${progress.verified} verificate</span></summary>
        <ul class="guided-topics">${ch.topics.map(topic=>{
          const coverage=guidedCoverage(ch.cards.filter(card=>card.topicId===topic.id),saved.cards);
          return `<li><div><strong>${esc(topic.title)}</strong><small>${coverage.read}/${coverage.total} affrontate · ${coverage.attempted} con risposta · ${coverage.verified} verificate</small></div><span class="badge ${coverage.status==='verified'?'success':coverage.status==='retry'?'warning':''}">${coverage.total?statusNames[coverage.status]:'Senza schede'}</span></li>`;
        }).join('')}</ul>
        ${link('#/subject/'+selected+'/chapter/'+ch.id,'Apri capitolo','btn outline small')}
      </details>`;
    }).join('');
    const recent=saved.sessions.slice(-3);
    const agenda=getAgenda?.();
    const recommended=recommendedSubject(catalog,saved,learning);
    const lessonChapters=Object.values(learning).filter(record=>record.subjectId===selected);
    const learnedSections=lessonChapters.reduce((sum,ch)=>sum+Object.values(ch.units || {}).filter(unit=>unit.completedAt).length,0);
    const balance=guidedSubjects(catalog,saved,undefined,learning).map(s=>`<article class="panel guided-subject-balance">
      <h3>${esc(s.name)}</h3><span class="badge ${s.id===recommended?'info':''}">${s.id===recommended?'Consigliata adesso':!s.lastStudiedAt?'Da iniziare':'In rotazione'}</span>
      <p>${s.read}/${s.total} schede affrontate · ${s.verified} verificate</p>
      <p>${Object.values(learning).filter(ch=>ch.subjectId===s.id).reduce((sum,ch)=>sum+Object.values(ch.units || {}).filter(unit=>unit.completedAt).length,0)} sezioni affrontate in “Impara da zero”</p>
      <p>${s.due} ripassi guidati in scadenza</p>
      <p class="mini-label">${s.lastStudiedAt?'Ultimo studio: '+esc(new Date(s.lastStudiedAt).toLocaleDateString('it-IT')):'Nessuna attività guidata ancora registrata'}</p>
      ${btn('Scegli questa materia','guided-select-subject',`data-path="${esc(s.id)}" ${s.id===selected?'disabled':''}`,'btn outline small')}
    </article>`).join('');
    return layout(`<div class="eyebrow">UN PASSO ALLA VOLTA</div><h1 class="page-title">Studia oggi</h1>
      <p class="page-subtitle">Due ore come base, una terza ora facoltativa. Spiegazione, richiamo, confronto ed esercizi dai tuoi materiali.</p>
      <nav class="study-paths" aria-label="Il tuo percorso di studio"><a class="study-path" href="#/learn/${esc(selected)}"><span class="study-path-number">01</span><strong>Impara da zero</strong><span>Comprendi i concetti</span></a><button type="button" class="study-path" data-action="guided-open-review"><span class="study-path-number">02</span><strong>Ripassa</strong><span>${agenda?agenda.due+' attività in agenda':'Richiama dalla memoria'}</span></button><a class="study-path" href="#/lab/${esc(selected)}"><span class="study-path-number">03</span><strong>Mettiti alla prova</strong><span>Applica e spiega</span></a></nav>

      <div class="planning-shortcut"><div><strong>Organizza le prossime settimane</strong><p>Configura il tempo disponibile e verifica il carico dei quattro esami.</p></div>${link('#/plan','Apri il piano di studio','btn outline')}</div>
      <section class="panel learning-welcome"><div class="eyebrow">IL PRIMO PASSO</div><h2>Impara da zero · ${esc(sub.name)}</h2><p>Non conosci ancora gli argomenti? Parti dalle spiegazioni del manuale, dai concetti e dagli esempi svolti. Le attività iniziali hanno il testo di aiuto visibile e non richiedono conoscenze già memorizzate.</p><p>${learnedSections} sezioni affrontate in questa materia. Il progresso di lettura resta distinto dalle verifiche.</p>${link('#/learn/'+selected,'Impara da zero','btn primary')}</section>
      <section aria-labelledby="guided-balance-title"><div class="section-heading"><div><h2 id="guided-balance-title">Tutti gli esami, con la stessa attenzione</h2><p>Prima le materie ancora da iniziare, poi quella studiata meno di recente. I risultati restano distinti per ogni esame.</p></div></div><div class="guided-balance">${balance}</div></section>
      ${active?`<section class="panel guided-resume"><div><h2>Hai una sessione in corso</h2><p>${esc(catalog.subjects.find(s=>s.id===saved.active.subjectId)?.name)} · ${saved.active.results.length} risposte salvate. Puoi continuare dal punto raggiunto.</p></div><div class="reader-nav">${link('#/today/session','Riprendi sessione','btn primary')}${btn('Termina qui la serata','guided-stop')}</div></section>`:''}
      <section class="panel lab-plan"><h2>Laboratorio a missioni</h2><p>Hai già studiato? Allena scelta del metodo, correzione degli errori, ricostruzione delle risposte e spiegazione orale. Una missione di tre attività dura circa 15–20 minuti e usa i concetti già affrontati.</p>${link('#/lab/'+selected,'Prepara una missione','btn primary')}</section>
      <details class="panel guided-planner" ${active?'open':''}><summary id="guided-plan-title">Ripassa e mettiti alla prova</summary><p>Quando hai studiato gli argomenti, prepara una sessione di richiamo e applicazione. Per cominciare dai materiali usa “Impara da zero”.</p>
        <p>Le quattro materie hanno pari spazio nella rotazione. La proposta considera le sessioni e le attività già salvate, anche quelle interrotte: nessun esame viene privilegiato. Puoi scegliere un’altra materia in qualsiasi momento.</p>
        <div class="guided-options"><div class="field"><label for="guided-subject">Materia</label><select id="guided-subject" data-guided-option="subject">${catalog.subjects.map(s=>`<option value="${esc(s.id)}" ${s.id===selected?'selected':''}>${esc(s.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="guided-minutes">Tempo disponibile</label><select id="guided-minutes" data-guided-option="minutes">${STUDY_MINUTES.map(value=>`<option value="${value}" ${value===minutes?'selected':''}>${value/60} ore · ${value} minuti</option>`).join('')}</select></div></div>
        <ol class="guided-blocks">${plan.blocks.map((time,i)=>`<li><strong>${time} min</strong><span>${names[i]}</span></li>`).join('')}</ol>
        <p><strong>${plan.reviewCount} ripassi · ${plan.newCount} prime domande su schede già studiate · ${plan.caseCount} casi applicativi</strong> per ${esc(sub.name)}.</p>
        <p>Il numero di attività è una stima iniziale: puoi fermarti e riprendere. Gli errori ritornano una volta a fine sessione.${plan.remainingDue?` Restano ${plan.remainingDue} ripassi per le prossime sessioni.`:''}</p>
        ${active?'<p>Concludi la sessione in corso prima di prepararne un’altra.</p>':btn('Inizia la sessione guidata','guided-start',!plan.items.length?'disabled':'','btn primary')}
        ${plan.awaitingStudy?`<p>${plan.awaitingStudy} schede attendono il primo studio: incontrale prima in “Impara da zero”. I casi applicativi del capitolo vengono proposti dopo averne affrontato le schede.</p>`:''}
        ${!plan.items.length?'<p>Non ci sono ancora domande pronte o ripassi in scadenza. Comincia da “Impara da zero”, poi torna qui quando hai affrontato i concetti.</p>':''}
      </details>
      <section aria-labelledby="guided-coverage-title"><div class="section-heading"><div><h2 id="guided-coverage-title">Il programma, argomento per argomento</h2><p>${total.read}/${total.total} schede affrontate · ${total.verified} verificate · ${total.retry} da riprovare.</p></div></div>
        <p class="guided-explanation">“Verificato” richiede una risposta completa senza indizi in un giorno successivo a una risposta completa precedente. È un’autovalutazione. Un argomento diventa verificato quando lo sono tutte le sue schede. Le spunte manuali del Centro di controllo restano separate.</p>
        <p class="guided-explanation">Questo registro copre le schede del catalogo. I manuali e i casi applicativi restano disponibili in ciascun capitolo, anche per gli argomenti senza schede.</p>
        <div class="guided-chapters">${chapters}</div>
      </section>
      ${recent.length?`<section class="panel guided-recent"><h2>Le ultime sessioni</h2><ul>${recent.map(s=>`<li>${esc(catalog.subjects.find(sub=>sub.id===s.subjectId)?.name)} · ${esc(new Date(s.finishedAt).toLocaleDateString('it-IT'))} · ${s.correct}/${s.answered} risposte complete</li>`).join('')}</ul></section>`:''}`,'today','Studia oggi');
  }

  function renderSession() {
    const catalog=getCatalog(), saved=data(), active=saved.active;
    const page=content=>layout(`<div class="study-shell"><div class="guided-exit">${link(active?.returnTo || '#/today',active?.returnTo?'Torna all’agenda (il punto è salvato)':'Torna al piano (il punto è salvato)','top-back')}${active&&active.phase!=='done'?btn('Termina qui la serata','guided-stop','','btn outline small'):''}</div>${content}</div>`,'today','Sessione guidata');
    if(!active)return page('<h1 class="page-title">Nessuna sessione in corso</h1>'+link('#/today','Prepara la sessione','btn primary'));
    if(active.phase==='done'){
      const unique=new Map(active.results.map(result=>[result.id,result]));
      const results=[...unique.values()];
      const mistakes=results.filter(result=>result.rating<2);
      return page(`<section class="panel guided-finish"><div class="eyebrow">UN PASSO IN PIÙ</div><h1 class="page-title">${active.endedEarly?'Il lavoro di oggi è salvato':'Sessione conclusa'}</h1>
        <p>${results.length} attività diverse · ${results.filter(result=>result.rating===2).length} risposte complete all’ultimo tentativo · ${results.filter(result=>result.verified).length} verificate nel tempo.</p>
        <p>${mistakes.length?`${mistakes.length} attività restano da riprovare e torneranno nei ripassi.`:'Le risposte complete torneranno nei ripassi per controllare che rimangano in memoria.'}</p>
        ${active.endedEarly?'<p>Le attività non svolte restano da affrontare e potranno essere proposte nelle prossime sessioni.</p>':''}
        ${mistakes.length?`<ul>${mistakes.map(result=>`<li>${esc(guidedItem(catalog,active.items.find(item=>item.id===result.id))?.question||guidedItem(catalog,active.items.find(item=>item.id===result.id))?.prompt||'Contenuto non più disponibile')}</li>`).join('')}</ul>`:''}
        <p>Il completamento del capitolo resta una tua scelta nel Centro di controllo.</p>${btn(active.returnTo?'Torna all’agenda':'Prepara la prossima sessione','guided-finish','','btn primary')}</section>`);
    }
    if(active.phase==='break')return page(`<section class="panel guided-break"><h1 class="page-title">È il momento della pausa</h1><p>Prenditi circa 10 minuti. Le risposte sono salvate e la sessione resta disponibile anche se chiudi il browser.</p>${btn('Riprendi quando sei pronto','guided-resume','','btn primary')}</section>`);
    const selected=active.items[active.index], item=guidedItem(catalog,selected);
    const chapter=catalog.chapters.find(ch=>ch.id===selected?.chapterId);
    if(!item||!chapter)return page(`<section class="panel"><h1 class="page-title">Il contenuto è cambiato</h1><p>Questa attività non è più nel catalogo. I risultati precedenti sono conservati.</p>${btn('Salta attività non disponibile','guided-skip-missing','','btn primary')}</section>`);
    const progress=Math.round(active.index/active.items.length*100);
    const feedback=active.phase==='feedback';
    const learning=active.phase==='learn';
    const checklist=answerChecklist(item.answer);
    const allChecked=checklist.every((_,index)=>active.checks.includes(index));
    return page(`<div class="guided-session-heading"><div><p class="mini-label">${esc(chapter.title)}</p><h1 class="page-title">${learning?'Comprendi il concetto':feedback?'Confronta la tua risposta':selected.kind==='case'?'Metti in pratica':selected.mode==='review'?'Richiama senza aiuti':selected.mode==='retry'?'Riprova il punto difficile':'Ora prova tu'}</h1></div><span class="badge">Attività ${active.index+1}/${active.items.length}</span></div>
      <div class="study-progress-bar"><span style="width:${progress}%"></span></div>
      <section class="panel guided-activity">
        ${learning?`<p class="mini-label">${esc(item.topicTitle||'Spiegazione dal materiale')}</p><h2>${esc(item.question||item.prompt)}</h2>
          <div class="rich">${rich(item.answer)}</div>
          ${item.detail?`<details class="detail-section"><summary>Approfondisci</summary><div class="rich">${rich(item.detail)}</div></details>`:''}
          ${item.example?`<h3>Un esempio</h3><div class="rich">${rich(item.example)}</div>`:''}
          ${item.formulas?.length?`<h3>Formule</h3>${item.formulas.map(f=>`<div class="math-block">\\[${esc(f.latex)}\\]</div>${rich(f.meaning||'')}`).join('')}`:''}
          <p>Leggi e cerca di spiegare il concetto con parole tue. Al prossimo passo la spiegazione verrà nascosta.</p>${btn('Ho letto: prova a chiedermelo','guided-question','','btn primary')}
        `:feedback?`<h2>${esc(item.question||item.prompt)}</h2>
          <h3>La tua risposta</h3><p class="verification-answer">${active.answer?esc(active.answer):'Hai risposto a voce.'}</p>
          <h3 id="guided-feedback" tabindex="-1">Risposta di riferimento</h3><div class="rich">${rich(item.answer)}</div>
          ${item.method?`<p><strong>Metodo:</strong> ${esc(item.method)}</p>`:''}
          ${item.example?`<details class="detail-section"><summary>Esempio</summary><div class="rich">${rich(item.example)}</div></details>`:''}
          ${item.mistakes?`<details class="detail-section"><summary>Errori da controllare</summary><div class="rich">${rich(item.mistakes)}</div></details>`:''}
          <fieldset class="guided-checklist"><legend>Quali elementi avevi incluso nella tua risposta?</legend>${checklist.map((line,index)=>`<label class="completion-check"><input type="checkbox" data-guided-check="${index}" ${active.checks.includes(index)?'checked':''}><span>${esc(line)}</span></label>`).join('')}</fieldset>
          <p>${active.assisted||active.hinted?'Hai consultato la spiegazione o un indizio: questa risposta allena la comprensione. La verifica senza aiuti avverrà in un ripasso successivo.':'Valuta la risposta che avevi dato prima di leggere la soluzione. La verifica nel tempo richiede un richiamo completo in un giorno successivo.'}</p>
          <div class="reader-nav">${btn('Da riprovare','guided-rate','data-rating="0"')}${btn('Parziale','guided-rate','data-rating="1"')}${btn('Completa','guided-rate',`data-rating="2" ${allChecked?'':'disabled'}`,'btn primary')}</div>
        `:`<p class="mini-label">${esc(item.topicTitle||'Caso applicativo')} · ${selected.mode==='retry'?'Recupero degli errori':'Rispondi prima di vedere la soluzione'}</p>
          <h2>${esc(item.question||item.prompt).replace(/\n/g,'<br>')}</h2>
          <div class="field"><label for="guided-answer">La tua risposta (puoi anche rispondere a voce)</label><textarea id="guided-answer" data-guided-answer rows="5" maxlength="3000" placeholder="Definizione, passaggi, motivazione ed esempio…">${esc(active.answer)}</textarea><small>La bozza si salva quando esci dal campo o passi al confronto.</small></div>
          ${active.hinted?`<div class="note"><div><strong>Un indizio</strong><p>${esc(selected.kind==='case'?'Individua i dati, scegli il procedimento e controlla che cosa significa il risultato.':item.connections?.[0]||'Parti dalla definizione di '+item.topicTitle+'. Poi aggiungi una relazione e un esempio concreto.')}</p></div></div>`:btn('Dammi un indizio','guided-hint')}
          <div class="reader-nav">${btn('Confronta la risposta','guided-reveal','','btn primary')}${btn('Rileggi la spiegazione','guided-reread')}</div>
        `}
        ${source(item,chapter)}
      </section>`);
  }

  async function handleAction(action, ratingValue, destination) {
    if(busy)return;
    busy=true;
    try{
      await pending.catch(()=>{});
      let saved=data();
      if(action==='guided-open-review'){
        window.location.hash='#/reviews';
        return;
      }else if(action==='guided-select-subject'){
        if(!getCatalog().subjects.some(s=>s.id===destination))throw new Error('Materia non disponibile');
        subject=destination;
        window.location.hash='#/today';
      }else if(action==='guided-start'){
        if(saved.active && saved.active.phase!=='done')throw new Error('Riprendi la sessione in corso');
        const selected=subject||recommendedSubject(getCatalog(),saved,{...learningProgress(getSettings()),...labActivity(getSettings())});
        saved.active=startGuidedSession(makeGuidedPlan(getCatalog(),saved,selected,minutes,undefined,learningProgress(getSettings())));
        await persist(saved);
        window.location.hash='#/today/session';
      }else if(action==='guided-source'){
        if(saved.active?.phase==='question'){
          saved.active.assisted=true;
          await persist(saved);
        }
        if(destination?.startsWith('#/subject/'))window.location.hash=destination;
      }else if(action==='guided-stop'){
        await persist(stopGuidedSession(saved));
        subject='';
        window.location.hash='#/today/session';
      }else if(action==='guided-question')await persist(markGuidedRead(saved));
      else if(action==='guided-reveal')await persist(revealGuidedAnswer(saved));
      else if(action==='guided-rate'){
        const rating=Number(ratingValue);
        await persist(rateGuidedItem(saved,getCatalog(),rating));
        if(data().active?.phase==='done')subject='';
      }else if(action==='guided-resume')await persist(resumeAfterBreak(saved));
      else if(action==='guided-hint' || action==='guided-reread'){
        if(saved.active?.phase!=='question')return;
        saved.active.assisted=true;
        if(action==='guided-hint')saved.active.hinted=true;
        else saved.active.phase='learn';
        await persist(saved);
      }else if(action==='guided-finish'){
        if(saved.active?.phase!=='done')return;
        const destination=saved.active.returnTo || '#/today';
        saved.active=null;
        await persist(saved);
        subject='';
        window.location.hash=destination;
      }else if(action==='guided-skip-missing'){
        if(!saved.active)return;
        const item=saved.active.items[saved.active.index];
        if(guidedItem(getCatalog(),item))return;
        saved.active.items.splice(saved.active.index,1);
        const upcoming=saved.active.items[saved.active.index];
        Object.assign(saved.active,{phase:upcoming?(upcoming.mode==='learn'?'learn':'question'):'question',answer:'',hinted:false,checks:[],assisted:upcoming?.mode==='learn'});
        await persist(upcoming?saved:stopGuidedSession(saved));
      }
      render(['guided-hint'].includes(action)?undefined:{readingTarget:action==='guided-reveal'?'#guided-feedback':'.guided-activity'});
    }catch(error){toast('Sessione non aggiornata: '+error.message,'error');}
    finally{busy=false;}
  }

  function handleInput(target) {
    if(!target.matches('[data-guided-answer]'))return false;
    const saved=data();
    if(saved.active?.phase==='question'){
      draft={key:draftKey(saved.active),answer:target.value.slice(0,3000)};
    }
    return true;
  }

  async function handleChange(target) {
    if(target.dataset.guidedOption){
      if(target.dataset.guidedOption==='subject')subject=target.value;
      else minutes=Number(target.value);
      render();return true;
    }
    if(target.matches('[data-guided-answer]')){
      handleInput(target);
      try{await persist(data());}catch(error){toast('Bozza non salvata: '+error.message,'error');}
      return true;
    }
    if(target.hasAttribute('data-guided-check')){
      if(data().active?.phase!=='feedback'||busy)return true;
      const index=Number(target.dataset.guidedCheck);
      const checked=target.checked;
      const key=draftKey(data().active);
      try{
        await persist(saved=>{
          if(draftKey(saved.active)!==key)return saved;
          saved.active.checks=saved.active.checks.filter(value=>value!==index);
          if(checked)saved.active.checks.push(index);
          return saved;
        });
        const scroll=window.scrollY;
        render();
        document.querySelector(`[data-guided-check="${index}"]`)?.focus({preventScroll:true});
        window.scrollTo(0,scroll);
      }catch(error){toast('Confronto non salvato: '+error.message,'error');}
      return true;
    }
    return false;
  }
  async function startReviews(tasks){
    if(busy)return false;
    busy=true;
    try{
      await pending.catch(()=>{});
      const saved=data();
      if(saved.active&&saved.active.phase!=='done'){
        window.location.hash='#/today/session';render();toast('Riprendi prima la sessione guidata in corso.');return false;
      }
      const subjectId=tasks[0]?.subjectId;
      const eligible=tasks.filter(task=>{
        if(task.source!=='guided'||task.subjectId!==subjectId||!['card','case'].includes(task.kind))return false;
        const content=guidedItem(getCatalog(),task);
        return content?.chapterId===task.chapterId && isDue((task.kind==='card'?saved.cards:saved.exercises)[task.id])
          && getCatalog().chapters.some(ch=>ch.id===content.chapterId&&ch.subjectId===subjectId);
      });
      const items=[...new Map(eligible.map(task=>[task.kind+':'+task.id,{id:task.id,kind:task.kind,chapterId:task.chapterId,mode:'review'}])).values()].slice(0,5);
      if(!items.length)throw new Error('Non ci sono ripassi guidati in scadenza per questa selezione');
      saved.active=startGuidedSession({subjectId,minutes:20,items});
      saved.active.returnTo='#/reviews';
      saved.active.reviewOnly=true;
      await persist(saved);window.location.hash='#/today/session';render();window.scrollTo(0,0);
      return true;
    }finally{busy=false;}
  }
  return {renderOverview,renderSession,handleAction,handleInput,handleChange,startReviews};
}
