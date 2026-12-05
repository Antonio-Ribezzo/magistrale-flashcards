import {LAB_KEY,LAB_KINDS,LAB_RUBRICS,labData,labActivity,labPool,planLab,startLab,revealLab,moveLabPart,rateLab,stopLab} from './lab.js';
import {guidedData,recommendedSubject} from './guided.js';
import {learningProgress} from './learning.js';
import {subjectManual} from './manuals.js';
import {localDay} from './scheduler.js';

const results={again:'Da riprovare',partial:'Parziale',ok:'Completa'};

export function createLab({getCatalog,getSettings,put,layout,esc,rich,btn,link,render,toast}) {
  let format='mixed',busy=false,draft=null,pending=Promise.resolve();
  const token=active=>active?`${active.startedAt}:${active.index}:${active.phase}`:'';
  const data=()=>{
    const saved=labData(getSettings());
    if(draft && token(saved.active)===draft.token)Object.assign(saved.active,draft.fields);
    return saved;
  };
  const persist=value=>{
    pending=pending.catch(()=>{}).then(async()=>{
      const saved=typeof value==='function'?value(data()):structuredClone(value);
      await put('settings',{key:LAB_KEY,value:saved});
      getSettings()[LAB_KEY]=saved;
    });
    return pending;
  };
  function renderOverview(subjectId) {
    const catalog=getCatalog(),saved=data();
    const selected=catalog.subjects.some(subject=>subject.id===subjectId)?subjectId
      :recommendedSubject(catalog,guidedData(getSettings()),{...learningProgress(getSettings()),...labActivity(getSettings())});
    const plan=planLab(catalog,getSettings(),selected,format);
    const active=saved.active && saved.active.phase!=='done';
    const recent=saved.sessions.filter(session=>session.subjectId===selected).slice(-3);
    return layout(`<div class="eyebrow">APPLICA, SPIEGA, CORREGGI</div><h1 class="page-title">Laboratorio a missioni</h1>
      <p class="page-subtitle">Brevi sessioni sui concetti che hai già studiato. Tre attività richiedono circa 15–20 minuti e possono sostituire parte dei ripassi serali.</p>
      <nav class="reader-nav" aria-label="Materia del laboratorio">${catalog.subjects.map(subject=>link('#/lab/'+subject.id,esc(subject.name),subject.id===selected?'btn primary':'btn outline')).join('')}</nav>
      ${active?`<section class="panel guided-resume"><div><h2>Missione in corso</h2><p>${esc(catalog.subjects.find(subject=>subject.id===saved.active.subjectId)?.name)} · ${saved.active.results.length}/${saved.active.items.length} attività valutate</p></div><div class="reader-nav">${link('#/lab/session','Riprendi missione','btn primary')}${btn('Termina qui','lab-stop')}</div></section>`:''}
      <section class="panel lab-plan"><h2>Scegli come allenarti</h2><div class="field"><label for="lab-format">Modalità</label><select id="lab-format" data-lab-format>${[['mixed','Missione mista'],...Object.entries(LAB_KINDS),['retry','Recupera gli errori']].map(([value,label])=>`<option value="${value}" ${format===value?'selected':''}>${esc(label)}</option>`).join('')}</select></div>
        <p>La simulazione orale propone una domanda e una richiesta successiva. Le altre attività allenano la scelta del metodo, la correzione di un errore o la ricostruzione di una risposta.</p>
        ${plan.items.length?`<p><strong>${plan.items.length} attività · circa ${plan.minutes[0]}–${plan.minutes[1]} minuti</strong></p><ol class="lab-plan-items">${plan.items.map(item=>`<li><strong>${LAB_KINDS[item.kind]}</strong><span>${esc(catalog.chapters.find(ch=>ch.id===item.chapterId)?.title || '')}</span></li>`).join('')}</ol>
          ${!active?btn('Inizia la missione','lab-start',`data-subject="${esc(selected)}"`,'btn primary'):''}`:
          `<p>${format==='retry'?'Non ci sono errori da recuperare in questa materia.':'Non ci sono ancora attività pronte per questa modalità. Studia prima i concetti: le spunte manuali non sostituiscono il primo studio.'}</p>${link('#/learn/'+selected,'Vai a Impara da zero','btn primary')}`}
        <p class="guided-explanation">I casi completi arrivano dopo aver affrontato le schede del capitolo. Gli errori da correggere sono esercizi preparati per specifici concetti; le altre modalità usano le domande e le risposte del catalogo.</p>
        <p class="guided-explanation">Il confronto finale è un’autovalutazione con criteri e fonti. I risultati delle missioni restano separati dalla padronanza delle flashcard e dal completamento manuale degli esami.</p>
      </section>${recent.length?`<section class="panel guided-recent"><h2>Ultime missioni della materia</h2><ul>${recent.map(session=>`<li>${esc(new Date(session.finishedAt).toLocaleDateString('it-IT'))} · ${session.complete}/${session.attempted} risposte complete secondo la tua valutazione${session.endedEarly?' · terminata in anticipo':''}</li>`).join('')}</ul></section>`:''}`,'lab','Laboratorio');
  }

  function renderSession() {
    const saved=data(),active=saved.active,catalog=getCatalog();
    const page=content=>layout(`<div class="study-shell"><div class="guided-exit">${link(active?.returnTo || (active?'#/lab/'+active.subjectId:'#/lab'),active?.returnTo?'Torna all’agenda (il punto è salvato)':'Torna al laboratorio (il punto è salvato)','top-back')}${active&&active.phase!=='done'?btn('Termina qui','lab-stop','','btn outline small'):''}</div>${content}</div>`,'lab','Missione');
    if(!active)return page('<h1 class="page-title">Nessuna missione in corso</h1>'+link('#/lab','Prepara una missione','btn primary'));
    if(active.phase==='done')return page(`<section class="panel guided-finish"><h1 class="page-title">${active.endedEarly?'Il lavoro della missione è salvato':'Missione conclusa'}</h1>
      <p>${active.results.length} attività valutate · ${active.results.filter(result=>result.result==='ok').length} risposte complete secondo la tua autovalutazione.</p>
      ${active.endedEarly?'<p>Le attività non svolte restano disponibili per le prossime missioni.</p>':''}
      <ul class="lab-results">${active.results.map(result=>`<li><strong>${LAB_KINDS[result.kind]}</strong><span class="badge ${result.result==='ok'?'success':'warning'}">${results[result.result]}</span>${result.aided?'<span class="mini-label">Con consultazione del materiale</span>':''}<span class="mini-label">Ripasso dal ${esc(new Date(result.dueOn+'T12:00:00').toLocaleDateString('it-IT'))}</span></li>`).join('')}</ul>
      <p>Una missione completa non segna automaticamente l’argomento come padroneggiato o l’esame come completato.</p>
      <div class="reader-nav">${btn(active.returnTo?'Torna all’agenda':'Prepara un’altra missione','lab-finish','','btn primary')}${active.results.some(result=>result.result!=='ok')?btn('Recupera gli errori','lab-retry'):''}${link('#/learn/'+active.subjectId,'Torna alle spiegazioni')}</div></section>`);
    const item=active.items[active.index],rubric=LAB_RUBRICS[item.kind];
    const feedback=active.phase==='feedback';
    const methodOptions=item.kind==='method'?(item.methods.length?`<fieldset class="lab-methods"><legend>Quale metodo useresti?</legend><div class="reader-nav">${item.methods.map(method=>btn(esc(method),'lab-method',`data-value="${esc(method)}" aria-pressed="${active.method===method}"`)).join('')}</div></fieldset>`:
      `<div class="field"><label for="lab-method-answer">Quale procedimento useresti?</label><input id="lab-method-answer" data-lab-field="method" maxlength="300" value="${esc(active.method)}"></div>`):'';
    const field=(name,label,value)=>`<div class="field"><label for="lab-${name}">${label}</label><textarea id="lab-${name}" data-lab-field="${name}" rows="4" maxlength="3000">${esc(value)}</textarea><small>Puoi rispondere a voce. Le bozze si salvano uscendo dal campo o passando al confronto.</small></div>`;
    let body;
    if(feedback){
      const matches=item.kind==='rebuild' && active.order.every((value,index)=>value===index);
      body=`<h2>Confronta il ragionamento</h2>
        ${active.method?`<p><strong>Il metodo che hai proposto:</strong> ${esc(active.method)}</p>`:''}
        ${active.answer?`<h3>La tua risposta</h3><p class="verification-answer">${esc(active.answer)}</p>`:''}
        ${active.followup?`<h3>Il tuo approfondimento</h3><p class="verification-answer">${esc(active.followup)}</p>`:''}
        ${item.kind==='rebuild'?`<h3>Il tuo ordine</h3><ol>${active.order.map(index=>`<li>${esc(item.parts[index])}</li>`).join('')}</ol><p>${matches?'L’ordine coincide con quello del testo di riferimento.':'L’ordine differisce dal testo di riferimento. Un ordine alternativo può essere sensato: spiega i collegamenti prima di autovalutarti.'}</p>`:''}
        <h3 id="lab-feedback" tabindex="-1">${item.kind==='error'?'Correzione di riferimento':'Risposta di riferimento'}</h3>
        ${item.method?`<p><strong>Metodo di riferimento:</strong> ${esc(item.method)}</p>`:''}<div class="rich">${rich(item.answer)}</div>
        ${item.explanation?`<h3>Perché l’affermazione è sbagliata</h3>${rich(item.explanation)}`:''}
        ${item.example?`<details class="detail-section"><summary>Esempio dal materiale</summary>${rich(item.example)}</details>`:''}
        ${item.connections?.length?`<details class="detail-section"><summary>Collegamenti di riferimento</summary>${item.connections.map(rich).join('')}</details>`:''}
        <fieldset class="guided-checklist"><legend>Confronta ciò che avevi risposto</legend>${rubric.map((criterion,index)=>`<label class="completion-check"><input type="checkbox" data-lab-check="${index}" ${active.checks.includes(index)?'checked':''}><span>${esc(criterion)}</span></label>`).join('')}</fieldset>
        <div class="reader-nav">${Object.entries(results).map(([value,label])=>btn(label,'lab-rate',`data-value="${value}" ${value==='ok'&&!rubric.every((_,index)=>active.checks.includes(index))?'disabled':''}`,value==='ok'?'btn primary':'btn outline')).join('')}</div>`;
    }else if(active.phase==='followup')body=`<h2>${esc(item.prompt)}</h2>${active.answer?`<h3>La tua prima risposta</h3><p class="verification-answer">${esc(active.answer)}</p>`:''}
      <h3 id="lab-followup" tabindex="-1">Una domanda in più</h3><p>${item.connections.length?'Spiega un collegamento pertinente con un altro concetto e motiva il nesso.':item.example?'Fai un esempio concreto e spiega come illustra il concetto.':'Riformula il concetto con parole tue e spiega il significato dei termini principali.'}</p>
      ${field('followup','La tua risposta aggiuntiva',active.followup)}${btn('Confronta con il materiale','lab-reveal','','btn primary')}`;
    else body=`${item.kind==='error'?`<h2>Individua l’errore e correggilo</h2><p class="badge warning">Affermazione volutamente errata</p><blockquote class="lab-wrong">${esc(item.statement)}</blockquote><p>Che cosa non torna? Scrivi o spiega a voce una versione corretta e il motivo.</p>`:
      `<h2>${esc(item.prompt)}</h2>`}
      ${methodOptions}
      ${item.kind==='rebuild'?`<p>Riordina i punti della risposta, poi spiega perché li colleghi in questo modo. I pulsanti permettono di spostarli anche da tastiera.</p><ol class="lab-order">${active.order.map((part,index)=>`<li tabindex="-1" data-lab-part="${part}"><span>${esc(item.parts[part])}</span><div>${btn('↑','lab-move',`data-index="${index}" data-direction="-1" aria-label="Sposta il punto ${index+1} verso l’alto" ${index===0?'disabled':''}`,'btn outline small')}${btn('↓','lab-move',`data-index="${index}" data-direction="1" aria-label="Sposta il punto ${index+1} verso il basso" ${index===active.order.length-1?'disabled':''}`,'btn outline small')}</div></li>`).join('')}</ol>`:''}
      ${field('answer',item.kind==='method'?'Motiva la scelta, svolgi il caso e interpreta il risultato':item.kind==='rebuild'?'Spiega i collegamenti e l’ordine scelto':'La tua risposta',active.answer)}
      ${btn(item.kind==='oral'?'Passa alla domanda successiva':'Confronta con il materiale','lab-reveal','','btn primary')}`;
    const chapterPath='#/subject/'+item.subjectId+'/chapter/'+item.chapterId;
    const manual=subjectManual(item.subjectId);
    return page(`<div class="guided-session-heading"><div><p class="mini-label">${LAB_KINDS[item.kind]} · ${esc(catalog.subjects.find(subject=>subject.id===item.subjectId)?.name)}</p><h1 class="page-title">Attività ${active.index+1}/${active.items.length}</h1></div><span class="badge">${active.aided?'Materiale consultato':'Prova prima senza aiuti'}</span></div>
      <section class="panel guided-activity">${body}<div class="guided-source">${item.reference?`<p>${esc(item.reference)}</p>`:''}${item.page?`<p>Fonte: manuale della materia · pagina PDF ${item.page}</p>`:''}
        ${btn('Consulta il materiale','lab-source',`data-path="${esc(chapterPath+'/read')}"`,'btn outline small')}
        ${feedback&&manual&&item.page?`<a class="btn outline small" href="${esc(manual+'#page='+item.page)}" target="_blank" rel="noopener">Apri la pagina PDF</a>`:''}</div></section>`);
  }

  async function handleAction(action,attributes={}) {
    if(busy)return;
    busy=true;
    const origin=window.location.hash;
    let movedPart;
    try{
      await pending.catch(()=>{});
      let saved=data();
      if(action==='lab-start'){
        if(saved.active && saved.active.phase!=='done')throw new Error('Riprendi o termina la missione in corso');
        saved.active=startLab(planLab(getCatalog(),getSettings(),attributes.subject,format));
        await persist(saved);
        window.location.hash='#/lab/session';
      }else if(action==='lab-reveal')await persist(revealLab(saved));
      else if(action==='lab-rate')await persist(rateLab(saved,attributes.value));
      else if(action==='lab-move'){
        movedPart=saved.active?.order[Number(attributes.index)];
        await persist(moveLabPart(saved,Number(attributes.index),Number(attributes.direction)));
      }
      else if(action==='lab-method'){
        const item=saved.active?.items[saved.active.index];
        if(saved.active?.phase!=='challenge' || item?.kind!=='method' || !item.methods.includes(attributes.value))return;
        saved.active.method=attributes.value;await persist(saved);
      }else if(action==='lab-source'){
        if(saved.active && ['challenge','followup'].includes(saved.active.phase)){
          saved.active.aided=true;await persist(saved);
        }
        if(attributes.path?.startsWith('#/subject/'))window.location.hash=attributes.path;
      }else if(action==='lab-stop'){
        await persist(stopLab(saved));window.location.hash='#/lab/session';
      }else if(action==='lab-finish' || action==='lab-retry'){
        if(saved.active?.phase!=='done')return;
        const subjectId=saved.active.subjectId;
        const destination=saved.active.returnTo || '#/lab/'+subjectId;
        saved.active=null;await persist(saved);
        format=action==='lab-retry'?'retry':'mixed';
        window.location.hash=action==='lab-retry'?'#/lab/'+subjectId:destination;
      }
      render();
      if(window.location.hash===origin && !['lab-method','lab-move'].includes(action))window.scrollTo(0,0);
      if(action==='lab-reveal')(document.getElementById('lab-feedback') || document.getElementById('lab-followup'))?.focus();
      if(action==='lab-move')document.querySelector(`[data-lab-part="${movedPart}"]`)?.focus({preventScroll:true});
      if(action==='lab-method')document.querySelector('[data-action="lab-method"][aria-pressed="true"]')?.focus({preventScroll:true});
    }catch(error){toast('Missione non salvata: '+error.message,'error');}
    finally{busy=false;}
  }

  function handleInput(target) {
    if(!target.dataset.labField)return false;
    const active=data().active,name=target.dataset.labField;
    if(!active || !['challenge','followup'].includes(active.phase) || !['answer','followup','method'].includes(name))return true;
    const key=token(active);
    draft={token:key,fields:{...(draft?.token===key?draft.fields:{}),[name]:target.value.slice(0,name==='method'?300:3000)}};
    return true;
  }

  async function handleChange(target) {
    if(target.hasAttribute('data-lab-format')){format=target.value;render();return;}
    if(target.dataset.labField){
      handleInput(target);
      try{await persist(data());}catch(error){toast('Bozza non salvata: '+error.message,'error');}
      return;
    }
    if(target.hasAttribute('data-lab-check')){
      if(data().active?.phase!=='feedback'||busy)return;
      const index=Number(target.dataset.labCheck),checked=target.checked,key=token(data().active);
      try{
        await persist(saved=>{
          if(token(saved.active)!==key)return saved;
          saved.active.checks=saved.active.checks.filter(value=>value!==index);
          if(checked)saved.active.checks.push(index);
          return saved;
        });
        const scroll=window.scrollY;render();
        document.querySelector(`[data-lab-check="${index}"]`)?.focus({preventScroll:true});
        window.scrollTo(0,scroll);
      }catch(error){toast('Confronto non salvato: '+error.message,'error');}
    }
  }
  async function startReviews(tasks){
    if(busy)return false;
    busy=true;
    try{
      await pending.catch(()=>{});
      const saved=data();
      if(saved.active&&saved.active.phase!=='done'){
        window.location.hash='#/lab/session';render();toast('Riprendi prima la missione in corso.');return false;
      }
      const subjectId=tasks[0]?.subjectId,today=localDay();
      const pool=new Map(labPool(getCatalog(),getSettings(),subjectId).map(item=>[item.id,item]));
      const eligible=tasks.filter(task=>task.source==='lab'&&task.subjectId===subjectId
        && saved.attempts[task.id]?.dueOn<=today&&pool.has(task.id));
      const items=[...new Set(eligible.map(task=>task.id))].slice(0,3).map(id=>pool.get(id));
      if(!items.length)throw new Error('Non ci sono missioni in scadenza per questa selezione');
      saved.active=startLab({subjectId,format:'mixed',items});saved.active.returnTo='#/reviews';
      await persist(saved);window.location.hash='#/lab/session';render();window.scrollTo(0,0);
      return true;
    }finally{busy=false;}
  }
  return {renderOverview,renderSession,handleAction,handleInput,handleChange,startReviews};
}
