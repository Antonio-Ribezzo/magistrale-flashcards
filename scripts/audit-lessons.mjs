// Reproducible checks of the local teaching corpus; no network or dependencies.
import {readFile,access} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {validateChapter} from '../js/catalog.js';
import {learningUnits,learningExamples,learningActivity,unitWorkload} from '../js/learning.js';
import {chapterManual} from '../js/manuals.js';

const root=new URL('../',import.meta.url);
const read=async path=>JSON.parse(await readFile(new URL(path,root),'utf8'));
export async function auditLessons(){
  const manifest=await read('content/manifest.json'),subjects=[],errors=[],warnings=[];
  const rendered=new Set(['text','pageImage','worked','heading','bullets','image','table','diagram','formula','list','solutions']);
  const seenCards=new Set();
  for(const subject of manifest.subjects){
    const stats={id:subject.id,chapters:0,sections:0,lessons:0,topics:0,cards:0,examples:0,workedSteps:0,
      longLessons:[],withoutExamples:0,imagePages:0};
    for(const entry of subject.chapters){
      const chapter=validateChapter(await read(entry.file),subject.id),reader=await read('content/readers/'+chapter.id+'.json');
      const units=learningUnits(chapter,reader),topics=new Set(chapter.topics.map(topic=>topic.id));
      const sectionIds=new Set(),mappedCards=units.flatMap(unit=>unit.cards.map(card=>card.id));
      stats.chapters++;stats.sections+=reader.sections.length;stats.lessons+=units.length;
      stats.topics+=topics.size;stats.cards+=chapter.cards.length;
      if(chapter.id!==entry.id)errors.push(chapter.id+': manifest mismatch');
      if(mappedCards.length!==chapter.cards.length||new Set(mappedCards).size!==chapter.cards.length)errors.push(chapter.id+': incomplete or repeated card assignment');
      if(!chapterManual(chapter))errors.push(chapter.id+': missing manual pages');
      for(const topic of chapter.topics)if(!chapter.cards.some(card=>card.topicId===topic.id))errors.push(topic.id+': no cards');
      const inspectBlock=async(block,unit)=>{
        if(!Object.keys(block).some(key=>rendered.has(key)))errors.push(chapter.id+'/'+unit.id+': unsupported reader block');
        for(const field of ['image','pageImage'])if(block[field]){
          try{await access(new URL('content/readers/'+block[field],root));}catch{errors.push(chapter.id+': missing image '+block[field]);}
          if(!block.alt)errors.push(chapter.id+': missing image description');
          if(field==='pageImage')stats.imagePages++;
        }
        if(block.table&&(!block.table.length||block.table.some(row=>row.length!==block.table[0].length)))errors.push(chapter.id+'/'+unit.id+': malformed table');
        if(block.worked){stats.workedSteps+=block.worked.length;for(const step of block.worked)await inspectBlock(step,unit);}
        if(block.text?.includes('\uFFFD'))errors.push(chapter.id+': damaged text encoding');
      };
      for(const section of reader.sections){
        if(sectionIds.has(section.id))errors.push(chapter.id+': repeated section '+section.id);
        sectionIds.add(section.id);
        if(!section.title||!section.blocks?.length)errors.push(chapter.id+'/'+section.id+': empty section');
        for(const topic of section.topics || [])if(!topics.has(topic))errors.push(chapter.id+'/'+section.id+': unknown topic '+topic);
        for(const block of section.blocks || [])await inspectBlock(block,section);
      }
      for(const relation of reader.relations || [])if(!sectionIds.has(relation.from)||!sectionIds.has(relation.to))errors.push(chapter.id+': unresolved relation');
      for(const unit of units){
        if(!Number.isFinite(unitWorkload(unit)))errors.push(chapter.id+'/'+unit.unitId+': invalid workload');
        if(unit.cards.length>18)stats.longLessons.push({chapter:chapter.id,unit:unit.unitId,cards:unit.cards.length});
        if(!learningExamples(unit).length&&!unit.blocks.some(block=>block.pageImage))stats.withoutExamples++;
        const activity=learningActivity(unit);
        if(activity&&(!activity.choices.includes(activity.answer)||activity.before+activity.answer+activity.after!==activity.text))errors.push(chapter.id+'/'+unit.unitId+': invalid memory activity');
      }
      for(const card of chapter.cards){
        if(seenCards.has(card.id))errors.push(card.id+': duplicate catalog ID');seenCards.add(card.id);
        if(card.example)stats.examples++;
        if(!card.reference)warnings.push(card.id+': no source reference');
        if(!/\bpagin[ae] PDF\s+[1-9]\d*/i.test(card.reference))errors.push(card.id+': missing PDF page reference');
        for(const field of ['answer','detail','example','question']){
          if(/\uFFFD|\bTODO\b|\bTBD\b|lorem ipsum/i.test(card[field] || ''))errors.push(card.id+': placeholder/damaged '+field);
        }
      }
    }
    subjects.push(stats);
  }
  return {subjects,errors,warnings};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const result=await auditLessons();
  if(!process.argv.includes('--details'))for(const subject of result.subjects)subject.longLessons=subject.longLessons.length;
  console.log(JSON.stringify(result,null,2));if(result.errors.length)process.exitCode=1;
}
