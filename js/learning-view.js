import {hasReader, loadReader, readerState} from './reader.js';
import {guidedData, recommendedSubject} from './guided.js';
import {labActivity} from './lab.js';
import {lessonSupport} from './lesson-support.js';
import {chapterManual} from './manuals.js';
import {CONCEPT_BATCH_SIZE,distinctExample} from './learning.js';
import {learningKey, learningProgress, learningUnits, learningState, learningStep, learningExamples,
  learningActivity, learningSummary, advanceLearning, LEARNING_PHASES} from './learning.js';

const phaseNames=['Orientati','Leggi','Comprendi','Segui gli esempi','Fissa con aiuto','Ricomponi il quadro'];

export function createLearning({getCatalog,getSettings,put,layout,esc,rich,btn,link,readerBlock,render,toast}) {
  let context=null;
  let busy=false;
  const watching=new Set();
  const chapterPath=chapter=>'#/learn/'+chapter.subjectId+'/'+chapter.id;
  const unitPath=(chapter,unit)=>chapterPath(chapter)+'/'+encodeURIComponent(unit.unitId);
  const watch=chapter=>{
    if(watching.has(chapter.id))return;
    watching.add(chapter.id);
    loadReader(chapter.id)?.finally(()=>{
      watching.delete(chapter.id);
      if(window.location.hash.startsWith(chapterPath(chapter)))render();
    });
  };
  function renderOverview(subjectId) {
    const catalog=getCatalog(), progress=learningProgress(getSettings());
    const selected=catalog.subjects.some(s=>s.id===subjectId)?subjectId:recommendedSubject(catalog,guidedData(getSettings()),{...progress,...labActivity(getSettings())});
    const chapters=catalog.chapters.filter(ch=>ch.subjectId===selected);
    const done=chapter=>{
      const saved=progress[chapter.id];
      return saved?.unitIds?.length && saved.unitIds.every(id=>saved.units[id]?.completedAt);
    };
    const next=chapters.find(ch=>!done(ch));
    return layout(`<div class="eyebrow">PRIMA COMPRENDI, POI RIPASSA</div><h1 class="page-title">Impara da zero</h1>
      <p class="page-subtitle">Un percorso per sezioni: spiegazioni e materiali prima delle domande. Procedi con i tuoi tempi e riprendi da dove eri rimasto.</p>
      <nav class="reader-nav" aria-label="Scegli la materia">${catalog.subjects.map(s=>link('#/learn/'+s.id,esc(s.name),s.id===selected?'btn primary':'btn outline')).join('')}</nav>
      <section class="panel manual-welcome"><h2>Studia con il manuale</h2><p>Segui le sezioni del testo originale e affianca alla lettura tabelle, svolgimenti ed esempi esplorabili con aiuto.</p>${link('#/manual/'+selected,'Apri la lettura accompagnata','btn primary')}</section>
      <section class="panel learning-welcome"><h2>Costruisci le basi</h2><p>Leggi il manuale, scopri i concetti uno alla volta e segui gli esempi già svolti. Le attività di memorizzazione hanno aiuti visibili e non assegnano voti.</p>
        <p>Il percorso include ogni sezione disponibile, anche introduzioni e pagine illustrate. Gli argomenti non collegati alle sezioni vengono aggiunti usando le spiegazioni delle loro schede.</p>
        ${next?link(chapterPath(next),'Inizia o riprendi il prossimo capitolo','btn primary'): '<p>Hai affrontato tutte le sezioni caricate di questa materia. Puoi rileggerle o passare ai ripassi.</p>'}
      </section><div class="section-heading"><h2>Tutti i capitoli della materia</h2></div><div class="chapter-list">${chapters.map(ch=>{
        const saved=progress[ch.id], ids=saved?.unitIds || [], completed=ids.filter(id=>saved.units[id]?.completedAt).length;
        return `<div class="chapter-row"><div class="chapter-main"><h3>${esc(ch.title)}</h3><p>${ids.length?`${completed}/${ids.length} sezioni affrontate`:'Da iniziare'} · ${ch.topics.length} argomenti</p></div>${link(chapterPath(ch),saved?'Riprendi o rileggi':'Impara da zero','btn outline small')}</div>`;
      }).join('')}</div>`,'learning','Impara da zero');
  }

  function renderLesson(subjectId,chapterId,requested) {
    const chapter=getCatalog().chapters.find(ch=>ch.id===chapterId && ch.subjectId===subjectId);
    if(!chapter)return layout('<h1>Capitolo non trovato</h1>'+link('#/learn','Torna al percorso'),'learning','Impara da zero');
    const state=readerState(chapterId);
    const shell=content=>layout(`${link('#/learn/'+subjectId,'Tutti i capitoli','top-back')}<h1 class="page-title">${esc(chapter.title)}</h1>${content}`,'learning','Impara da zero');
    if(hasReader(chapter) && !state?.data){
      if(!state?.failed)watch(chapter);
      return shell(state?.failed?`<section class="panel"><p>Il materiale non si è caricato. Il punto raggiunto è conservato.</p>${btn('Riprova il caricamento','learning-retry',`data-chapter="${esc(chapter.id)}"`)} ${link('#/subject/'+subjectId+'/chapter/'+chapterId,'Apri il capitolo e il PDF')}</section>`:'<p role="status">Caricamento della lezione…</p>');
    }
    const reader=state?.data;
    const units=learningUnits(chapter,reader);
    if(!units.length)return shell('<p>Non sono ancora disponibili sezioni o spiegazioni per questo capitolo.</p>');
    let requestedId;
    try{requestedId=decodeURIComponent(requested || '');}catch{requestedId='';}
    const saved=learningState(getSettings(),chapter);
    const unit=units.find(entry=>entry.unitId===(requestedId || saved.currentUnitId)) || units[0];
    const step=learningStep(saved,unit), index=units.indexOf(unit), summary=learningSummary(saved,units);
    const chapters=getCatalog().chapters.filter(ch=>ch.subjectId===subjectId);
    const nextChapter=chapters[chapters.indexOf(chapter)+1];
    context={chapter,unit,units};
    const card=unit.cards[step.conceptIndex];
    const examples=learningExamples(unit,step.examplesInline), activity=learningActivity(unit);
    const support=lessonSupport(chapterId,unit.unitId);
    const manual=chapterManual(chapter);
    const page=unit.pages?.[0] || Number(unit.id.match(/^p-(\d+)$/)?.[1]) || Number(unit.cards[0]?.reference?.match(/\bpagin[ae] PDF\s+(\d+)/i)?.[1]) || manual?.first;
    const source=manual?`<a href="${esc(manual.url.replace(/#page=\d+$/,'#page='+page))}" class="text-link" target="_blank" rel="noopener">Consulta il manuale · pagina ${page} (nuova scheda)</a>`:'';
    const objectives=[...new Set(unit.cards.map(card=>card.question))].slice(0,3);
    const relations=(reader?.relations || []).filter(edge=>edge.from===unit.id || edge.to===unit.id);
    const concept=(card,showExample=true)=>`<h3>${esc(card.topicTitle || unit.title)}</h3><div class="rich">${rich(card.answer)}</div>
      ${card.detail?(step.examplesInline?`<div class="rich learning-explanation">${rich(card.detail)}</div>`:`<details class="detail-section"><summary>Spiegazione estesa</summary><div class="rich">${rich(card.detail)}</div></details>`):''}
      ${showExample&&step.examplesInline&&distinctExample(card)?`<section class="learning-example"><h4>Un esempio per capire</h4><div class="rich">${rich(card.example)}</div></section>`:''}
      ${card.formulas?.map(f=>`<div class="math-block">\\[${esc(f.latex)}\\]</div>${rich(f.meaning || '')}`).join('') || ''}
      ${card.connections?.length?`<details class="detail-section"><summary>Collegamenti</summary>${card.connections.map(rich).join('')}</details>`:''}
      ${card.mistakes?`<details class="detail-section"><summary>A cosa prestare attenzione</summary>${rich(card.mistakes)}</details>`:''}
      ${card.reference?`<p class="mini-label">${esc(card.reference)}</p>`:''}`;
    let content='';
    if(step.phase==='orient')content=`<h2>${esc(unit.title)}</h2><p>Qui studierai ${esc(unit.concept || unit.title)} nel contesto di ${esc(chapter.title)}.</p>
      ${support?`<section class="learning-aid"><h3>Da dove partire</h3><p>${esc(support.prerequisite)}</p><h3>Alla fine saprai</h3><ul>${support.goals.map(goal=>`<li>${esc(goal)}</li>`).join('')}</ul></section>`:''}
      ${!support&&objectives.length?`<section class="learning-aid"><h3>Le domande che imparerai a spiegare</h3><p>Sono una guida alla lettura: non devi rispondere adesso.</p><ul>${objectives.map(question=>`<li>${esc(question)}</li>`).join('')}</ul></section>`:''}
      ${unit.cards.length>CONCEPT_BATCH_SIZE?`<p>Affronterai ${unit.cards.length} concetti uno alla volta, con una pausa di ricomposizione ogni ${CONCEPT_BATCH_SIZE}. Puoi interromperti e riprendere dal punto salvato.</p>`:''}
      ${unit.topics?.length?`<h3>I concetti che incontrerai</h3><ul>${unit.topics.map(id=>chapter.topics.find(t=>t.id===id)).filter(Boolean).map(t=>`<li>${esc(t.title)}</li>`).join('')}</ul>`:''}
      ${index?`<details class="detail-section"><summary>Riprendi il filo dalla sezione precedente</summary><p>${esc(units[index-1].title)}</p>${link(unitPath(chapter,units[index-1]),'Rileggi la sezione precedente')}</details>`:'<p>È il primo blocco del capitolo. Non devi rispondere a domande per cominciare.</p>'}
      <p>Prima leggerai, poi vedrai spiegazioni ed esempi. Alla fine potrai fissare i termini con il testo di aiuto a disposizione.</p>`;
    else if(step.phase==='read')content=`<h2>${esc(unit.title)}</h2><p class="mini-label">Leggi con calma. Puoi tornare su questo materiale in qualsiasi momento.</p><div class="reader-article learning-material">${unit.blocks.map(readerBlock).join('')}</div>`;
    else if(step.phase==='concept' && step.checkpoint)content=`<section class="learning-checkpoint"><h2>Fermati e ricomponi il blocco</h2><p>Hai incontrato ${step.conceptIndex+1} concetti su ${unit.cards.length}. Prova a riassumere questi ultimi punti con parole tue; puoi aprire le spiegazioni e continuare senza valutazioni.</p>${unit.cards.slice(Math.max(0,step.conceptIndex+1-CONCEPT_BATCH_SIZE),step.conceptIndex+1).map(card=>`<details class="detail-section"><summary>${esc(card.question)}</summary><div class="rich">${rich(card.answer)}</div></details>`).join('')}<p>Se vuoi fermarti, torna al piano: questa pausa rimane salvata.</p>${link('#/plan','Pausa e torna al piano','btn outline')}</section>`;
    else if(step.phase==='concept' && card)content=`<p class="mini-label">Concetto ${step.conceptIndex+1}/${unit.cards.length}</p>${concept(card)}<p>Segui il significato dei termini e i legami con ciò che hai appena letto. Non è richiesta una risposta.</p>`;
    else if(step.phase==='example')content=`<h2>Esempi spiegati, un passaggio alla volta</h2>${examples.slice(0,step.exampleIndex+1).map((example,i)=>`<section class="learning-example"><p class="mini-label">Passaggio ${i+1}/${examples.length} · ${esc(example.label)}</p>${readerBlock(example.block)}</section>`).join('')}`;
    else if(step.phase==='practice')content=`<h2>Fissa il concetto con aiuto</h2><p>Un piccolo completamento per familiarizzare con i termini. Puoi rileggere, riprovare o proseguire: non è una verifica.</p>
      ${activity?`<p class="learning-cloze">${esc(activity.before)}<strong class="learning-gap">${step.correct?esc(activity.answer):' […] '}</strong>${esc(activity.after)}</p>
        <div class="reader-nav">${activity.choices.map(word=>btn(esc(word),'learning-choose',`data-choice="${esc(word)}" aria-pressed="${step.choice===word}"`)).join('')}</div>
        ${btn(step.showAid?'Nascondi l’aiuto':'Mostra l’aiuto','learning-aid',`aria-expanded="${step.showAid}"`)}
        ${step.showAid?`<div class="learning-aid"><strong>Il testo di aiuto</strong>${rich(activity.text)}</div>`:''}
        ${step.choice?`<p role="status">${step.correct?'Esatto. La parola completa la spiegazione del materiale.':'Rileggiamo insieme: la parola è «'+esc(activity.answer)+'». Puoi selezionarla e ricomporre la frase.'}</p>`:''}`:'<p>Osserva la pagina e ripercorri i suoi punti con il testo visibile.</p>'+unit.blocks.map(readerBlock).join('')}`;
    else if(step.phase==='recap')content=`<h2>Ricomponi il quadro</h2><p>Questa scheda raccoglie ciò che hai incontrato. “Affrontata” indica il primo studio; il richiamo dalla memoria sarà verificato separatamente nei ripassi.</p>
      ${unit.cards.map(c=>`<details class="detail-section"><summary>${esc(c.question)}</summary>${concept(c,false)}${distinctExample(c)?`<h4>Esempio</h4>${rich(c.example)}`:''}</details>`).join('')}
      <details class="detail-section" ${!unit.cards.length?'open':''}><summary>Rileggi la sezione completa</summary>${unit.blocks.map(readerBlock).join('')}</details>
      ${relations.length?`<h3>Collegamenti della sezione</h3><ul>${relations.map(edge=>{
        const from=units.find(u=>u.id===edge.from),to=units.find(u=>u.id===edge.to);
        return `<li>${esc(edge.fromLabel || from?.concept || from?.title || '')} → ${esc(edge.relation)} → ${esc(edge.toLabel || to?.concept || to?.title || '')}</li>`;
      }).join('')}</ul>`:''}`;
    return shell(`<p class="page-subtitle">${summary.completed}/${summary.total} sezioni affrontate · Sezione ${index+1}/${units.length}</p>
      ${summary.completed===summary.total?`<div class="note"><div><p>Hai affrontato tutte le sezioni di questo capitolo. Il percorso resta disponibile per rileggere.</p>${nextChapter?link(chapterPath(nextChapter),'Impara il capitolo successivo','btn primary small'):link('#/learn/'+subjectId,'Torna al programma','btn outline small')}</div></div>`:''}
      <div class="reader-layout"><details class="panel reader-index"><summary>Tutte le sezioni del capitolo</summary><nav aria-label="Indice delle lezioni"><ul>${units.map(u=>`<li>${link(unitPath(chapter,u),(saved.units[u.unitId]?.completedAt?'✓ ':'')+esc(u.title),u===unit?'text-link learning-current':'text-link')}</li>`).join('')}</ul></nav></details>
      <article class="panel learning-lesson"><ol class="learning-phases" aria-label="Passaggi della lezione">${LEARNING_PHASES.filter(phase=>phase!=='example'||examples.length).map(phase=>`<li ${phase===step.phase?'aria-current="step"':''}>${phase==='concept'&&step.examplesInline?'Concetti ed esempi':phaseNames[LEARNING_PHASES.indexOf(phase)]}</li>`).join('')}</ol><div class="learning-content" tabindex="-1">${content}</div>
        <div class="reader-nav learning-navigation">${step.phase!=='orient'?btn('Indietro','learning-back'):''}
        ${step.phase==='recap'?btn(step.completedAt?'Sezione affrontata: continua':'Segna la sezione come affrontata e continua','learning-finish',summary.completed===summary.total?'disabled':'','btn primary'):btn(step.phase==='orient'?'Comincia dalla spiegazione':step.phase==='concept'?'Ho letto: continua':step.phase==='example' && step.exampleIndex+1<examples.length?'Mostra il passaggio successivo':step.phase==='practice'?'Vai al riepilogo':'Continua','learning-next','','btn primary')}</div>
        <p class="mini-label">Il punto si salva ad ogni passaggio, solo in questo browser.</p>${source}
        ${step.phase==='recap'?link('#/today','Ripassi e messa alla prova (facoltativi)','text-link'):''}
      </article></div>`);
  }

  async function handleAction(action,attributes={}) {
    if(busy)return;
    busy=true;
    const origin=window.location.hash;
    try{
      if(action==='learning-retry'){
        await loadReader(attributes.chapter,{retry:true});render();return;
      }
      if(!context)return;
      const {chapter,unit,units}=context;
      const state=learningState(getSettings(),chapter);
      const next=advanceLearning(state,unit,units,action.replace('learning-',''),attributes.choice);
      await put('settings',{key:learningKey(chapter.id),value:next});
      getSettings()[learningKey(chapter.id)]=next;
      if(window.location.hash===origin && action==='learning-finish' && next.currentUnitId!==unit.unitId){
        window.location.hash=unitPath(chapter,units.find(u=>u.unitId===next.currentUnitId));
      }
      render(window.location.hash===origin&&!['learning-choose','learning-aid'].includes(action)?{readingTarget:next.units[unit.unitId]?.phase==='example'&&state.units[unit.unitId]?.phase==='example'?'.learning-example:last-child':'.learning-content'}:undefined);
    }catch(error){toast('Lezione non salvata: '+error.message,'error');}
    finally{busy=false;}
  }
  function getStudyContext(){
    if(!context)return null;
    const state=learningState(getSettings(),context.chapter);
    return {subjectId:context.chapter.subjectId,chapterId:context.chapter.id,unitId:context.unit.unitId,
      kind:learningStep(state,context.unit).completedAt?'review':'learning'};
  }
  return {renderOverview,renderLesson,handleAction,getStudyContext};
}
