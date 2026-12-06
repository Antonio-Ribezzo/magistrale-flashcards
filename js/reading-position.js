// Keep ordinary updates in place. A new lesson starts inside the reading area,
// below the sticky header, rather than at the page title and chapter index.
export function readingRouteTarget(before='',after=''){
  if(before===after)return null;
  const a=before.replace(/^#\/?/,'').split('/'),b=after.replace(/^#\/?/,'').split('/');
  if(a[0]!==b[0]||a[1]!==b[1])return null;
  if(a.length>=3&&b.length>=3){
    if(b[0]==='manual')return '.manual-source-body';
    if(b[0]==='learn')return '.learning-content';
  }
  if(b[0]==='subject'&&a[2]==='chapter'&&b[2]==='chapter'&&a[4]==='read'&&b[4]==='read')return '.reader-article';
  return null;
}

const scrollAreas=['.manual-source-body','.reader-page-viewport','.manual-crop-scroll','.manual-activities','.learning-phases'];
export function captureReadingViewport(root,win,{target,preserve=true}={}){
  const active=root.ownerDocument?.activeElement;
  return {
    x:win.scrollX || 0,y:win.scrollY || 0,target,preserve,
    top:target?root.querySelector(target)?.getBoundingClientRect().top:undefined,
    focus:preserve&&root.contains?.(active)?{id:active.id,selector:active.dataset?.readingFocus,action:active.dataset?.action,choice:active.dataset?.choice,index:active.dataset?.index}:null,
    details:preserve?[...root.querySelectorAll('details')].map(el=>({summary:el.querySelector('summary')?.textContent,open:el.open})):[],
    areas:preserve?scrollAreas.flatMap(selector=>[...root.querySelectorAll(selector)].map((el,index)=>({selector,index,top:el.scrollTop,left:el.scrollLeft,
      image:el.querySelector('img')?.getAttribute('src'),active:el.querySelector('[aria-pressed="true"], [aria-current]')?.textContent,enlarged:el.classList.contains('is-enlarged')}))):[]
  };
}

export function restoreReadingViewport(snapshot,root,win){
  if(!snapshot)return;
  const details=[...root.querySelectorAll('details')];
  for(const old of snapshot.details){
    const index=details.findIndex(el=>el.querySelector('summary')?.textContent===old.summary);
    if(index>=0){details[index].open=old.open;details.splice(index,1);}
  }
  for(const old of snapshot.areas){
    const el=root.querySelectorAll(old.selector)[old.index];
    if(!el||el.querySelector('img')?.getAttribute('src')!==old.image)continue;
    el.classList.toggle('is-enlarged',old.enlarged);
    if(old.selector==='.reader-page-viewport'){
      const page=el.closest('.reader-page'),button=page?.querySelector('[data-action="zoom-page"]');
      button?.setAttribute('aria-pressed',String(old.enlarged));
      if(button)button.textContent=old.enlarged?'Adatta allo schermo':'Ingrandisci pagina';
      page?.querySelector('.reader-page-hint')?.toggleAttribute('hidden',!old.enlarged);
    }
    if(old.selector==='.manual-crop-scroll'){
      const button=root.querySelector('[data-action="manual-zoom"]');
      button?.setAttribute('aria-pressed',String(old.enlarged));
      if(button)button.textContent=old.enlarged?'Adatta allo schermo':'Ingrandisci il passaggio';
    }
    el.scrollTop=old.top;
    if(el.querySelector('[aria-pressed="true"], [aria-current]')?.textContent===old.active)el.scrollLeft=old.left;
  }
  const target=snapshot.target&&root.querySelector(snapshot.target);
  if(target){
    const header=root.querySelector('.topbar')?.getBoundingClientRect().bottom || 0;
    const top=Math.max(Math.max(0,header)+16,Math.min(snapshot.top ?? 0,(win.innerHeight || 800)/3));
    const y=(win.scrollY || 0)+target.getBoundingClientRect().top-top;
    win.scrollTo?.({left:snapshot.x,top:Math.max(0,y),behavior:'instant'});
    target.setAttribute('tabindex','-1');target.setAttribute('data-reading-focus',snapshot.target);target.focus({preventScroll:true});
  }else if(snapshot.preserve){
    win.scrollTo?.({left:snapshot.x,top:snapshot.y,behavior:'instant'});
    const saved=snapshot.focus;
    const element=saved?.selector?root.querySelector(saved.selector):saved?.id?[...root.querySelectorAll('[id]')].find(el=>el.id===saved.id):saved?.action?[...root.querySelectorAll('[data-action]')].find(el=>
      el.dataset.action===saved.action&&el.dataset.choice===saved.choice&&el.dataset.index===saved.index):null;
    if(element&&saved.selector){element.setAttribute('tabindex','-1');element.setAttribute('data-reading-focus',saved.selector);}
    element?.focus({preventScroll:true});
  }
}
