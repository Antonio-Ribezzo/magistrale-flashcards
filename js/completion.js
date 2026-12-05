// Manual completion records are separate from recall scores and review history.
export const completionKey = subjectId => 'completion:' + subjectId;

export function isChapterCompleted(settings, chapter) {
  return settings[completionKey(chapter.subjectId)]?.chapters?.[chapter.id] === true;
}

export function completionSummary(chapters, settings) {
  const completed = chapters.filter(chapter => isChapterCompleted(settings, chapter)).length;
  return {total: chapters.length, completed, all: chapters.length > 0 && completed === chapters.length,
    partial: completed > 0 && completed < chapters.length};
}

export function completionRecord(settings, subjectId, chapters, completed, now = new Date()) {
  if (typeof completed !== 'boolean' || !chapters.length || chapters.some(ch => ch.subjectId !== subjectId)) {
    throw new Error('Selezione dei capitoli non valida');
  }
  const key = completionKey(subjectId);
  return {key, value: {
    chapters: {...settings[key]?.chapters, ...Object.fromEntries(chapters.map(ch => [ch.id, completed]))},
    updatedAt: now.toISOString()
  }};
}
