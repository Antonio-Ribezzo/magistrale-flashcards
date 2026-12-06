// Stable section/card IDs let the December 2026 editorial moves keep progress.
export const CDG_MOVES=Object.assign(Object.create(null),Object.fromEntries([
  ['bilancio','cdg-c02'],...Array.from('abcdefghi',s=>['2-'+s,'cdg-c02']),
  ...Array.from('abcdefg',s=>['3-'+s,'cdg-c03'])
]));
export const CDG_SECTION_ORDER={
  'cdg-c01':['introduzione',...Array.from({length:13},(_,i)=>String(i+1)),...Array.from('abcd',s=>'1-'+s),'14','fonti'],
  'cdg-c02':['introduzione',...Array.from({length:12},(_,i)=>'2-'+(i+1)),'2-12-1','2-12-2','2-12-3','2-13','2-14','bilancio',...Array.from('abcdefghi',s=>'2-'+s)],
  'cdg-c03':['introduzione',...Array.from({length:8},(_,i)=>'3-'+(i+5)),'3-1','3-2',...Array.from('abcdefg',s=>'3-'+s),'3-4','3-3']
};

export function cdgSectionDestination(chapterId,sectionId){
  return chapterId==='cdg-c01'?CDG_MOVES[sectionId] || chapterId:chapterId;
}

export function migrateCdgProgress(settings,catalog,reviews={}){
  const next=structuredClone(settings),source=next['learning:cdg-c01'];
  const reading=next['reading:cdg-c01'],readingTarget=CDG_MOVES[reading];
  if(readingTarget){
    next['reading:'+readingTarget] ||= reading;
    next['reading:cdg-c01']='13';
  }
  for(const chapter of ['cdg-c02','cdg-c03']){
    const key='learning:'+chapter,moves=Object.entries(CDG_MOVES).filter(([,target])=>target===chapter).map(([id])=>'section:'+id);
    const hasSource=moves.some(id=>source?.units?.[id]);
    if(!next[key]&&!hasSource)continue;
    const target=next[key] ||= {subjectId:'cdg',units:{},currentUnitId:null};
    target.units ||= {};
    target.unitIds=[...new Set([...CDG_SECTION_ORDER[chapter].map(id=>'section:'+id),...(target.unitIds || [])])];
    for(const id of moves){
      const step=source?.units?.[id];if(!step)continue;
      const current=target.units[id];
      target.units[id]=current?{...step,...current,seenCards:[...new Set([...(step.seenCards || []),...(current.seenCards || [])])],
        ...(step.completedAt&&!current.completedAt?{completedAt:step.completedAt,workUnits:step.workUnits}:{} )}:step;
      if(source.currentUnitId===id&&!target.currentUnitId)target.currentUnitId=id;
      if((source.lastStudiedAt || '')>(target.lastStudiedAt || ''))target.lastStudiedAt=source.lastStudiedAt;
      delete source.units[id];
    }
  }
  if(source){
    if(source.unitIds)source.unitIds=[...new Set([...CDG_SECTION_ORDER['cdg-c01'].map(id=>'section:'+id),...source.unitIds.filter(id=>!CDG_MOVES[id.replace(/^section:/,'')])])];
    if(CDG_MOVES[source.currentUnitId?.replace(/^section:/,'')])source.currentUnitId=null;
  }
  const bridge=next['learning:cdg-c03']?.units?.['section:3-3'];
  if(bridge?.conceptIndex>=2){bridge.conceptIndex=1;bridge.checkpoint=false;}
  const cards=new Map(catalog.cards.map(card=>[card.id,card]));
  function rewrite(value){
    if(typeof value==='string'){
      const match=value.match(/^cdg-c01\|section:(.+)$/),target=match&&CDG_MOVES[match[1]];
      return target?target+value.slice('cdg-c01'.length):value;
    }
    if(Array.isArray(value))return value.map(rewrite);
    if(!value||typeof value!=='object')return value;
    const result=Object.fromEntries(Object.entries(value).map(([key,item])=>[key,rewrite(item)]));
    const card=cards.get(result.cardId || result.id);
    if(card?.subjectId==='cdg'){
      result.chapterId=card.chapterId;
      if(Object.hasOwn(result,'topicId'))result.topicId=card.topicId;
      if(Object.hasOwn(result,'reference'))result.reference=card.reference;
    }
    if(result.chapterId==='cdg-c01'&&result.unitId?.startsWith('section:'))result.chapterId=cdgSectionDestination(result.chapterId,result.unitId.slice(8));
    return result;
  }
  const updates=[];
  for(const [key,value] of Object.entries(next)){
    const rewritten=['guided-study','study-lab','study-time'].includes(key)?rewrite(value):value;
    if(JSON.stringify(rewritten)!==JSON.stringify(settings[key]))updates.push({key,value:rewritten});
  }
  const reviewUpdates=[];
  for(const review of Object.values(reviews)){
    const card=cards.get(review.id);
    if(card?.subjectId==='cdg'&&(review.chapterId!==card.chapterId||review.topicId!==card.topicId))reviewUpdates.push({...review,chapterId:card.chapterId,topicId:card.topicId});
  }
  return {settings:updates,reviews:reviewUpdates};
}
