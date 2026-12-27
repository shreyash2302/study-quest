export const COURSES = {
  DSA: { name: 'Data Structures & Algorithms', path: 'data-structures-and-algorithms', lectures: 114, credits: 4, icon: 'code-xml', color: 'violet' },
  COA: { name: 'Computer Organization & Architecture', path: 'computer-organization-architecture', lectures: 161, credits: 4, icon: 'cpu', color: 'blue' },
  DMS: { name: 'Discrete Mathematical Structures', path: 'discrete-mathematical-structures', lectures: 157, credits: 4, icon: 'shapes', color: 'mint' },
  PDC: { name: 'Principles of Data Communication', path: 'principles-of-data-communication', lectures: 343, credits: 3, icon: 'radio', color: 'rose' },
  'Web Development': { name: 'Web Development', path: 'web-development', lectures: 274, credits: 2, icon: 'globe', color: 'amber' },
};

export const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const idPattern = /^[a-z0-9-]{1,80}$/i;
const lecturePattern = /^[a-z0-9-]{1,80}:\d{1,4}$/i;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validId = value => typeof value === 'string' && idPattern.test(value) && !Object.hasOwn(Object.prototype, value);
const validDate = value => {
  if (value === '') return true;
  if (typeof value !== 'string' || !datePattern.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
const validLectureMap = value => record(value) && Object.keys(value).every(key => lecturePattern.test(key));

export function validProfile(value) {
  if (!record(value) || !Number.isFinite(value.hours) || typeof value.studyDays !== 'string'
    || !Array.isArray(value.subjects) || value.subjects.length > 30) return false;

  const subjectIds = new Set();
  for (const subject of value.subjects) {
    if (!record(subject) || !validId(subject.id) || subjectIds.has(subject.id)
      || typeof subject.name !== 'string' || subject.name.length > 200
      || (subject.vids != null && !Array.isArray(subject.vids))) return false;
    subjectIds.add(subject.id);
  }

  const hunter = value.hunter;
  if (hunter != null) {
    if (!record(hunter)) return false;
    const { allocations = [], claims = {} } = hunter;
    if (!Array.isArray(allocations) || !allocations.every(point => typeof point === 'string') || !record(claims)) return false;
    for (const [date, keys] of Object.entries(claims)) {
      if (!date || !validDate(date) || !Array.isArray(keys)
        || !keys.every(key => typeof key === 'string' && lecturePattern.test(key))) return false;
    }
  }

  const lec = value.lec;
  if (!lec) return true;
  return record(lec) && record(lec.subs) && Object.entries(lec.subs).every(([id, sub]) =>
    subjectIds.has(id) && record(sub) && Number.isInteger(sub.n) && sub.n > 0 && sub.n <= 2000 && Number.isFinite(sub.c))
    && validLectureMap(lec.done) && validLectureMap(lec.part) && validLectureMap(lec.skip)
    && record(lec.exam) && Object.entries(lec.exam).every(([id, exam]) => subjectIds.has(id) &&
      record(exam) && validDate(exam.mid ?? '') && validDate(exam.end ?? ''))
    && Array.isArray(lec.quiz) && lec.quiz.every(quiz => record(quiz) && validId(quiz.id) &&
      subjectIds.has(quiz.sid) && quiz.date && validDate(quiz.date) && Number.isInteger(quiz.from) && Number.isInteger(quiz.to))
    && Number.isFinite(lec.mins) && Number.isFinite(lec.midPct)
    && (lec.today == null || (record(lec.today) && validDate(lec.today.date) && Array.isArray(lec.today.items)
      && lec.today.items.every(item => record(item) && Object.hasOwn(lec.subs, item.sid)
        && Number.isInteger(item.n) && item.n > 0 && item.n <= lec.subs[item.sid].n)));
}
