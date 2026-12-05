import {localDay, scoreReview, isDue} from './scheduler.js';
import {mixedCases} from './verification.js';

export const GUIDED_KEY = 'guided-study';
export const SUBJECT_ROTATION = ['cdg', 'mca', 'cyber', 'si'];
export const STUDY_MINUTES = [120, 150, 180];

export function guidedData(settings) {
  const saved = settings[GUIDED_KEY];
  return {cards: {}, exercises: {}, sessions: [], completedSessions: 0, active: null,
    ...(saved && typeof saved === 'object' ? structuredClone(saved) : {})};
}

export function recommendedSubject(catalog, data, learning = {}) {
  const priority=id=>{
    const index=SUBJECT_ROTATION.indexOf(id);
    return index<0?SUBJECT_ROTATION.length:index;
  };
  return guidedSubjects(catalog,data,localDay(),learning).sort((a,b)=>
    (a.lastStudiedAt || '').localeCompare(b.lastStudiedAt || '')
    || priority(a.id)-priority(b.id))[0]?.id;
}

export function guidedSubjects(catalog, data, today = localDay(), learning = {}) {
  return catalog.subjects.map(subject=>{
    const cards=catalog.cards.filter(card=>card.subjectId===subject.id);
    const records=cards.map(card=>data.cards[card.id]).filter(Boolean);
    const dates=[...data.sessions.filter(session=>session.subjectId===subject.id).map(session=>session.finishedAt),
      ...records.flatMap(record=>[record.readAt,record.lastReviewedAt]),
      ...Object.values(data.exercises).filter(record=>record.subjectId===subject.id).map(record=>record.lastReviewedAt),
      ...Object.values(learning).filter(record=>record.subjectId===subject.id).map(record=>record.lastStudiedAt)]
      .filter(value=>typeof value==='string' && Number.isFinite(Date.parse(value)))
      .map(value=>new Date(value).toISOString()).sort();
    return {...subject,...guidedCoverage(cards,data.cards),lastStudiedAt:dates.at(-1)||null,
      due:records.filter(record=>isDue(record,today)).length};
  });
}

export function guidedCoverage(cards, progress) {
  const read = cards.filter(card => progress[card.id]?.readAt || progress[card.id]?.attempts).length;
  const attempted = cards.filter(card => progress[card.id]?.attempts).length;
  const verified = cards.filter(card => progress[card.id]?.verifiedAt).length;
  const retry = cards.filter(card => progress[card.id]?.attempts && progress[card.id].lastRating < 2).length;
  const status = !read ? 'new' : retry ? 'retry' : verified === cards.length ? 'verified' : read < cards.length ? 'started' : 'learning';
  return {total: cards.length, read, attempted, verified, retry, status};
}

export function makeGuidedPlan(catalog, data, subjectId, minutes = 120, now = new Date(), learning = null) {
  if (!STUDY_MINUTES.includes(minutes)) throw new Error('Durata della sessione non valida');
  if (!catalog.subjects.some(s => s.id === subjectId)) throw new Error('Materia non disponibile');
  const cards = catalog.cards.filter(card => card.subjectId === subjectId);
  const today = localDay(now);
  const capacity = Math.floor((minutes - 30) / 6);
  const due = cards.filter(card => isDue(data.cards[card.id], today))
    .sort((a,b) => data.cards[a.id].dueOn.localeCompare(data.cards[b.id].dueOn)
      || (data.cards[a.id].lastRating - data.cards[b.id].lastRating));
  const studied=new Set(Object.values(learning || {}).flatMap(ch=>
    Object.values(ch.units || {}).flatMap(unit=>unit.seenCards || [])));
  const ready=card=>studied.has(card.id) || data.cards[card.id]?.readAt || data.cards[card.id]?.attempts;
  const unseen = cards.filter(card => !data.cards[card.id]?.attempts && (learning===null || ready(card)));
  // Keep room for new material while recovering mistakes at the start.
  const review = due.slice(0, unseen.length ? Math.ceil(capacity / 3) : capacity);
  const fresh = unseen.slice(0, capacity - review.length);
  const items = [...review.map(card => ({kind:'card',id:card.id,chapterId:card.chapterId,mode:'review'})),
    ...fresh.map(card => ({kind:'card',id:card.id,chapterId:card.chapterId,mode:'learn'}))];
  const selectedChapters = new Set(items.map(item => item.chapterId));
  const eligibleChapters = catalog.chapters.filter(ch => ch.subjectId === subjectId
    && (selectedChapters.has(ch.id) || ch.cards.some(card => data.cards[card.id]?.attempts))
    && (learning===null || ch.cards.length>0 && ch.cards.every(ready)));
  const cases = mixedCases(eligibleChapters).filter(item => !data.exercises[item.id]
    || data.exercises[item.id].dueOn <= today)
    .sort((a,b) => (data.exercises[a.id]?.dueOn || '').localeCompare(data.exercises[b.id]?.dueOn || ''))
    .slice(0, minutes === 180 ? 2 : 1);
  items.push(...cases.map(item => ({kind:'case',id:item.id,chapterId:item.chapterId,mode:'apply'})));
  return {subjectId, minutes, items, reviewCount:review.length, newCount:fresh.length,
    awaitingStudy:learning===null?0:cards.filter(card=>!ready(card)).length,
    caseCount:cases.length, remainingDue:Math.max(0,due.length-review.length),
    blocks:[15,40 + (minutes-120)*2/3,10,40 + (minutes-120)/3,15]};
}

export function startGuidedSession(plan, now = new Date()) {
  if (!plan.items.length) throw new Error('Nessuna attività disponibile: controlla i ripassi nei prossimi giorni.');
  return {subjectId:plan.subjectId, minutes:plan.minutes, items:plan.items, index:0,
    startedAt:now.toISOString(), phase:plan.items[0].mode==='learn'?'learn':'question',
    answer:'', hinted:false, assisted:plan.items[0].mode==='learn', checks:[],
    results:[], breakTaken:false};
}

export function guidedItem(catalog, item) {
  if (!item) return null;
  return item.kind === 'card' ? catalog.cards.find(card => card.id === item.id)
    : mixedCases(catalog.chapters.filter(ch => ch.id === item.chapterId)).find(c => c.id === item.id);
}

export function answerChecklist(answer) {
  return String(answer).split(/\n+|(?<=[.!?;])\s+(?=[A-ZÀ-Ü])/u)
    .map(line => line.replace(/^[-•]\s*/, '').trim()).filter(Boolean);
}

export function revealGuidedAnswer(data) {
  const next = structuredClone(data);
  const active = next.active;
  if (!active || active.phase !== 'question') throw new Error('Domanda non disponibile');
  active.phase = 'feedback';
  active.checks = [];
  return next;
}

export function markGuidedRead(data, now = new Date()) {
  const next = structuredClone(data);
  const active = next.active;
  if (!active || active.phase !== 'learn') throw new Error('Spiegazione non disponibile');
  const item = active.items[active.index];
  if (item.kind === 'card') next.cards[item.id] = {...next.cards[item.id], readAt:now.toISOString()};
  active.phase = 'question';
  active.assisted = true;
  return next;
}

export function rateGuidedItem(data, catalog, rating, now = new Date()) {
  const next = structuredClone(data);
  const active = next.active;
  if (!active || active.phase !== 'feedback') throw new Error('Mostra prima il confronto');
  const selected = active.items[active.index];
  const item = guidedItem(catalog, selected);
  if (!item) throw new Error('Il contenuto non è più disponibile');
  const checklist = answerChecklist(item.answer);
  if (rating >= 2 && !checklist.every((_,index) => active.checks.includes(index))) {
    throw new Error('Confronta tutti gli elementi della risposta prima di indicarla come completa');
  }
  if (![0,1,2].includes(rating)) throw new Error('Autovalutazione non valida');
  const store = selected.kind === 'card' ? next.cards : next.exercises;
  const previous = {...store[item.id],id:item.id,subjectId:active.subjectId,chapterId:selected.chapterId};
  const aided = active.assisted || active.hinted || selected.mode === 'retry';
  const today = localDay(now);
  // A correct answer immediately after the explanation is not delayed recall.
  const delayed = previous.lastGoodDay && previous.lastGoodDay < today;
  const verifiedAt = rating === 2 && !aided && delayed ? now.toISOString() : null;
  const review = scoreReview(previous, rating, now);
  store[item.id] = {...previous,...review,readAt:previous.readAt || now.toISOString(),
    lastGoodDay:rating === 2 ? today : previous.lastGoodDay,
    verifiedAt:rating < 2 ? null : (verifiedAt || previous.verifiedAt || null),
    lastAnswer:active.answer.trim().slice(0,1000), assisted:aided};
  active.results.push({id:item.id,kind:selected.kind,rating,assisted:aided,verified:Boolean(store[item.id].verifiedAt)});
  if (rating < 2 && selected.mode !== 'retry' && !active.reviewOnly) {
    active.items.push({...selected,mode:'retry'});
  }
  active.index++;
  Object.assign(active,{answer:'',hinted:false,checks:[]});
  const upcoming = active.items[active.index];
  active.assisted = upcoming?.mode === 'learn';
  active.phase = !upcoming ? 'done' : !active.reviewOnly && !active.breakTaken && active.index >= Math.ceil((active.items.length)/2)
    ? 'break' : upcoming.mode === 'learn' ? 'learn' : 'question';
  if (!upcoming) {
    recordSessionEnd(next, now);
  }
  return next;
}

function recordSessionEnd(data, now) {
  const active=data.active;
  active.phase='done';
  if(!active.results.length)return;
  data.completedSessions=(data.completedSessions || 0)+1;
  data.sessions=[...data.sessions,{subjectId:active.subjectId,startedAt:active.startedAt,
    finishedAt:now.toISOString(),minutes:active.minutes,answered:active.results.length,
    endedEarly:Boolean(active.endedEarly),correct:active.results.filter(result=>result.rating===2).length}].slice(-30);
}

export function stopGuidedSession(data, now = new Date()) {
  const next=structuredClone(data);
  if(!next.active || next.active.phase==='done')throw new Error('Nessuna sessione da terminare');
  next.active.endedEarly=true;
  recordSessionEnd(next,now);
  return next;
}

export function resumeAfterBreak(data) {
  const next = structuredClone(data);
  const active = next.active;
  if (!active || active.phase !== 'break') throw new Error('Pausa non disponibile');
  active.breakTaken = true;
  active.phase = active.items[active.index].mode === 'learn' ? 'learn' : 'question';
  return next;
}
