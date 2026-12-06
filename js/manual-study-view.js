import {hasReader,loadReader,readerState} from './reader.js';
import {chapterManual} from './manuals.js';
import {learningProgress,learningUnits,unitWorkload} from './learning.js';
import {manualKey,manualState,manualStep,manualActivities,manualPractice,advanceManual,MANUAL_PHASES} from './manual-study.js';
import {simulationValues,simulationResult} from './manual-activities.js';

const number=(n,digits=2)=>n.toLocaleString('it-IT',{maximumFractionDigits:digits});
const money=n=>number(n)+' €';
const labels=['Leggi il manuale','Esplora con aiuto','Ricomponi','Concludi la sezione'];

export function createManualStudy({getCatalog,getSettings,getLocation=()=>window.location.hash,setLocation=hash=>{window.location.hash=hash;},put,layout,esc,rich,btn,link,readerBlock,render,toast}){
  let context=null,pending=Promise.resolve(),busy=false;
  const watching=new Set();
  const path=(chapter,section)=>'#/manual/'+chapter.subjectId+'/'+chapter.id+(section?'/'+encodeURIComponent(section.id):'');
  function watch(chapter,retry=false){
    if(watching.has(chapter.id))return;
    watching.add(chapter.id);
    loadReader(chapter.id,{retry})?.finally(()=>{
      watching.delete(chapter.id);
      const [,mode,subject,id]=getLocation().split('/');
      if(mode==='manual'&&(id===chapter.id||!id&&(!subject||subject===chapter.subjectId)))render();
    });
  }
  function renderOverview(subjectId){
    context=null;
    const catalog=getCatalog(),selected=catalog.subjects.find(subject=>subject.id===subjectId) || catalog.subjects[0],chapters=catalog.chapters.filter(ch=>ch.subjectId===selected.id&&!ch.local),progress=learningProgress(getSettings());
    const next=chapters.find(chapter=>readerState(chapter.id)?.data?.sections.some(section=>!progress[chapter.id]?.units?.['section:'+section.id]?.completedAt)) || chapters[0];
    const cards=chapters.map(chapter=>{
      const reader=readerState(chapter.id),sections=reader?.data?.sections;
      if(!reader)watch(chapter);
      const completed=sections?.filter(section=>progress[chapter.id]?.units?.['section:'+section.id]?.completedAt).length || 0;
      return `<article class="chapter-row"><div class="chapter-main"><h3>${esc(chapter.title)}</h3><p>${sections?completed+'/'+sections.length+' sezioni affrontate':'Caricamento delle sezioni…'}</p>${reader?.failed?'<p>Il testo non si è caricato: puoi riprovare aprendo il capitolo.</p>':''}</div>${link(path(chapter),'Studia dal manuale','btn primary small')}</article>`;
    }).join('');
    return layout(`<div class="eyebrow">${esc(selected.name)}</div><h1 class="page-title">Studia con il manuale</h1><p class="page-subtitle">Il manuale è la fonte: leggilo per sezioni, esplora i suoi esempi e ricomponi i passaggi con aiuto. Tutti i capitoli restano nel percorso.</p><nav class="reader-nav" aria-label="Scegli la materia">${catalog.subjects.map(subject=>link("#/manual/"+subject.id,esc(subject.name),subject.id===selected.id?"btn primary":"btn outline")).join('')}</nav><section class="panel manual-welcome"><h2>Una lettura accompagnata</h2><p>Il testo resta consultabile accanto alle attività. Le tabelle e gli svolgimenti usano i dati della sezione; negli esempi esplorabili puoi modificare alcuni valori, sempre distinguendo il caso originale dalle varianti.</p><p>Concludere una sezione registra il primo studio. La conoscenza autonoma si verifica nei ripassi.</p>${next?link(path(next),'Inizia o riprendi il percorso','btn primary'):''}</section><div class="section-heading"><h2>${chapters.length} capitoli, nell’ordine del manuale</h2></div><div class="chapter-list">${cards}</div>`,'manual','Studio dal manuale');
  }
  function sourceURL(chapter,section){
    const manual=chapterManual(chapter);if(!manual)return null;
    return manual.url.replace(/#page=\d+$/,'#page='+(section.pages?.[0] || manual.first));
  }
  function resultHTML(simulation,values){
    const p=simulationValues(simulation,values),r=simulationResult(simulation,p);
    const changed=simulation.parameters.some(parameter=>p[parameter.id]!==parameter.value);
    let result='';
    if(simulation.id==='efficiency')result=`<dl class="manual-results"><div><dt>Raggiungimento dell’obiettivo</dt><dd>${number(r.efficacy)}%</dd><p>${p.output} / 20 × 100</p></div><div><dt>Produttività effettiva</dt><dd>${number(r.productivity,3)} funzionalità/ora</dd><p>${p.output} / ${p.hours}, contro ${number(r.plannedProductivity,3)} previste</p></div></dl>`;
    if(simulation.id==='depreciation')result=`<dl class="manual-results"><div><dt>Costo ammortizzabile</dt><dd>${money(r.amount)}</dd><p>${money(p.cost)} − ${money(p.residual)}</p></div><div><dt>Quota annua costante</dt><dd>${money(r.annual)}</dd><p>${money(r.amount)} / ${p.years} anni</p></div></dl><div class="reader-table"><table><caption>Distribuzione del consumo di utilità</caption><thead><tr><th>Anno</th><th>Quota</th><th>Valore netto finale</th></tr></thead><tbody>${r.schedule.map(row=>`<tr><th scope="row">${row.year}</th><td>${money(row.annual)}</td><td>${money(row.net)}</td></tr>`).join('')}</tbody></table></div>`;
    if(simulation.id==='job-margin')result=`<dl class="manual-results"><div><dt>Costo attribuito alla commessa</dt><dd>${money(r.cost)}</dd><p>45.000 + 25.000 + ${number(p.indirect)}</p></div><div><dt>Margine nel perimetro considerato</dt><dd>${money(r.margin)}</dd><p>${money(p.revenue)} − ${money(r.cost)} · ${number(r.percent)}% dei ricavi</p></div></dl>`;
    if(simulation.id==='market-share')result=`<dl class="manual-results"><div><dt>Quota di mercato</dt><dd>${number(r.marketShare)}%</dd><p>${p.brand} / 900 × 100</p></div><div><dt>PS × SOW × HUI</dt><dd>${number(r.ps*100)}% × ${number(r.sow*100)}% × ${number(r.hui,4)}</dd><p>Prodotto: ${number(r.ps*r.sow*r.hui*100)}% · HUI può superare 1.</p></div></dl>`;
    return `<p class="badge">${changed?'Variante didattica: dati modificati':'Dati dell’esempio del manuale'}</p>${result}<p>${esc(simulation.explanation)}</p>`;
  }
  function explore(activity,step){
    if(activity.kind==='page'){
      const {top,bottom}=activity.crop,url=new URL('../content/readers/'+encodeURIComponent(activity.image),import.meta.url);
      return `<h3>${esc(activity.label)} · Leggi una parte alla volta</h3><p>Segui questo tratto della pagina originale. Individua i termini nuovi e il rapporto tra definizioni, esempi e condizioni. La pagina completa resta nella fonte.</p>${btn('Ingrandisci il passaggio','manual-zoom','aria-pressed="false" aria-controls="manual-crop-viewport"','btn outline small')}<div id="manual-crop-viewport" class="manual-crop-scroll" tabindex="0" role="region" aria-label="Passaggio del manuale ingrandibile"><div class="manual-page-crop" style="aspect-ratio:${activity.ratio/(bottom-top)}"><img src="${esc(url.href)}" alt="${esc(activity.alt)} Ritaglio per la lettura accompagnata." style="top:${-top/(bottom-top)*100}%" decoding="async"></div></div><p>Rileggi il passaggio indicando con parole tue che cosa aggiunge al precedente. Puoi usare gli altri passaggi in alto per continuare la lettura. Per ingrandire la pagina completa, torna alla fonte e usa il pulsante Ingrandisci pagina.</p>${step.activityIndex+1<context.activities.length?btn('Leggi il passaggio successivo','manual-activity','data-index="'+(step.activityIndex+1)+'"','btn primary'):''}`;
    }
    if(activity.kind==='simulation'){
      const simulation=activity.simulation,values=simulationValues(simulation,step.simulations?.[activity.id]);
      return `<h3>${esc(simulation.title)}</h3><p>Osserva prima il caso del manuale. Poi modifica un dato e confronta i risultati.</p><p class="manual-assumptions">${esc(simulation.assumptions)}</p><div data-manual-simulation>${simulation.parameters.map(parameter=>`<div class="field manual-slider"><label for="manual-${parameter.id}">${esc(parameter.label)}: <output data-manual-output="${parameter.id}" for="manual-${parameter.id}">${number(values[parameter.id])}</output></label><input id="manual-${parameter.id}" type="range" min="${parameter.min}" max="${parameter.max}" step="${parameter.step}" value="${values[parameter.id]}" data-manual-param="${parameter.id}"></div>`).join('')}<div data-manual-results aria-live="polite">${resultHTML(simulation,values)}</div></div>${btn('Ripristina i dati del manuale','manual-reset','','btn outline small')}`;
    }
    if(activity.kind==='worked'){
      const shown=step.revealed[activity.id];
      return `<h3>${esc(activity.label)}</h3><p>${shown?'Segui lo svolgimento un passaggio alla volta.':'Leggi prima lo svolgimento completo del manuale. Poi, se ti aiuta, ripercorrilo un passaggio alla volta.'}</p>${activity.steps.slice(0,shown || activity.steps.length).map((block,index)=>`<section class="learning-example"><strong>Passaggio ${index+1}/${activity.steps.length}</strong>${readerBlock(block)}</section>`).join('')}${!shown?btn('Ripercorri un passaggio alla volta','manual-worked-start'):shown<activity.steps.length?btn('Mostra il passaggio successivo','manual-reveal'):'<p>Hai ricomposto tutti i passaggi dello svolgimento.</p>'}`;
    }
    if(activity.kind==='table'||activity.kind==='diagram'){
      const selected=step.choices[activity.id],chosen=activity.choices.find(choice=>choice.id===selected),correct=selected===activity.answer;
      return `<h3>${activity.transcription?'Collega i contenuti della pagina':activity.kind==='table'?'Leggi e collega le righe della tabella':'Collega le parti dello schema'}</h3><p>A quale voce del manuale corrisponde questo contenuto? Puoi tenere il testo aperto.</p><blockquote class="manual-quote">${esc(activity.prompt)}</blockquote><div class="guided-options">${activity.choices.map(choice=>btn(esc(choice.label),'manual-choose',`data-choice="${choice.id}" aria-pressed="${selected===choice.id}"`,'btn outline')).join('')}</div>${chosen?`<div class="learning-aid" role="status"><p>${correct?'Il collegamento corrisponde al manuale.':'Rileggiamo insieme il collegamento nel manuale.'}</p>${rich(activity.row.join(' — '))}<p>Questo è un aiuto alla lettura; non assegna una valutazione.</p></div>`:''}`;
    }
    return `<h3>Individua il punto centrale</h3><p>Rileggi il passaggio e distingui il concetto principale dalle sue condizioni o conseguenze. Puoi usare le parole del manuale mentre impari.</p>${activity.text?`<blockquote class="manual-quote">${esc(activity.text)}</blockquote>`:'<p>Osserva il materiale della sezione e descrivi i suoi elementi nell’ordine in cui compaiono.</p>'}<p>Prova a collegarlo al titolo della sezione: che cosa ti aiuta a capire?</p>`;
  }
  function renderLesson(chapterId,requested){
    context=null;
    const chapter=getCatalog().chapters.find(ch=>ch.id===chapterId&&!ch.local);
    const shell=html=>layout(`${link('#/manual/'+(chapter?.subjectId || ''),'Tutti i capitoli','top-back')}<div class="eyebrow">STUDIO DAL MANUALE</div><h1 class="page-title">${esc(chapter?.title || 'Manuale')}</h1>${html}`,'manual','Studio dal manuale');
    if(!chapter||!hasReader(chapter))return shell('<p>Capitolo non disponibile.</p>');
    const reader=readerState(chapterId);
    if(!reader?.data){if(!reader?.failed)watch(chapter);return shell(reader?.failed?`<p>Il testo non si è caricato. Il punto salvato è conservato.</p>${btn('Riprova','manual-retry',`data-chapter="${esc(chapter.id)}"`)}`:'<p role="status">Caricamento del manuale…</p>');}
    const sections=reader.data.sections,state=manualState(getSettings(),chapterId);
    let requestedId;try{requestedId=decodeURIComponent(requested || '');}catch{requestedId='';}
    const section=sections.find(s=>s.id===(requestedId || state.currentSectionId)) || sections[0];
    if(!section)return shell('<p>Il capitolo non contiene sezioni.</p>');
    const step=manualStep(state,section),activities=manualActivities(chapter,section),activity=activities[Math.min(step.activityIndex,activities.length-1)];
    context={chapter,sections,section,activity,activities};
    const learned=learningProgress(getSettings())[chapter.id]?.units || {};
    const completed=sections.filter(s=>learned['section:'+s.id]?.completedAt).length;
    const source=sourceURL(chapter,section),pages=section.pages?.join('–');
    const progress=`<p class="page-subtitle">${completed}/${sections.length} sezioni affrontate · Sezione ${sections.indexOf(section)+1}/${sections.length}</p>`;
    const sourceButton=btn('Rileggi il punto nel manuale','manual-source',`data-block="${activity.blockIndex}"`,'btn outline small');
    let body='';
    if(step.phase==='read')body=`<h2>Comincia dal manuale</h2>${section.sourceRole==='summary'?'<p>Questo riepilogo accompagna il capitolo. Le pagine complete del manuale sono nell’indice e nel PDF originale.</p>':''}<p>Leggi la sezione ${esc(section.title)}. Il testo completo è qui accanto o sopra, su mobile. Non devi rispondere a domande per iniziare.</p>${btn('Vai al testo della sezione','manual-source','data-block="0"','btn outline')}<p>Quando sei pronto, passa all’esplorazione accompagnata.</p>${btn('Ho letto: esplora con aiuto','manual-read','','btn primary')}`;
    else if(step.phase==='explore')body=`<p class="mini-label">Attività ${step.activityIndex+1}/${activities.length} della sezione</p>${activities.length>1?`<div class="reader-nav manual-activities">${activities.map((item,index)=>btn(item.kind==='page'?item.label:item.kind==='simulation'?'Esplora l’esempio':item.kind==='worked'?'Svolgimento '+(index+1):item.kind==='table'?'Tabella '+(index+1):'Schema '+(index+1),'manual-activity',`data-index="${index}" aria-pressed="${index===step.activityIndex}"`,'btn outline small')).join('')}</div>`:''}${explore(activity,step)}${sourceButton}`;
    else if(step.phase==='practice'){
      const task=manualPractice(activity),choice=step.practiceChoices[activity.id];
      const explanation=activity.kind==='simulation'?activity.simulation.question:activity.kind==='worked'?'Ripercorri lo svolgimento: quali dati usa ogni passaggio e a quale risultato conduce?':'Spiega con parole tue il collegamento che hai appena letto, tenendo il manuale a disposizione.';
      body=`<h2>Ricomponi con il testo vicino</h2>${task?`<section class="manual-completion"><p>${esc(task.prompt)}</p>${task.preceding?`<details class="detail-section" open><summary>I passaggi già svolti</summary>${task.preceding.map(readerBlock).join('')}</details>`:''}<div class="guided-options">${task.choices.map(option=>btn(esc(option.label.length>320?option.label.slice(0,320)+'…':option.label),'manual-practice-choose',`data-choice="${option.id}" aria-pressed="${choice===option.id}"`,'btn outline')).join('')}</div>${choice!==undefined?`<div class="learning-aid" role="status"><p>${choice===task.answer?'Il passaggio corrisponde al manuale.':'Confrontiamo il passaggio con lo svolgimento originale.'}</p>${task.sourceBlock?readerBlock(task.sourceBlock):rich(task.reference)}</div>`:''}</section>`:''}<p>${esc(explanation)}</p><p>Puoi farlo a voce o su un foglio. Non serve una risposta perfetta: confronta i termini e i passaggi con la fonte.</p><details class="learning-aid"><summary>Riapri il riferimento per confrontarti</summary>${activity.kind==='simulation'?rich(activity.simulation.explanation):activity.kind==='worked'?activity.steps.map(readerBlock).join(''):activity.row?rich(activity.row.join(' — ')):rich(activity.text || section.title)}</details>${sourceButton}<p class="mini-label">L’attività ha aiuti e non assegna voti. Il confronto della spiegazione libera resta affidato a te.</p>`;
    }else if(step.phase==='recap'){
      const nextChapter=getCatalog().chapters.filter(ch=>ch.subjectId===chapter.subjectId)[getCatalog().chapters.filter(ch=>ch.subjectId===chapter.subjectId).indexOf(chapter)+1];
      body=`<h2>Chiudi la sezione, conserva il riferimento</h2><p>Hai letto ${esc(section.title)} e hai avuto a disposizione esempi e aiuti collegati al testo. Se un punto è poco chiaro, torna alla fonte prima di continuare.</p><p>“Sezione affrontata” indica primo studio, non padronanza verificata. I ripassi restano separati.</p>${sourceButton}<div class="reader-nav">${btn(step.completedAt?'Continua nel manuale':'Ho studiato questa sezione: continua','manual-finish','','btn primary')}${link('#/reviews','Agenda dei ripassi','btn outline')}</div>${completed===sections.length&&nextChapter?link(path(nextChapter),'Apri il capitolo successivo','btn outline'):''}`;
    }
    const nav=step.phase==='read'?'':`<div class="reader-nav manual-navigation">${btn('Indietro','manual-back')}${step.phase!=='recap'?btn(step.phase==='explore'?'Passa alla ricomposizione':'Ho confrontato: continua','manual-next','','btn primary'):''}</div>`;
    return shell(`${progress}<nav class="reader-nav manual-toolbar" aria-label="Fonte e attività">${source?`<a class="btn outline" href="${esc(source)}" target="_blank" rel="noopener">PDF originale${section.pageReference==='chapter'?' · inizio capitolo':''}${pages?' · pp. '+pages:''} (nuova scheda)</a>`:''}${btn('Vai all’attività','manual-focus','','btn outline')}</nav><details class="panel manual-index"><summary>Indice completo del capitolo</summary><nav aria-label="Sezioni del manuale"><ol>${sections.map(s=>`<li>${link(path(chapter,s),(learned['section:'+s.id]?.completedAt?'✓ ':'')+(s.sourceRole==='summary'?'Riepilogo · ':'')+esc(s.title),'text-link')}${s===section?' <span class="mini-label">· sezione attuale</span>':''}</li>`).join('')}</ol></nav></details><div class="manual-study-layout"><section id="manual-source" class="panel manual-source" tabindex="-1" aria-label="Testo della sezione del manuale"><div class="manual-source-heading"><span class="badge">${section.sourceRole==='summary'?'Riepilogo tematico · confronta con il PDF':'Fonte principale · manuale'}</span><h2>${esc(section.title)}</h2>${pages?`<p class="mini-label">${section.pageReference==='chapter'?'Intervallo del capitolo (riferimento ampio)':'Pagine PDF'} ${pages}</p>`:''}</div><div class="manual-source-body">${section.blocks.map((block,index)=>`<div class="manual-source-block" data-manual-block="${index}">${readerBlock(block)}</div>`).join('')}</div></section><article id="manual-activity" class="panel manual-activity" tabindex="-1"><ol class="learning-phases" aria-label="Passaggi della lettura accompagnata">${MANUAL_PHASES.map((phase,index)=>`<li ${phase===step.phase?'aria-current="step"':''}>${labels[index]}</li>`).join('')}</ol><div class="manual-activity-content" tabindex="-1">${body}</div>${nav}<p class="mini-label">Il punto e le attività si salvano solo in questo browser.</p></article></div>`);
  }
  function persist(action,attributes={},snapshot=context){
    if(!snapshot)return Promise.resolve();
    pending=pending.catch(()=>{}).then(async()=>{
      const {chapter,sections,section}=snapshot;
      const unit=learningUnits(chapter,{sections}).find(unit=>unit.id===section.id);
      const next=advanceManual(manualState(getSettings(),chapter.id),chapter,sections,section,action,{...attributes,workUnits:unitWorkload(unit)});
      await put('settings',{key:manualKey(chapter.id),value:next});getSettings()[manualKey(chapter.id)]=next;
    });
    return pending;
  }
  function focus(id){const element=globalThis.document?.getElementById?.(id);element?.focus();element?.scrollIntoView({block:'start',behavior:'instant'});}
  async function handleAction(action,attributes={}){
    if(action==='manual-zoom'){
      const viewport=globalThis.document?.getElementById?.('manual-crop-viewport');
      if(!viewport)return;
      const enlarged=viewport.classList.toggle('is-enlarged'),button=globalThis.document?.querySelector?.('[data-action=manual-zoom]');
      button?.setAttribute('aria-pressed',String(enlarged));if(button)button.textContent=enlarged?'Adatta allo schermo':'Ingrandisci il passaggio';
      if(!enlarged)viewport.scrollLeft=0;return;
    }
    if(action==='manual-focus'){focus('manual-activity');return;}
    if(action==='manual-source'){
      const element=globalThis.document?.querySelector?.(`[data-manual-block="${Number(attributes.block)}"]`);
      globalThis.document?.querySelectorAll?.('.manual-source-highlight').forEach(el=>el.classList.remove('manual-source-highlight'));
      element?.classList.add('manual-source-highlight');focus('manual-source');element?.scrollIntoView({block:'center',behavior:'instant'});return;
    }
    if(action==='manual-retry'){const chapter=getCatalog().chapters.find(ch=>ch.id===attributes.chapter);if(chapter)watch(chapter,true);return;}
    if(busy||!context)return;busy=true;
    const origin=getLocation(),snapshot=context;
    try{
      if(action==='manual-reset')await persist('simulate',{values:{}},snapshot);
      else await persist(action.replace('manual-',''),attributes,snapshot);
      if(getLocation()!==origin)return;
      if(action==='manual-finish'){
        const next=manualState(getSettings(),snapshot.chapter.id).currentSectionId;
        if(next!==snapshot.section.id){setLocation(path(snapshot.chapter,{id:next}));render({readingTarget:'.manual-source-body'});return;}
      }
      const inline=['manual-choose','manual-practice-choose','manual-reveal','manual-reset','manual-worked-start'].includes(action);
      render(inline?undefined:{readingTarget:manualStep(manualState(getSettings(),snapshot.chapter.id),snapshot.section).phase==='read'?'.manual-source-body':'.manual-activity-content'});
    }catch(error){toast('Studio non salvato: '+error.message,'error');}
    finally{busy=false;}
  }
  function handleInput(target){
    const id=target.dataset.manualParam;if(!id||context?.activity.kind!=='simulation')return false;
    const snapshot=context,simulation=snapshot.activity.simulation,step=manualStep(manualState(getSettings(),snapshot.chapter.id),snapshot.section);
    const values=simulationValues(simulation,{...(snapshot.draft || step.simulations?.[snapshot.activity.id]),[id]:Number(target.value)});snapshot.draft=values;
    for(const parameter of simulation.parameters){
      const input=globalThis.document?.querySelector?.(`[data-manual-param="${parameter.id}"]`),output=globalThis.document?.querySelector?.(`[data-manual-output="${parameter.id}"]`);
      if(input)input.value=values[parameter.id];if(output)output.textContent=number(values[parameter.id]);
    }
    const result=globalThis.document?.querySelector?.('[data-manual-results]');if(result)result.innerHTML=resultHTML(simulation,values);
    persist('simulate',{values},snapshot).catch(error=>toast('Dati non salvati: '+error.message,'error'));
    return true;
  }
  function getStudyContext(){
    if(!context)return null;
    const completed=learningProgress(getSettings())[context.chapter.id]?.units?.['section:'+context.section.id]?.completedAt;
    return {subjectId:context.chapter.subjectId,chapterId:context.chapter.id,unitId:'section:'+context.section.id,kind:completed?'review':'learning'};
  }
  return {renderOverview,renderLesson,handleAction,handleInput,getStudyContext};
}
