// Run with a local server on :8000 and an isolated headless Chrome on :9333.
// Uses Node 22's built-in WebSocket; no project or browser dependencies.
import {mkdir,writeFile,readFile,readdir,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

const origin=process.env.REVIEW_ORIGIN || 'http://127.0.0.1:8000';
const debug=process.env.REVIEW_DEBUG || 'http://127.0.0.1:9333';
const directory=join(tmpdir(),'magistrale-visual-review');
await mkdir(directory,{recursive:true});
const target=await (await fetch(debug+'/json/new?about:blank',{method:'PUT'})).json();
const socket=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
let counter=0;
const pending=new Map(),errors=[];
socket.onmessage=event=>{
  const message=JSON.parse(event.data);
  if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text);
  if(message.id && pending.has(message.id)){
    const {resolve,reject,timer}=pending.get(message.id);pending.delete(message.id);clearTimeout(timer);
    if(message.error)reject(new Error(message.error.message));else resolve(message.result);
  }
};
const call=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++counter;
  const timer=setTimeout(()=>{pending.delete(id);reject(new Error('CDP timeout: '+method));},20000);
  pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));
});
const evaluate=async expression=>{
  const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
  if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result?.value;
};
const waitFor=async expression=>{
  for(let i=0;i<200;i++){
    if(await evaluate(expression))return;
    await new Promise(resolve=>setTimeout(resolve,80));
  }
  throw new Error('Condition timed out: '+expression);
};
const settle=()=>evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
function contrastAudit(){
  const parse=text=>{
    const values=text.match(/[\d.]+/g)?.map(Number);
    return values?{r:values[0],g:values[1],b:values[2],a:values[3]??1}:null;
  };
  const blend=(front,back)=>({r:front.r*front.a+back.r*(1-front.a),g:front.g*front.a+back.g*(1-front.a),b:front.b*front.a+back.b*(1-front.a),a:1});
  const luminance=color=>[color.r,color.g,color.b].map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
  const issues=[],seen=new Set(),dialog=document.querySelector('dialog[open]');
  for(const el of document.querySelectorAll('body *')){
    if(dialog&&!dialog.contains(el))continue;
    if(![...el.childNodes].some(node=>node.nodeType===3&&node.textContent.trim()) || !el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true,contentVisibilityAuto:true}) || el.closest(':disabled,script,style,.skip-link'))continue;
    const style=getComputedStyle(el),colour=parse(style.color);
    if(!colour)continue;
    const backgrounds=[];let gradient=false;
    for(let ancestor=el;ancestor;ancestor=ancestor.parentElement){
      const current=getComputedStyle(ancestor);
      if(current.backgroundImage!=='none'){gradient=true;break;}
      const background=parse(current.backgroundColor);
      if(background)backgrounds.push(background);
      if(background?.a===1)break;
    }
    if(gradient)continue;
    const background=backgrounds.reverse().reduce((back,front)=>blend(front,back),{r:255,g:255,b:255,a:1});
    const front=luminance(blend(colour,background)),back=luminance(background);
    const ratio=(Math.max(front,back)+.05)/(Math.min(front,back)+.05);
    const size=parseFloat(style.fontSize),threshold=size>=24 || size>=18.66&&parseInt(style.fontWeight)>=700?3:4.5;
    if(ratio+.02<threshold){
      const key=[el.className,style.color,style.fontSize,background.r,background.g,background.b].join('|');
      if(!seen.has(key)){seen.add(key);issues.push({text:el.textContent.trim().slice(0,70),className:String(el.className),ratio:Number(ratio.toFixed(2)),threshold,colour:style.color});}
    }
  }
  return issues.slice(0,20);
}
async function navigate(hash,width,height=844){
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<850});
  await call('Emulation.setTouchEmulationEnabled',{enabled:width<850});
  await call('Page.navigate',{url:origin+'/'+hash});
  await waitFor(`Boolean(document.querySelector('#page') && location.hash===${JSON.stringify(hash)})`);
  if(hash.split('/')[1]==='manual'&&hash.split('/').length>3)await waitFor("Boolean(document.querySelector('.manual-source-body'))");
  if(hash==='#/plan')await waitFor("Boolean(document.querySelector('.planning-stats'))");
  await settle();
}
async function tap(selector){
  await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw new Error('Missing target');el.scrollIntoView({block:'center',behavior:'instant'});})()`);
  await settle();
  const point=await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});const r=el.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;const hit=document.elementFromPoint(x,y);if(!hit||!el.contains(hit))throw new Error('Tap target is covered: '+${JSON.stringify(selector)});return {x,y,mobile:innerWidth<850};})()`);
  if(point.mobile){
    await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:point.x,y:point.y}]});
    await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }else{
    delete point.mobile;
    await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
    await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
  }
  await settle();
}
async function seedProgress(){
  await evaluate(`(async()=>{
    const [{put},{loadPublishedCatalog,combineCatalog},{learningUnits,learningKey},{GUIDED_KEY,makeGuidedPlan,startGuidedSession},{scoreReview}]=await Promise.all([
      import('./js/db.js'),import('./js/catalog.js'),import('./js/learning.js'),import('./js/guided.js'),import('./js/scheduler.js')]);
    const catalog=combineCatalog(await loadPublishedCatalog(),[]),learning={};
    const chapterIds=['cdg-c01','cdg-c02','mca-c00','cyber-c00','cyber-c01','si-c01'];
    for(const id of chapterIds){
      const chapter=catalog.chapters.find(ch=>ch.id===id);
      const reader=await (await fetch('./content/readers/'+id+'.json')).json();
      const units=learningUnits(chapter,reader);
      const state={subjectId:chapter.subjectId,currentUnitId:units[0].unitId,unitIds:units.map(u=>u.unitId),lastStudiedAt:new Date().toISOString(),units:Object.fromEntries(units.map(u=>[u.unitId,{phase:'read',conceptIndex:0,exampleIndex:0,completedAt:new Date().toISOString(),seenCards:u.cards.map(c=>c.id)}]))};
      learning[id]=state;await put('settings',{key:learningKey(id),value:state});
    }
    const card=catalog.cards.find(c=>c.chapterId==='cdg-c01');
    const prior=new Date(Date.now()-3*86400000);
    const review=scoreReview({id:card.id,subjectId:card.subjectId,chapterId:card.chapterId,topicId:card.topicId},1,prior);
    await put('reviews',review);
    const guided={cards:{[card.id]:review},exercises:{},sessions:[],completedSessions:0};
    guided.active=startGuidedSession(makeGuidedPlan(catalog,guided,'cdg',120,new Date(),learning));
    await put('settings',{key:GUIDED_KEY,value:guided});
  })()`);
  await call('Page.reload',{ignoreCache:true});
  await waitFor("Boolean(document.querySelector('#page'))");
}
async function seedMission(format){
  await evaluate(`(async()=>{
    const [{put,getAll},{loadPublishedCatalog,combineCatalog},{LAB_KEY,labData,planLab,startLab}]=await Promise.all([import('./js/db.js'),import('./js/catalog.js'),import('./js/lab.js')]);
    const catalog=combineCatalog(await loadPublishedCatalog(),[]);
    const settings=Object.fromEntries((await getAll('settings')).map(entry=>[entry.key,entry.value]));
    const data=labData(settings);data.active=startLab(planLab(catalog,settings,'cdg',${JSON.stringify(format)}));
    await put('settings',{key:LAB_KEY,value:data});
  })()`);
  await call('Page.reload',{ignoreCache:true});
  await waitFor("Boolean(document.querySelector('#page'))");
}
async function seedAgenda(){
  await evaluate(`(async()=>{
    const [{put,getAll},{loadPublishedCatalog,combineCatalog},{GUIDED_KEY,guidedData},{LAB_KEY,labData,labPool},{localDay,addCalendarDays}]=await Promise.all([
      import('./js/db.js'),import('./js/catalog.js'),import('./js/guided.js'),import('./js/lab.js'),import('./js/scheduler.js')]);
    const catalog=combineCatalog(await loadPublishedCatalog(),[]),today=localDay(),past=addCalendarDays(today,-2),future=addCalendarDays(today,1);
    const settings=Object.fromEntries((await getAll('settings')).map(entry=>[entry.key,entry.value]));
    const card=catalog.cards.find(card=>card.chapterId==='cdg-c01');
    const guided=guidedData(settings);guided.active=null;
    guided.cards={[card.id]:{id:card.id,subjectId:'cdg',chapterId:card.chapterId,attempts:1,lastRating:1,dueOn:past}};
    guided.exercises={'mixed:cdg-c01':{id:'mixed:cdg-c01',subjectId:'cdg',chapterId:'cdg-c01',attempts:1,lastRating:1,dueOn:past}};
    await put('settings',{key:GUIDED_KEY,value:guided});settings[GUIDED_KEY]=guided;
    await put('reviews',{id:card.id,subjectId:'cdg',chapterId:card.chapterId,attempts:1,lastRating:1,dueOn:past});
    const futureCard=catalog.cards.find(card=>card.subjectId==='mca');
    await put('reviews',{id:futureCard.id,subjectId:'mca',chapterId:futureCard.chapterId,attempts:1,lastRating:2,dueOn:future});
    const lab=labData(settings);lab.active=null;
    const item=labPool(catalog,settings,'cdg').find(item=>item.kind==='oral');
    lab.attempts={[item.id]:{subjectId:'cdg',chapterId:item.chapterId,kind:item.kind,result:'partial',at:new Date().toISOString(),dueOn:past}};
    await put('settings',{key:LAB_KEY,value:lab});
  })()`);
  await call('Page.reload',{ignoreCache:true});
  await waitFor("Boolean(document.querySelector('#page'))");
}
async function capture(name){
  await settle();
  const metrics=await evaluate(`(()=>{
    const width=innerWidth;
    const visible=el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&el.checkVisibility({checkVisibilityCSS:true,contentVisibilityAuto:true});};
    const targets=[...document.querySelectorAll('.btn,.icon-btn,.mobile-item,summary,input:not([type=checkbox]):not([type=radio]),select,textarea')].filter(visible);
    return {width,height:innerHeight,documentWidth:document.documentElement.scrollWidth,
      overflow:document.documentElement.scrollWidth>width+1,
      smallTargets:targets.filter(el=>el.getBoundingClientRect().height<43.5).map(el=>({text:(el.textContent||el.getAttribute('aria-label')||el.tagName).trim().slice(0,60),height:Math.round(el.getBoundingClientRect().height)})).slice(0,15),
      smallInputs:[...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]),select,textarea')].filter(visible).filter(el=>parseFloat(getComputedStyle(el).fontSize)<16).map(el=>el.id),
      title:document.querySelector('.page-title,h1,h2')?.textContent};
  })()`);
  const screenshot=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
  if(process.argv.includes('--contrast'))metrics.contrastIssues=await evaluate('('+contrastAudit.toString()+')()');
  await writeFile(join(directory,name+'.png'),Buffer.from(screenshot.data,'base64'));
  return {name,...metrics};
}

const results=[];
try{
  await call('Page.enable');await call('Runtime.enable');
  await call('Network.enable');await call('Network.setCacheDisabled',{cacheDisabled:true});
  const routes=[['home-mobile','#/',390],['home-small','#/',320],['home-desktop','#/',1440,1000],
    ['today-mobile','#/today',390],['plan-small','#/plan',320],['plan-desktop','#/plan',1440],['control-mobile','#/control',390],['library-mobile','#/library',390],
    ['settings-mobile','#/settings',390],['lesson-mobile','#/learn/si/si-c01',390]];
  routes.push(['manual-overview','#/manual/cdg',390],['manual-reading-small','#/manual/cdg/cdg-c01/3',320],['manual-reading-desktop','#/manual/cdg/cdg-c01/3',1440]);
  for(const [name,route,width,height] of routes){
    await navigate(route,width,height);
    if(route.startsWith('#/learn/si/'))await waitFor("Boolean(document.querySelector('.learning-lesson'))");
    results.push(await capture(name));
  }
  if(process.argv.includes('--menu')){
    await navigate('#/today',390);
    await tap('[data-action="open-menu"]');
    await waitFor("Boolean(document.querySelector('#mobile-menu[open]'))");
    results.push(await capture('mobile-menu'));
    await tap('#mobile-menu a[href="#/lab"]');
    await waitFor("location.hash==='#/lab' && !document.querySelector('#mobile-menu[open]')");
    results.push(await capture('lab-mobile'));
  }
  if(process.argv.includes('--scroll')){
    await evaluate(`(async()=>{const {remove}=await import('./js/db.js');for(const key of ['manual-study:mca-c01','manual-study:si-c07','learning:cyber-c01'])await remove('settings',key);})()`);
    await call('Page.reload',{ignoreCache:true});
    await waitFor("Boolean(document.querySelector('#page'))");
    const readingVisible=async selector=>{
      await settle();
      const state=await evaluate(`(()=>{const target=document.querySelector(${JSON.stringify(selector)});return {y:scrollY,top:target?.getBoundingClientRect().top,header:document.querySelector('.topbar').getBoundingClientRect().bottom,height:innerHeight,max:document.documentElement.scrollHeight-innerHeight};})()`);
      if(state.y<80||state.top<state.header+8||(state.top>state.height/3+8&&!(state.y>=state.max-2&&state.top<state.height-100)))throw new Error('Reading position lost: '+selector+' '+JSON.stringify(state));
    };
    await navigate('#/manual/mca/mca-c01/l2-9',1440);
    await evaluate("document.querySelector('.manual-source-body').scrollTop=220");
    await tap('[data-action="manual-read"]');
    await readingVisible('.manual-activity-content');
    if(!await evaluate("document.querySelector('.manual-source-body').scrollTop>=200"))throw new Error('Manual source scrollbar reset');
    await tap('[data-action="manual-next"]');
    await readingVisible('.manual-activity-content');
    results.push(await capture('scroll-manual-desktop'));
    await tap('[data-action="manual-next"]');
    await tap('[data-action="manual-finish"]');
    await waitFor("!location.hash.endsWith('/l2-9')");
    await readingVisible('.manual-source-body');
    results.push(await capture('scroll-next-section'));
    await navigate('#/manual/si/si-c07/p-97',320);
    await tap('[data-action="zoom-page"]');
    await evaluate("document.querySelector('.reader-page-viewport').scrollLeft=120");
    await tap('[data-action="manual-read"]');
    await readingVisible('.manual-activity-content');
    if(!await evaluate("document.querySelector('.reader-page-viewport').classList.contains('is-enlarged')&&document.querySelector('.reader-page-viewport').scrollLeft>=100"))throw new Error('Page zoom/position reset');
    await tap('[data-action="manual-zoom"]');
    await evaluate("document.querySelector('.manual-crop-scroll').scrollLeft=100");
    await tap('[data-action="manual-activity"][data-index="1"]');
    if(!await evaluate("document.querySelector('.manual-crop-scroll').classList.contains('is-enlarged')&&document.querySelector('.manual-crop-scroll').scrollLeft>=90"))throw new Error('Segment zoom reset');
    await readingVisible('.manual-activity-content');
    results.push(await capture('scroll-reading-mobile'));
    const tableIndex=await evaluate("[...document.querySelectorAll('[data-action=manual-activity]')].find(button=>button.textContent.startsWith('Tabella')).dataset.index");
    await tap('[data-action="manual-activity"][data-index="'+tableIndex+'"]');
    await evaluate("document.querySelector('.manual-index').open=true;document.querySelector('[data-action=manual-choose]').scrollIntoView({block:'center',behavior:'instant'})");
    await settle();
    const choiceY=await evaluate('scrollY');
    await tap('[data-action="manual-choose"]');
    if(!await evaluate(`Math.abs(scrollY-${choiceY})<3&&document.querySelector('.manual-index').open`))throw new Error('Inline choice moved the reading position or closed the index');
    results.push(await capture('scroll-inline-choice'));
    await navigate('#/learn/cyber/cyber-c01/section%3Ap-15',320);
    for(let i=0;i<4;i++){
      await tap('[data-action="learning-next"]');
      await readingVisible('.learning-content');
    }
    results.push(await capture('scroll-learning-mobile'));
    await navigate('#/subject/cdg/chapter/cdg-c01/read/3',320);
    await waitFor("Boolean(document.querySelector('.reader-article'))");
    const next=await evaluate("[...document.querySelectorAll('.reader-article a')].find(a=>a.textContent==='Sezione successiva').getAttribute('href')");
    await tap('.reader-article a[href="'+next+'"]');
    await waitFor(`location.hash===${JSON.stringify(next)}`);
    await readingVisible('.reader-article');
    results.push(await capture('scroll-reader-next-mobile'));
  }
  if(process.argv.includes('--full')||process.argv.includes('--manual')){
    await evaluate(`(async()=>{const {remove}=await import('./js/db.js');for(const id of ['cdg-c01','cdg-c02','cdg-c03','mca-c01','cyber-c01','si-c07'])await remove('settings','manual-study:'+id);})()`);
    await call('Page.reload',{ignoreCache:true});
    await waitFor("Boolean(document.querySelector('#page'))");
    await navigate('#/manual/cdg/cdg-c01/3',390);
    await tap('[data-action="manual-read"]');
    await waitFor("Boolean(document.querySelector('[data-manual-param=hours]'))");
    if(!await evaluate("document.querySelector('[data-manual-results]').textContent.includes('90%')"))throw new Error('Manual example does not start with the source values');
    results.push(await capture('manual-efficiency-mobile'));
    await evaluate("(()=>{const input=document.querySelector('[data-manual-param=hours]');input.value='600';input.dispatchEvent(new Event('input',{bubbles:true}));})()");
    await waitFor("document.querySelector('[data-manual-results]').textContent.includes('Variante didattica')");
    await tap('[data-action="manual-next"]');
    await waitFor("Boolean(document.querySelector('.manual-completion'))");
    if(!await evaluate("document.querySelector('.manual-source-body').textContent.includes('18/300')"))throw new Error('The original manual disappeared during the activity');
    await tap('[data-action="manual-practice-choose"][data-choice="0"]');
    await waitFor("document.querySelector('.manual-completion').textContent.includes('Confrontiamo')");
    if(!await evaluate("getComputedStyle(document.querySelector('.manual-completion [aria-pressed=true]')).backgroundColor!==getComputedStyle(document.querySelector('.manual-completion [aria-pressed=false]')).backgroundColor"))throw new Error('Manual selection has no visible state');
    results.push(await capture('manual-completion-help'));
    await call('Page.reload',{ignoreCache:true});
    await waitFor("Boolean(document.querySelector('.manual-completion'))");
    results.push(await capture('manual-restored'));
    await tap('[data-action="manual-next"]');
    await waitFor("Boolean(document.querySelector('[data-action=manual-finish]'))");
    await tap('[data-action="manual-finish"]');
    await waitFor("location.hash==='#/manual/cdg/cdg-c01/introduzione'");
    const manualState=await evaluate(`(async()=>{const {getAll}=await import('./js/db.js');return(await getAll('settings')).find(r=>r.key==='manual-study:cdg-c01')?.value;})()`);
    if(!manualState.sections['3'].completedAt||manualState.sections['3'].practiceChoices.efficiency!=='0')throw new Error('Manual progress was not saved');
    for(const [chapter,section] of [['cdg-c02','2-7'],['cdg-c03','3-1']]){
      await navigate('#/manual/cdg/'+chapter+'/'+section,320);
      await tap('[data-action="manual-read"]');
      await waitFor("Boolean(document.querySelector('[data-manual-simulation]'))");
      results.push(await capture('manual-example-'+chapter));
    }
    await navigate('#/manual/cdg/cdg-c03/3-4',390);
    await tap('[data-action="manual-read"]');
    await waitFor("Boolean(document.querySelector('[data-action=manual-worked-start]'))");
    await tap('[data-action="manual-worked-start"]');
    await waitFor("Boolean(document.querySelector('[data-action=manual-reveal]'))");
    results.push(await capture('manual-worked-guidance'));
    const otherManuals=[['mca','mca-c01','l2-9'],['cyber','cyber-c01','p-16'],['si','si-c07','p-97']];
    for(const [subject,chapter,section] of otherManuals){
      await navigate('#/manual/'+subject,320);
      await waitFor(`Boolean(document.querySelector('a[href="#/manual/${subject}/${chapter}"]'))`);
      results.push(await capture('manual-overview-'+subject));
      await navigate('#/manual/'+subject+'/'+chapter+'/'+section,320);
      await waitFor("Boolean(document.querySelector('.manual-source-body'))");
      await tap('[data-action="manual-read"]');
      await waitFor("Boolean(document.querySelector('[data-action=manual-next]'))");
      if(subject==='mca'){
        await evaluate("(()=>{const input=document.querySelector('[data-manual-param=buyers]');input.value='10';input.dispatchEvent(new Event('input',{bubbles:true}));})()");
        await waitFor("document.querySelector('[data-manual-results]').textContent.includes('Variante didattica')");
        if(!await evaluate("document.querySelector('[data-manual-results]').textContent.includes('22,22%')"))throw new Error('Market-share identity failed');
      }else{
        await waitFor("Boolean(document.querySelector('.manual-page-crop img')?.complete)");
        await tap('[data-action="manual-zoom"]');
        if(!await evaluate("document.querySelector('.manual-crop-scroll').scrollWidth>document.querySelector('.manual-crop-scroll').clientWidth"))throw new Error('Reading segment cannot be enlarged on mobile');
        results.push(await capture('manual-segment-'+subject));
        await tap('[data-action="manual-zoom"]');
        await tap('[data-action="zoom-page"]');
        if(!await evaluate("document.querySelector('.reader-page-viewport').scrollWidth>document.querySelector('.reader-page-viewport').clientWidth"))throw new Error('Original page cannot be enlarged on mobile');
        results.push(await capture('manual-source-zoom-'+subject));
        await tap('[data-action="zoom-page"]');
        const index=await evaluate("[...document.querySelectorAll('[data-action=manual-activity]')].findIndex(button=>button.textContent.startsWith('Tabella'))");
        if(index<0)throw new Error('Missing source-based page activity');
        await tap('[data-action="manual-activity"][data-index="'+index+'"]');
        await waitFor("Boolean(document.querySelector('[data-action=manual-choose]'))");
        await tap('[data-action="manual-choose"]');
        await waitFor("Boolean(document.querySelector('.learning-aid'))");
      }
      results.push(await capture('manual-explore-'+subject));
      await tap('[data-action="manual-next"]');
      await waitFor("Boolean(document.querySelector('.manual-completion'))");
      await tap('[data-action="manual-practice-choose"]');
      await call('Page.reload',{ignoreCache:true});
      await waitFor("Boolean(document.querySelector('.manual-completion [aria-pressed=true]'))");
      results.push(await capture('manual-saved-'+subject));
      await tap('[data-action="manual-next"]');
      await waitFor("Boolean(document.querySelector('[data-action=manual-finish]'))");
      await tap('[data-action="manual-finish"]');
      await waitFor(`location.hash!=='#/manual/${subject}/${chapter}/${section}'`);
      const saved=await evaluate(`(async()=>{const {getAll}=await import('./js/db.js');return(await getAll('settings')).find(row=>row.key==='manual-study:${chapter}')?.value;})()`);
      if(saved.subjectId!==subject||!saved.sections[section].completedAt)throw new Error('Wrong manual subject or missing completion: '+subject);
    }
    if(process.argv.includes('--manual'))for(const theme of ['light','dark']){
      await evaluate(`(async()=>{const {put}=await import('./js/db.js');await put('settings',{key:'theme',value:${JSON.stringify(theme)}});})()`);
      await call('Page.reload',{ignoreCache:true});
      await waitFor(`document.documentElement.dataset.theme===${JSON.stringify(theme)} && Boolean(document.querySelector('#page'))`);
      for(const width of [320,1440]){
        await navigate('#/manual/cdg/cdg-c02/2-7',width);
        results.push(await capture('manual-'+theme+'-'+width));
        for(const [subject,chapter,section] of otherManuals){
          await navigate('#/manual/'+subject+'/'+chapter+'/'+section,width);
          await waitFor("Boolean(document.querySelector('.manual-source-body'))");
          results.push(await capture('manual-'+subject+'-'+theme+'-'+width));
        }
      }
    }
  }
  if(process.argv.includes('--full')){
    await evaluate(`(async()=>{
      const {putBatch,put,getAll}=await import('./js/db.js');
      const chapter=await(await fetch('./content/subjects/cdg/02-capitolo.json')).json();
      const card=chapter.cards.find(card=>card.topicId==='cdg-c01-t15');
      await putBatch('settings',[{key:'learning:cdg-c01',value:{subjectId:'cdg',unitIds:['section:bilancio'],currentUnitId:'section:bilancio',units:{'section:bilancio':{phase:'recap',completedAt:'2026-12-05',seenCards:[card.id],workUnits:4}}}}]);
      await put('reviews',{id:card.id,subjectId:'cdg',chapterId:'cdg-c01',topicId:card.topicId,attempts:2,dueOn:'2027-01-01',interval:7});
      try{await putBatch('settings',[{key:'cdg-batch-rollback',value:true},{value:'invalid without key'}]);throw new Error('Invalid batch accepted');}catch(error){if(error.message==='Invalid batch accepted')throw error;}
      if((await getAll('settings')).some(record=>record.key==='cdg-batch-rollback'))throw new Error('Batch write was not rolled back');
    })()`);
    await call('Page.reload',{ignoreCache:true});
    await waitFor("Boolean(document.querySelector('#page'))");
    await call('Page.navigate',{url:origin+'/#/learn/cdg/cdg-c01/section%3Abilancio'});
    await waitFor("location.hash==='#/learn/cdg/cdg-c02/section%3Abilancio' && Boolean(document.querySelector('.learning-lesson'))");
    const migrated=await evaluate(`(async()=>{const {getAll}=await import('./js/db.js');const settings=Object.fromEntries((await getAll('settings')).map(entry=>[entry.key,entry.value]));const reviews=await getAll('reviews');return {source:settings['learning:cdg-c01'],target:settings['learning:cdg-c02'],review:reviews.find(r=>r.id===settings['learning:cdg-c02'].units['section:bilancio'].seenCards[0])};})()`);
    if(migrated.source.units['section:bilancio']||!migrated.target.units['section:bilancio'].completedAt||migrated.review.chapterId!=='cdg-c02'||migrated.review.attempts!==2||migrated.review.dueOn!=='2027-01-01')throw new Error('CDG progress migration changed study history');
    results.push(await capture('cdg-moved-progress'));
    await call('Page.navigate',{url:origin+'/#/subject/cdg/chapter/cdg-c01/read/3-a'});
    await waitFor("location.hash==='#/subject/cdg/chapter/cdg-c03/read/3-a' && Boolean(document.querySelector('.reader-article'))");
    results.push(await capture('cdg-reader-redirect'));
    for(const width of [320,390,768,1024,1440]){
      for(const [name,route] of [['today','#/today'],['manual','#/manual/cdg/cdg-c02/2-7'],['plan','#/plan'],['agenda','#/reviews'],['control','#/control'],['library','#/library'],['settings','#/settings'],['subject','#/subject/mca'],['chapter','#/subject/cyber/chapter/cyber-c01'],['graph','#/subject/cdg/graph'],['map','#/subject/si/chapter/si-c01/map'],['lab','#/lab']]){
        await navigate(route,width,900);
        results.push(await capture(name+'-'+width));
      }
    }
    await navigate('#/plan',390);
    await evaluate("document.querySelector('.planning-config').open=true");
    await evaluate(`(()=>{const el=document.querySelector('[data-plan-field="extraMinutes"]');el.value='45';el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await tap('[data-action="plan-save"]');
    await waitFor("document.querySelector('[data-plan-field=extraMinutes]').value==='45' && Boolean(document.querySelector('.toast'))");
    await tap('[data-action="plan-scenario"]');
    await waitFor("document.querySelector('.planning-scenario').textContent.includes('Scenario con tempo facoltativo')");
    results.push(await capture('plan-extra'));
    await evaluate(`(async()=>{const {getAll,put}=await import('./js/db.js');const record=(await getAll('settings')).find(record=>record.key==='learning:cyber-c01');if(record){delete record.value.units['section:p-15'];await put('settings',record);}})()`);
    await call('Page.reload',{ignoreCache:true});
    await waitFor("Boolean(document.querySelector('.planning-stats'))");
    await navigate('#/learn/cyber/cyber-c01/section%3Ap-15',390);
    await waitFor("Boolean(document.querySelector('.learning-lesson'))");
    await tap('[data-action="clock-start"]');
    await waitFor("Boolean(document.querySelector('[data-clock-elapsed]'))");
    await new Promise(resolve=>setTimeout(resolve,1300));
    await tap('[data-action="clock-pause"]');
    await waitFor("Boolean(document.querySelector('[data-action=clock-resume]'))");
    results.push(await capture('clock-paused-mobile'));
    await tap('[data-action="clock-finish"]');
    await waitFor("Boolean(document.querySelector('[data-action=clock-start]'))");
    const timeLog=await evaluate(`(async()=>{const {getAll}=await import('./js/db.js');const records=await getAll('settings');return records.find(record=>record.key==='study-time')?.value.logs.at(-1);})()`);
    if(!timeLog?.seconds||timeLog.kind!=='learning')throw new Error('Study time was not saved correctly: '+JSON.stringify(timeLog));
    await waitFor("!document.querySelector('.toast')");
    for(let i=0;i<8;i++){
      const before=await evaluate("document.querySelector('.learning-lesson').textContent");
      await tap('[data-action="learning-next"]');
      await waitFor(`document.querySelector('.learning-lesson').textContent!==${JSON.stringify(before)}`);
    }
    await waitFor("Boolean(document.querySelector('.learning-checkpoint'))");
    if(!await evaluate("document.querySelector('.learning-checkpoint').textContent.includes('6 concetti su 12')"))throw new Error('Lesson checkpoint did not preserve the six-concept batch');
    if(!await evaluate("document.querySelector('.learning-lesson a[target=_blank]').href.endsWith('#page=15')"))throw new Error('Lesson source points to the wrong manual page');
    results.push(await capture('lesson-checkpoint-mobile'));
    await call('Page.reload',{ignoreCache:true});
    await waitFor("Boolean(document.querySelector('.learning-checkpoint'))");
    results.push(await capture('lesson-checkpoint-restored'));
    await seedProgress();
    for(const theme of ['light','dark']){
      await navigate('#/today',390);
      await evaluate(`(async()=>{const {put}=await import('./js/db.js');await put('settings',{key:'theme',value:${JSON.stringify(theme)}});})()`);
      await call('Page.reload',{ignoreCache:true});
      await waitFor(`document.documentElement.dataset.theme===${JSON.stringify(theme)} && Boolean(document.querySelector('#page'))`);
      for(const [name,route] of [['today-seeded','#/today'],['plan-themed','#/plan'],['agenda-seeded','#/reviews'],['guided-question','#/today/session'],['lesson-reading','#/learn/si/si-c01'],['graph-seeded','#/subject/cdg/graph'],['library-seeded','#/library'],['settings-seeded','#/settings']]){
        await navigate(route,320);
        results.push(await capture(name+'-'+theme));
      }
      for(const format of ['oral','error','method','rebuild']){
        await seedMission(format);
        await navigate('#/lab/session',390);
        results.push(await capture('mission-'+format+'-'+theme));
        await tap('[data-action="lab-reveal"]');
        if(format==='oral'){
          await waitFor("Boolean(document.querySelector('#lab-followup'))");
          results.push(await capture('mission-followup-'+theme));
          await tap('[data-action="lab-reveal"]');
        }
        await waitFor("Boolean(document.querySelector('#lab-feedback'))");
        results.push(await capture('mission-feedback-'+format+'-'+theme));
      }
      await navigate('#/subject/si/chapter/si-c01/read/p-2',320);
      await waitFor("Boolean(document.querySelector('.reader-page-viewport img')?.complete)");
      await tap('[data-action="zoom-page"]');
      if(!await evaluate("document.querySelector('.reader-page-viewport').scrollWidth>document.querySelector('.reader-page-viewport').clientWidth"))throw new Error('Reader zoom did not enlarge the page');
      results.push(await capture('reader-zoom-'+theme));
      const tableSection=await evaluate("fetch('./content/readers/cdg-c02.json').then(r=>r.json()).then(data=>data.sections.find(section=>section.blocks.some(block=>block.table?.[0]?.length>3))?.id)");
      if(tableSection){
        await navigate('#/subject/cdg/chapter/cdg-c02/read/'+tableSection,320);
        await waitFor("Boolean(document.querySelector('.reader-table-wide'))");
        results.push(await capture('reader-table-'+theme));
      }
    }
    await navigate('#/control',390);
    if(await evaluate("document.querySelector('[data-completion-chapter=\"cdg-c01\"]').checked")){
      await tap('[data-completion-chapter="cdg-c01"]');
      await waitFor("!document.querySelector('[data-completion-chapter=\"cdg-c01\"]').checked");
    }
    await tap('[data-completion-chapter="cdg-c01"]');
    await waitFor("document.querySelector('[data-completion-subject=cdg]').indeterminate");
    await call('Page.reload',{ignoreCache:true});
    await waitFor("Boolean(document.querySelector('[data-completion-chapter=\"cdg-c01\"]')?.checked)");
    await navigate('#/today',390);
    await tap('[data-action="guided-open-review"]');
    await waitFor("location.hash==='#/reviews' && Boolean(document.querySelector('.agenda-filters'))");
    results.push(await capture('agenda-from-path'));
    await tap('[data-action="open-menu"]');
    await waitFor("Boolean(document.querySelector('#mobile-menu[open]'))");
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
    await waitFor("!document.querySelector('#mobile-menu[open]')");
    await navigate('#/settings',390);
    await call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:directory});
    const downloadStarted=Date.now();
    await tap('[data-action="export"]');
    await waitFor("document.querySelector('.toast')?.textContent.includes('Backup esportato')");
    let download;
    for(let i=0;i<60&&!download;i++){
      for(const name of (await readdir(directory)).filter(name=>name.startsWith('magistrale-backup-')&&name.endsWith('.json'))){
        const info=await stat(join(directory,name));
        if(info.mtimeMs>=downloadStarted-1000)download=join(directory,name);
      }
      if(!download)await new Promise(resolve=>setTimeout(resolve,100));
    }
    if(!download || JSON.parse(await readFile(download,'utf8')).format!=='magistrale-flashcards-backup')throw new Error('Backup download failed');
    const document=await call('DOM.getDocument');
    const input=await call('DOM.querySelector',{nodeId:document.root.nodeId,selector:'#backup-file'});
    await call('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[download]});
    await waitFor("document.querySelector('.toast')?.textContent.includes('Backup importato')");
    results.push(await capture('backup-mobile'));
    await evaluate("document.querySelector('.skip-link').focus()");
    const hash=await evaluate('location.hash');
    await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await waitFor("document.activeElement?.id==='page'");
    if(await evaluate('location.hash')!==hash)throw new Error('Skip link changed the app route');
    await seedAgenda();
    await navigate('#/reviews',320);
    await waitFor("document.querySelector('.agenda-stats .stat-number')?.textContent==='4'");
    results.push(await capture('agenda-all-sources'));
    await tap('.agenda-batches [data-source="flashcards"]');
    await waitFor("Boolean(document.querySelector('[data-action=reveal]'))");
    await tap('[data-action="reveal"]');
    await waitFor("Boolean(document.querySelector('[data-action=rate]'))");
    await tap('[data-action="rate"][data-rating="2"]');
    await waitFor("Boolean(document.querySelector('#page a[href=\"#/reviews\"]'))");
    await tap('#page a[href="#/reviews"]');
    await waitFor("document.querySelector('.agenda-stats .stat-number')?.textContent==='3'");
    await tap('.agenda-batches [data-source="guided"]');
    await waitFor("Boolean(document.querySelector('[data-action=guided-reveal]'))");
    await tap('[data-action="guided-reveal"]');
    await waitFor("Boolean(document.querySelector('#guided-feedback'))");
    await tap('[data-action="guided-rate"][data-rating="1"]');
    await waitFor("Boolean(document.querySelector('[data-action=guided-reveal]'))");
    await tap('#page a[href="#/reviews"]');
    await waitFor("document.querySelector('.agenda-stats .stat-number')?.textContent==='2'");
    await tap('.agenda-batches [data-source="guided"]');
    await waitFor("Boolean(document.querySelector('[data-action=guided-reveal]'))");
    if(!await evaluate("import('./js/db.js').then(db=>db.getAll('settings')).then(entries=>entries.find(entry=>entry.key==='guided-study').value.active.index===1)"))throw new Error('Agenda replaced the guided session in progress');
    await tap('[data-action="guided-reveal"]');
    await waitFor("Boolean(document.querySelector('#guided-feedback'))");
    await tap('[data-action="guided-rate"][data-rating="1"]');
    await waitFor("Boolean(document.querySelector('[data-action=guided-finish]'))");
    await tap('[data-action="guided-finish"]');
    await waitFor("document.querySelector('.agenda-stats .stat-number')?.textContent==='1'");
    await tap('.agenda-batches [data-source="lab"]');
    await waitFor("Boolean(document.querySelector('[data-action=lab-reveal]'))");
    await tap('[data-action="lab-reveal"]');
    await waitFor("Boolean(document.querySelector('#lab-followup'))");
    await tap('[data-action="lab-reveal"]');
    await waitFor("Boolean(document.querySelector('#lab-feedback'))");
    await tap('[data-action="lab-rate"][data-value="partial"]');
    await waitFor("Boolean(document.querySelector('[data-action=lab-finish]'))");
    await tap('[data-action="lab-finish"]');
    await waitFor("document.querySelector('.agenda-stats .stat-number')?.textContent==='0'");
    results.push(await capture('agenda-cleared'));
    const tomorrow=await evaluate("import('./js/scheduler.js').then(m=>m.addCalendarDays(m.localDay(),1))");
    await tap('.agenda-days [data-day="'+tomorrow+'"]');
    await waitFor("Boolean(document.querySelector('.agenda-task-list'))");
    if(await evaluate("document.querySelectorAll('.agenda-task [data-action=agenda-start]').length"))throw new Error('Future reviews can be launched prematurely');
    if(!await evaluate("getComputedStyle(document.querySelector('.agenda-days [aria-pressed=true]')).backgroundColor!==getComputedStyle(document.querySelector('.agenda-days [aria-pressed=false]')).backgroundColor"))throw new Error('Selected agenda day has no visual distinction');
    results.push(await capture('agenda-future'));
  }
  await writeFile(join(directory,'report.json'),JSON.stringify({results,errors},null,2));
  const failures=results.filter(result=>result.overflow || result.smallTargets.length || result.smallInputs.length || result.contrastIssues?.length);
  console.log(JSON.stringify({directory,checked:results.length,failures,errors},null,2));
  if(failures.length || errors.length)process.exitCode=1;
}catch(error){
  await writeFile(join(directory,'report.json'),JSON.stringify({results,errors,failure:error.message},null,2));
  await capture('failure').catch(()=>{});
  throw error;
}finally{
  await call('Page.close').catch(()=>{});
  socket.close();
}
