import { COURSES, datePattern } from './state.mjs';

export const MID_TERM = ['2027-03-11', '2027-03-20'];
export const END_TERM = ['2027-04-27', '2027-05-14'];
const DATE = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });

export function localDate(date = new Date()) {
  const parts = Object.fromEntries(DATE.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function addDays(date, days) {
  const next = new Date(date + 'T12:00');
  next.setDate(next.getDate() + days);
  return localDate(next);
}

export const uid = () => crypto.randomUUID();
export const lectureKey = (subject, lecture) => `${subject}:${lecture}`;

export function freshProfile() {
  return {
    v: 2,
    hours: 3,
    studyDays: '0123456',
    subjects: Object.keys(COURSES).map(name => ({ id: uid(), name, exam: '', units: [], res: [] })),
  };
}

export function lectures(profile) {
  if (profile.lec) return profile.lec;

  const lec = { subs: {}, done: {}, part: {}, skip: {}, quiz: [], exam: {}, mins: 30, midPct: 50, today: null };
  for (const subject of profile.subjects) {
    if (!Object.hasOwn(COURSES, subject.name)) continue;
    const { lectures: total, credits } = COURSES[subject.name];
    lec.subs[subject.id] = { n: total, c: credits };
    (subject.vids ?? []).slice(0, total).forEach((video, index) => {
      if (video?.done) lec.done[lectureKey(subject.id, index + 1)] = video.done;
    });
    const exam = subject.exam && datePattern.test(subject.exam) ? subject.exam : '';
    lec.exam[subject.id] = {
      mid: exam <= '2027-03-31' ? exam : '',
      end: exam > '2027-03-31' ? exam : '',
    };
  }
  profile.lec = lec;
  return lec;
}

export function planLectures(profile, today) {
  const lec = lectures(profile);
  const ids = Object.keys(lec.subs);
  const schedule = [];
  const simulated = new Set(Object.keys(lec.done));
  const credit = {};
  const warnings = new Set();
  const enabledDays = new Set([...profile.studyDays].filter(day => /^[0-6]$/.test(day)).map(Number));
  const studyDay = date => enabledDays.has(new Date(date + 'T12:00').getDay());
  const capacity = Math.max(1, Math.floor(profile.hours * 60 / Math.max(1, lec.mins)));
  const quizzes = lec.quiz.filter(quiz => quiz.date && Object.hasOwn(lec.subs, quiz.sid))
    .sort((a, b) => a.date.localeCompare(b.date));
  const studyDays = (start, end) => {
    const first = new Date(start + 'T00:00:00Z');
    const last = new Date(end + 'T00:00:00Z');
    const span = Math.max(0, (last - first) / 86_400_000);
    let count = Math.floor(span / 7) * enabledDays.size;
    for (let offset = 0; offset < span % 7; offset++) {
      if (enabledDays.has((first.getUTCDay() + offset) % 7)) count++;
    }
    return Math.max(1, count);
  };

  for (let date = today, i = 0; date <= END_TERM[1] && i < 600; date = addDays(date, 1), i++) {
    const revision = quizzes.filter(quiz => addDays(quiz.date, -1) === date);
    if (i === 0 && lec.today?.date === today) {
      const { items } = lec.today;
      items.forEach(({ sid, n }) => simulated.add(lectureKey(sid, n)));
      schedule.push({ date, items, revision });
      continue;
    }

    const items = [];
    const available = Object.fromEntries(ids.map(id => {
      const numbers = Array.from({ length: lec.subs[id].n }, (_, index) => index + 1)
        .filter(n => {
          const key = lectureKey(id, n);
          return !simulated.has(key) && !(lec.skip[key] > date);
        });
      numbers.sort((a, b) => Number(!!lec.part[lectureKey(id, b)]) - Number(!!lec.part[lectureKey(id, a)]));
      return [id, numbers];
    }));
    const carried = i === 0 ? Object.entries(lec.done).filter(([, stamp]) => stamp === today)
      .map(([key]) => {
        const [sid, number] = key.split(':');
        return { sid, n: Number(number) };
      }).filter(({ sid, n }) => Object.hasOwn(lec.subs, sid) && n > 0 && n <= lec.subs[sid].n) : [];
    let room = Math.max(0, (studyDay(date) ? capacity : 0) - carried.length - (revision.length ? 2 : 0));

    const take = (id, number) => {
      items.push({ sid: id, n: number });
      simulated.add(lectureKey(id, number));
      available[id].splice(available[id].indexOf(number), 1);
      room--;
    };

    for (const quiz of quizzes) {
      if (quiz.date <= date) continue;
      const { sid, from, to } = quiz;
      const inRange = number => number >= from && number <= to;
      const needed = available[sid].filter(inRange);
      const portion = Math.ceil(needed.length / studyDays(date, addDays(quiz.date, -1)));
      needed.slice(0, Math.min(room, portion)).forEach(number => take(sid, number));
      if (addDays(quiz.date, -2) <= date && available[sid].some(inRange)) {
        const name = profile.subjects.find(subject => subject.id === sid)?.name ?? 'This';
        warnings.add(`${name} quiz on ${quiz.date} is at risk. Add study time or narrow the quiz range.`);
      }
    }

    const rates = {};
    for (const id of ids) {
      const exam = lec.exam[id] ?? {};
      const remaining = available[id];
      if (!remaining.length || (exam.end && exam.end <= date)) continue;
      const end = exam.end || END_TERM[0];
      let rate = remaining.length / studyDays(date, end > date ? addDays(end, -2) : addDays(END_TERM[1], 1));
      const mid = exam.mid || MID_TERM[0];

      if (date < mid) {
        const threshold = Math.ceil(lec.subs[id].n * lec.midPct / 100);
        const midCount = remaining.filter(number => number <= threshold).length;
        rate = Math.max(rate, midCount / studyDays(date, addDays(mid, -2)));
      }
      rates[id] = rate * (.7 + lec.subs[id].c / 10);
    }
    const candidates = Object.keys(rates);
    const totalRate = Object.values(rates).reduce((sum, rate) => sum + rate, 0);
    for (const id of candidates) credit[id] = (credit[id] ?? 0) + room * rates[id] / totalRate;

    while (room > 0) {
      const next = candidates.filter(id => available[id].length).sort((a, b) => credit[b] - credit[a])[0];
      if (!next) break;
      take(next, available[next][0]);
      credit[next]--;
    }

    schedule.push({ date, items: [...carried, ...items], revision });
    if (ids.some(id => date === addDays(lec.exam[id]?.end || END_TERM[0], -1) && available[id].length)) {
      warnings.add('Some lectures are projected to remain when finals begin.');
    }
  }

  if (!schedule.length) schedule.push({ date: today, items: [], revision: [] });
  if (lec.today?.date !== today) lec.today = { date: today, items: schedule[0].items };
  return { schedule, warnings: [...warnings] };
}
